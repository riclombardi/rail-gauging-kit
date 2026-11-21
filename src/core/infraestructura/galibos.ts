// Elección de los gálibos de referencia de un proyecto (SPEC.md, sección 6). El de partes altas se puede elegir entre todos; el de
// partes bajas, solo entre los que tienen el mismo ancho de vía nominal (`lnom`), y si cambia el de partes altas y el de partes
// bajas deja de ser compatible, pasa al primero que lo es, así que la incompatibilidad no puede darse editando. Trabaja con gálibos
// ya resueltos (`GaliboResuelto`), sin la colección ni sus referencias. Funciones puras.
import type { GaliboResuelto } from '../galibos/resuelto';
import type { ProyectoInfraestructura } from './modelo';

/** Los anchos nominales se comparan con esta tolerancia, en metros. */
const TOLERANCIA_ANCHO = 1e-9;

type Tipo = 'partes_altas' | 'partes_bajas';

/** El gálibo de ese tipo y nombre, si existe. */
export function buscarGalibo(galibos: readonly GaliboResuelto[], tipo: Tipo, nombre: string): GaliboResuelto | undefined {
  return galibos.find((g) => g.tipo === tipo && g.nombre === nombre);
}

/** Los gálibos de partes altas, todos, en el orden de la colección. */
export function galibosDePartesAltas(galibos: readonly GaliboResuelto[]): string[] {
  return galibos.filter((g) => g.tipo === 'partes_altas').map((g) => g.nombre);
}

/** ¿Tienen el mismo ancho de vía nominal los dos gálibos? false si alguno no existe. */
export function sonCompatibles(galibos: readonly GaliboResuelto[], altas: string, bajas: string): boolean {
  const a = buscarGalibo(galibos, 'partes_altas', altas);
  const b = buscarGalibo(galibos, 'partes_bajas', bajas);
  return a !== undefined && b !== undefined && Math.abs(a.datos.lnom - b.datos.lnom) <= TOLERANCIA_ANCHO;
}

/** Los gálibos de partes bajas con el mismo ancho de vía nominal que el de partes altas dado, en el orden de la colección. */
export function galibosDePartesBajasCompatibles(galibos: readonly GaliboResuelto[], altas: string): string[] {
  return galibos.filter((g) => g.tipo === 'partes_bajas' && sonCompatibles(galibos, altas, g.nombre)).map((g) => g.nombre);
}

/**
 * El proyecto con unos gálibos coherentes: si el de partes altas no existe, el primero de la colección, y si el de partes bajas no
 * es compatible con él, el primer compatible (o ninguno, `''`, si no hay). Si ya lo eran, no cambia nada.
 */
export function corregirGalibos(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[]): ProyectoInfraestructura {
  const altas = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas) ? p.galibo_partes_altas : (galibosDePartesAltas(galibos)[0] ?? '');
  const bajas = sonCompatibles(galibos, altas, p.galibo_partes_bajas) ? p.galibo_partes_bajas : (galibosDePartesBajasCompatibles(galibos, altas)[0] ?? '');
  return altas === p.galibo_partes_altas && bajas === p.galibo_partes_bajas ? p : { ...p, galibo_partes_altas: altas, galibo_partes_bajas: bajas };
}
