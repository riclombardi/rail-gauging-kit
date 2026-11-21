// Elección de los gálibos de referencia de un proyecto (SPEC.md, sección 6). El de partes altas se puede elegir entre todos; el de
// partes bajas, solo entre los que tienen el mismo ancho de vía nominal (`lnom`), y si cambia el de partes altas y el de partes
// bajas deja de ser compatible, pasa al primero que lo es, así que la incompatibilidad no puede darse editando. Funciones puras.
import { resolverDatos } from '../galibos/cinematica';
import type { ColeccionGalibos } from '../galibos/modelo';
import type { ProyectoInfraestructura } from './modelo';

/** Los anchos nominales se comparan con esta tolerancia, en metros. */
const TOLERANCIA_ANCHO = 1e-9;

/** El ancho de vía nominal del gálibo `i`, propio o por referencia; null si no se resuelve. */
export function anchoNominal(c: ColeccionGalibos, i: number): number | null {
  const datos = resolverDatos(c, i);
  return datos.ok ? datos.datos.lnom : null;
}

/** Los gálibos de partes altas, todos, en el orden de la colección. */
export function galibosDePartesAltas(c: ColeccionGalibos): string[] {
  return c.galibos.filter((g) => g.tipo === 'partes_altas').map((g) => g.nombre);
}

function indiceDe(c: ColeccionGalibos, tipo: 'partes_altas' | 'partes_bajas', nombre: string): number {
  return c.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre);
}

/** ¿Tienen el mismo ancho de vía nominal los dos gálibos? false si alguno no existe o no tiene datos. */
export function sonCompatibles(c: ColeccionGalibos, altas: string, bajas: string): boolean {
  const a = anchoNominal(c, indiceDe(c, 'partes_altas', altas));
  const b = anchoNominal(c, indiceDe(c, 'partes_bajas', bajas));
  return a !== null && b !== null && Math.abs(a - b) <= TOLERANCIA_ANCHO;
}

/** Los gálibos de partes bajas con el mismo ancho de vía nominal que el de partes altas dado, en el orden de la colección. */
export function galibosDePartesBajasCompatibles(c: ColeccionGalibos, altas: string): string[] {
  return c.galibos.filter((g) => g.tipo === 'partes_bajas' && sonCompatibles(c, altas, g.nombre)).map((g) => g.nombre);
}

/**
 * El proyecto con unos gálibos coherentes: si el de partes altas no existe, el primero de la colección, y si el de partes bajas no
 * es compatible con él, el primer compatible (o ninguno, `''`, si no hay). Si ya lo eran, no cambia nada.
 */
export function corregirGalibos(p: ProyectoInfraestructura, c: ColeccionGalibos): ProyectoInfraestructura {
  const altas = indiceDe(c, 'partes_altas', p.galibo_partes_altas) !== -1 ? p.galibo_partes_altas : (galibosDePartesAltas(c)[0] ?? '');
  const bajas = sonCompatibles(c, altas, p.galibo_partes_bajas) ? p.galibo_partes_bajas : (galibosDePartesBajasCompatibles(c, altas)[0] ?? '');
  return altas === p.galibo_partes_altas && bajas === p.galibo_partes_bajas ? p : { ...p, galibo_partes_altas: altas, galibo_partes_bajas: bajas };
}
