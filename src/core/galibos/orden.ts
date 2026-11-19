// Condiciones de orden de los puntos de un gálibo, que dependen del tipo (SPEC.md, sección 6). Los puntos se
// unen en el orden de la lista, y estas condiciones dan consistencia a esa sucesión:
//
// - Partes altas: de abajo arriba, así que la `h` de un punto es igual o mayor que la del anterior.
// - Partes bajas: de afuera hacia adentro, así que la `b` de un punto es igual o menor que la del anterior.
// - Pantógrafo: sin condiciones, de momento.
import type { Coordenada, PuntoGalibo, TipoGalibo } from './modelo';

/** Qué coordenada no puede bajar (`h`) o subir (`b`) de un punto al siguiente. */
export interface CondicionesOrden {
  hNoDecrece: boolean;
  bNoCrece: boolean;
}

export const CONDICIONES_ORDEN: Readonly<Record<TipoGalibo, CondicionesOrden>> = {
  partes_altas: { hNoDecrece: true, bNoCrece: false },
  partes_bajas: { hNoDecrece: false, bNoCrece: true },
  pantografo: { hNoDecrece: false, bNoCrece: false },
};

/** ¿Rompe el orden que `despues` siga a `antes` en esa coordenada, para el tipo dado? */
export function rompeOrden(tipo: TipoGalibo, coordenada: Coordenada, antes: number, despues: number): boolean {
  const condiciones = CONDICIONES_ORDEN[tipo];
  if (coordenada === 'h' && condiciones.hNoDecrece) return despues < antes;
  if (coordenada === 'b' && condiciones.bNoCrece) return despues > antes;
  return false;
}

/** ¿Respeta el orden el valor del punto `k` con sus vecinos, el anterior y el siguiente? */
export function respetaOrden(tipo: TipoGalibo, puntos: readonly PuntoGalibo[], k: number, coordenada: Coordenada, valor: number): boolean {
  const anterior = puntos[k - 1];
  const siguiente = puntos[k + 1];
  return !(anterior && rompeOrden(tipo, coordenada, anterior[coordenada], valor)) && !(siguiente && rompeOrden(tipo, coordenada, valor, siguiente[coordenada]));
}
