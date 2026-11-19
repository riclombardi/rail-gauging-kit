// Geometría del dibujo de un gálibo, como funciones puras: el contorno completo (la mitad guardada y su
// simétrica respecto al eje de vía) y el rango fijo de la vista. El dibujo en SVG (src/web/galibos/) solo traduce
// esto a elementos. Todo en metros; el eje vertical es la altura `h`, hacia arriba.
import type { PuntoGalibo } from './modelo';

export interface PuntoPlano {
  /** Posición lateral respecto al eje de vía: negativa a la izquierda. */
  x: number;
  h: number;
}

/**
 * El contorno completo, siguiendo los puntos en el orden de la lista: sube por la mitad izquierda (la simétrica),
 * pasa del último punto a su simétrico y baja por la derecha. Si el último punto está en el eje (b = 0), no se
 * repite en el centro; si no lo está, se une directamente con su simétrico.
 */
export function contornoCompleto(puntos: readonly PuntoGalibo[]): PuntoPlano[] {
  const derecha = puntos.map((p): PuntoPlano => ({ x: p.b, h: p.h }));
  const izquierda = derecha.map((p): PuntoPlano => ({ x: p.x === 0 ? 0 : -p.x, h: p.h }));
  const bajada = [...derecha].reverse();
  const enElEje = derecha.at(-1)?.x === 0;
  return [...izquierda, ...(enElEje ? bajada.slice(1) : bajada)];
}

/**
 * Rango fijo del dibujo, en metros: a cada lado del eje de vía hasta `semiancho`, y de 0 (plano de rodadura) a
 * `alto`. Es el mismo para todos los gálibos, para poder compararlos a simple vista.
 */
export const RANGO = { semiancho: 2, alto: 5 } as const;

/** Valores de una cuadrícula cada `paso`, de 0 a `hasta` (incluido si cae justo). */
export function marcas(hasta: number, paso: number): number[] {
  const n = Math.floor(hasta / paso + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * paso * 1e6) / 1e6);
}
