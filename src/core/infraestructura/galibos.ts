// Choice of the reference gauges of a project (SPEC.md, section 6). The upper-parts one can be chosen among all; the lower-parts one, only among
// those with the same nominal track gauge (`lnom`), and if the upper-parts one changes and the lower-parts one stops being compatible, it moves to
// the first one that is, so incompatibility cannot arise by editing. It works with already resolved gauges (`GaliboResuelto`), without the collection
// or its references. Pure functions.
import type { GaliboResuelto } from '../galibos/resuelto';
import type { ProyectoInfraestructura } from './modelo';

/** Nominal widths are compared with this tolerance, in metres. */
const TOLERANCIA_ANCHO = 1e-9;

type Tipo = 'partes_altas' | 'partes_bajas';

/** The gauge of that type and name, if it exists. */
export function buscarGalibo(galibos: readonly GaliboResuelto[], tipo: Tipo, nombre: string): GaliboResuelto | undefined {
  return galibos.find((g) => g.tipo === tipo && g.nombre === nombre);
}

/** The upper-parts gauges, all of them, in collection order. */
export function galibosDePartesAltas(galibos: readonly GaliboResuelto[]): string[] {
  return galibos.filter((g) => g.tipo === 'partes_altas').map((g) => g.nombre);
}

/** Do the two gauges have the same nominal track gauge? false if either does not exist. */
export function sonCompatibles(galibos: readonly GaliboResuelto[], altas: string, bajas: string): boolean {
  const a = buscarGalibo(galibos, 'partes_altas', altas);
  const b = buscarGalibo(galibos, 'partes_bajas', bajas);
  return a !== undefined && b !== undefined && Math.abs(a.datos.lnom - b.datos.lnom) <= TOLERANCIA_ANCHO;
}

/** The lower-parts gauges with the same nominal track gauge as the given upper-parts one, in collection order. */
export function galibosDePartesBajasCompatibles(galibos: readonly GaliboResuelto[], altas: string): string[] {
  return galibos.filter((g) => g.tipo === 'partes_bajas' && sonCompatibles(galibos, altas, g.nombre)).map((g) => g.nombre);
}

/**
 * The project with consistent gauges: if the upper-parts one does not exist, the first in the collection, and if the lower-parts one is not
 * compatible with it, the first compatible one (or none, `''`, if there is none). If they already were, nothing changes.
 */
export function corregirGalibos(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[]): ProyectoInfraestructura {
  const altas = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas) ? p.galibo_partes_altas : (galibosDePartesAltas(galibos)[0] ?? '');
  const bajas = sonCompatibles(galibos, altas, p.galibo_partes_bajas) ? p.galibo_partes_bajas : (galibosDePartesBajasCompatibles(galibos, altas)[0] ?? '');
  return altas === p.galibo_partes_altas && bajas === p.galibo_partes_bajas ? p : { ...p, galibo_partes_altas: altas, galibo_partes_bajas: bajas };
}
