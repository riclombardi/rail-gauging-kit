// Geometría del dibujo de un gálibo, como funciones puras: el contorno completo (la mitad guardada y su
// simétrica respecto al eje de vía) y el rango del dibujo. El dibujo en SVG (src/web/galibos/) solo traduce
// esto a elementos. Todo en metros; el eje vertical es la altura `h`, hacia arriba.
import type { PuntoGalibo, TipoGalibo } from './modelo';
import { RANGO_B, RANGOS_H } from './rangos';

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

/** Lo que abarca el dibujo, en metros: a cada lado del eje de vía hasta `semiancho`, y de 0 (plano de rodadura) a `alto`. */
export interface RangoDibujo {
  semiancho: number;
  alto: number;
}

/** Altura que abarca el dibujo como mínimo: de 0 a 5 m. */
const ALTO_MINIMO = 5;

/**
 * El rango del dibujo de un gálibo del tipo dado, fijo para cada tipo: 2 m a cada lado del eje (la anchura
 * máxima de cualquier gálibo) y de 0 a 5 m, o hasta la altura máxima del tipo si pasa de 5 (el pantógrafo, 6,5 m).
 */
export function rangoDeDibujo(tipo: TipoGalibo): RangoDibujo {
  return { semiancho: RANGO_B.max, alto: Math.max(ALTO_MINIMO, RANGOS_H[tipo].max) };
}

/** Valores de una cuadrícula cada `paso`, de 0 a `hasta` (incluido si cae justo). */
export function marcas(hasta: number, paso: number): number[] {
  const n = Math.floor(hasta / paso + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * paso * 1e6) / 1e6);
}
