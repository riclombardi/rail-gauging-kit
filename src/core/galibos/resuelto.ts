// A resolved gauge (SPEC.md, section 6): a gauge with all its rules in place, without references to other gauges or to the collection. The basic
// data, the lateral projections and the vertical projections of a gauge can be a reference to those of another; here they are followed once, and
// whoever calculates receives a self-contained object: `galibo.datos.Dmax`, and not a collection, an index and the handling of three kinds of broken
// references. Only `resolverGalibo` needs the collection. It shares the objects with the collection, which are never modified (edits return new
// objects), so resolving copies nothing.
import { resolverDatos, resolverSalientes, resolverVerticales } from './cinematica';
import type { ColeccionGalibos, DatosBasicos, PuntoGalibo, SalientesPropios, TablaKh, TablaVerticales, TipoGalibo } from './modelo';

export interface GaliboResuelto {
  readonly nombre: string;
  readonly tipo: TipoGalibo;
  /** The stored half of the contour, in table order. */
  readonly puntos: readonly PuntoGalibo[];
  /** The basic data, own or those of the gauge it referred to. */
  readonly datos: DatosBasicos;
  /** The k_h table, which is always the gauge's own; missing if neither `s0` nor its projections carry k_h. */
  readonly kh?: TablaKh;
  /** The lateral projections, own or those of the gauge it referred to. */
  readonly salientes: SalientesPropios;
  /** The vertical projections, own or those of the gauge it referred to; missing in the types that do not have them (the pantograph). */
  readonly salientes_verticales?: TablaVerticales;
}

/** Gauge `i` of the collection with its rules resolved; null if it does not exist or some of its references does not resolve. */
export function resolverGalibo(c: ColeccionGalibos, i: number): GaliboResuelto | null {
  const g = c.galibos[i];
  if (!g) return null;
  const datos = resolverDatos(c, i);
  const salientes = resolverSalientes(c, i);
  if (!datos.ok || !salientes.ok) return null;
  const verticales = g.reglas.salientes_verticales === undefined ? null : resolverVerticales(c, i);
  if (verticales && !verticales.ok) return null;
  return {
    nombre: g.nombre,
    tipo: g.tipo,
    puntos: g.puntos,
    datos: datos.datos,
    ...(g.reglas.kh ? { kh: g.reglas.kh } : {}),
    salientes: salientes.tabla,
    ...(verticales?.ok ? { salientes_verticales: verticales.tabla } : {}),
  };
}
