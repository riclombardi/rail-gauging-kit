// Un gálibo resuelto (SPEC.md, sección 6): un gálibo con todas sus reglas ya puestas, sin referencias a otros gálibos ni a la colección.
// Los datos básicos, los salientes laterales y los salientes verticales de un gálibo pueden ser una referencia a los de otro; aquí se
// siguen una sola vez, y quien calcula recibe un objeto autónomo: `galibo.datos.Dmax`, y no una colección, un índice y el manejo de tres
// clases de referencia rotas. La colección solo la necesita `resolverGalibo`. Comparte con la colección los objetos, que no se modifican
// nunca (las ediciones devuelven objetos nuevos), así que resolver no copia nada.
import { resolverDatos, resolverSalientes, resolverVerticales } from './cinematica';
import type { ColeccionGalibos, DatosBasicos, PuntoGalibo, TablaKh, TablaSalientes, TablaVerticales, TipoGalibo } from './modelo';

export interface GaliboResuelto {
  readonly nombre: string;
  readonly tipo: TipoGalibo;
  /** La mitad guardada del contorno, en el orden de la tabla. */
  readonly puntos: readonly PuntoGalibo[];
  /** Los datos básicos, propios o los del gálibo al que se refería. */
  readonly datos: DatosBasicos;
  /** La tabla de k_h, que es siempre propia del gálibo; falta si ni `s0` ni sus salientes llevan k_h. */
  readonly kh?: TablaKh;
  /** Los salientes laterales, propios o los del gálibo al que se refería. */
  readonly salientes: TablaSalientes;
  /** Los salientes verticales, propios o los del gálibo al que se refería; faltan en los tipos que no los tienen (el pantógrafo). */
  readonly salientes_verticales?: TablaVerticales;
}

/** El gálibo `i` de la colección con sus reglas resueltas; null si no existe o alguna de sus referencias no se resuelve. */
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

/** Los gálibos de la colección que se pueden resolver, en su orden: los de referencias rotas se dejan fuera. */
export function resolverGalibos(c: ColeccionGalibos): GaliboResuelto[] {
  return c.galibos.flatMap((_, i) => {
    const resuelto = resolverGalibo(c, i);
    return resuelto ? [resuelto] : [];
  });
}
