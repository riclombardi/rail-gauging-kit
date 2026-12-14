// Geometry of the drawing of a gauge, as pure functions: the complete contour (the stored half and its mirror image about the track axis) and the
// drawing range. The SVG drawing (src/web/galibos/) only translates this into elements. Everything in metres; the vertical axis is the height `h`,
// upwards.
import type { PuntoGalibo, TipoGalibo } from './modelo';
import { ALTURA_DE_SEPARACION, RANGO_B, RANGOS_H } from './rangos';
import { puntosCompletos } from './reglas';

export interface PuntoPlano {
  /** Lateral position with respect to the track axis: negative on the left. */
  x: number;
  h: number;
}

/**
 * The complete contour, following the points in list order: it goes up the left half (the mirror image), reaches the axis point (`puntoDelEje`,
 * deduced; the lower parts and the pantograph do not have it, and their last point is joined to its mirror image) and comes down the right side.
 */
export function contornoCompleto(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): PuntoPlano[] {
  const derecha = puntosCompletos(puntos, tipo).map((p): PuntoPlano => ({ x: p.b, h: p.h }));
  const izquierda = derecha.map((p): PuntoPlano => ({ x: p.x === 0 ? 0 : -p.x, h: p.h }));
  const bajada = [...derecha].reverse();
  const enElEje = derecha.at(-1)?.x === 0;
  return [...izquierda, ...(enElEje ? bajada.slice(1) : bajada)];
}

/** What the drawing covers, in metres: on each side of the track axis up to `semiancho`, and from 0 (running table) to `alto`. */
export interface RangoDibujo {
  semiancho: number;
  alto: number;
}

/** Minimum height covered by the drawing: from 0 to 5 m. */
const ALTO_MINIMO = 5;

/**
 * The drawing range of a gauge of the given type, fixed for each type: 2 m on each side of the axis (the maximum width of any gauge) and from 0 to 5
 * m, or up to the maximum height of the type if it exceeds 5 (the pantograph, 6,5 m).
 */
export function rangoDeDibujo(tipo: TipoGalibo): RangoDibujo {
  return { semiancho: RANGO_B.max, alto: Math.max(ALTO_MINIMO, RANGOS_H[tipo].max) };
}

/**
 * The height that is marked in the drawing, besides the grid: the one that separates the lower parts from the upper ones, which is the limit between
 * the two. The pantograph does not have it.
 */
export function alturaMarcada(tipo: TipoGalibo): number | null {
  return tipo === 'pantografo' ? null : ALTURA_DE_SEPARACION;
}

/** Grid values every `paso`, from 0 to `hasta` (included if it falls exactly). */
export function marcas(hasta: number, paso: number): number[] {
  const n = Math.floor(hasta / paso + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * paso * 1e6) / 1e6);
}
