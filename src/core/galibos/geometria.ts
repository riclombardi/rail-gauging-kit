// Geometría del dibujo de un gálibo, como funciones puras: el contorno completo (la mitad guardada y su
// simétrica respecto al eje de vía) y los límites de la vista. El dibujo en SVG (src/web/galibos/) solo traduce
// esto a elementos. Todo en metros; el eje vertical es la altura `h`, hacia arriba.
import type { PuntoGalibo } from './modelo';

export interface PuntoPlano {
  /** Posición lateral respecto al eje de vía: negativa a la izquierda. */
  x: number;
  h: number;
}

/**
 * El contorno completo, de abajo a la izquierda, subiendo por la mitad izquierda (la simétrica), hasta arriba y
 * bajando por la derecha. Si el último punto está en el eje (b = 0) no se repite en el centro.
 */
export function contornoCompleto(puntos: readonly PuntoGalibo[]): PuntoPlano[] {
  const derecha = puntos.map((p): PuntoPlano => ({ x: p.b, h: p.h }));
  const izquierda = derecha.map((p): PuntoPlano => ({ x: p.x === 0 ? 0 : -p.x, h: p.h }));
  const bajada = [...derecha].reverse();
  const enElEje = derecha.at(-1)?.x === 0;
  return [...izquierda, ...(enElEje ? bajada.slice(1) : bajada)];
}

export interface Limites {
  /** Mitad del ancho que cubre la vista, a cada lado del eje. */
  semiancho: number;
  /** Altura máxima que cubre la vista. */
  alto: number;
}

/** Márgenes de la vista por encima del contorno, como fracción: deja sitio a las etiquetas. */
const MARGEN = 1.12;

/** Tamaño mínimo de la vista (semiancho y alto, en metros): un gálibo vacío o muy pequeño se ve del tamaño de uno normal. */
const MINIMO = { semiancho: 2, alto: 4 };

/** Límites de la vista: el contorno con un margen, y como mínimo el tamaño `MINIMO`. */
export function limitesDeVista(puntos: readonly PuntoGalibo[]): Limites {
  const bMax = Math.max(0, ...puntos.map((p) => (Number.isFinite(p.b) ? p.b : 0)));
  const hMax = Math.max(0, ...puntos.map((p) => (Number.isFinite(p.h) ? p.h : 0)));
  return { semiancho: Math.max(MINIMO.semiancho, bMax * MARGEN), alto: Math.max(MINIMO.alto, hMax * MARGEN) };
}

/** Valores de una cuadrícula cada `paso`, de 0 a `hasta` (incluido si cae justo). */
export function marcas(hasta: number, paso: number): number[] {
  const n = Math.floor(hasta / paso + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * paso * 1e6) / 1e6);
}
