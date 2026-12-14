// Order conditions of the points of a gauge, which depend on the type (SPEC.md, section 6). The points are joined in list order, and these conditions
// give that sequence consistency:
//
// - Upper parts: from bottom to top, so the `h` of a point is equal to or greater than that of the previous one.
// - Lower parts: from outside to inside, so the `b` of a point is equal to or smaller than that of the previous one.
// - Pantograph: no conditions, for the moment.
import type { Coordenada, PuntoGalibo, TipoGalibo } from './modelo';

/** Which coordinate cannot decrease (`h`) or increase (`b`) from one point to the next. */
export interface CondicionesOrden {
  hNoDecrece: boolean;
  bNoCrece: boolean;
}

export const CONDICIONES_ORDEN: Readonly<Record<TipoGalibo, CondicionesOrden>> = {
  partes_altas: { hNoDecrece: true, bNoCrece: false },
  partes_bajas: { hNoDecrece: false, bNoCrece: true },
  pantografo: { hNoDecrece: false, bNoCrece: false },
};

/** Does `despues` following `antes` in that coordinate break the order, for the given type? */
export function rompeOrden(tipo: TipoGalibo, coordenada: Coordenada, antes: number, despues: number): boolean {
  const condiciones = CONDICIONES_ORDEN[tipo];
  if (coordenada === 'h' && condiciones.hNoDecrece) return despues < antes;
  if (coordenada === 'b' && condiciones.bNoCrece) return despues > antes;
  return false;
}

/** Does the value of point `k` respect the order with its neighbours, the previous and the next one? */
export function respetaOrden(tipo: TipoGalibo, puntos: readonly PuntoGalibo[], k: number, coordenada: Coordenada, valor: number): boolean {
  const anterior = puntos[k - 1];
  const siguiente = puntos[k + 1];
  return !(anterior && rompeOrden(tipo, coordenada, anterior[coordenada], valor)) && !(siguiente && rompeOrden(tipo, coordenada, valor, siguiente[coordenada]));
}
