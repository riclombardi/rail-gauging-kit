// The view of the drawing of a gauge and its zoom, as pure functions (CLAUDE.md, rule 1): which part of the drawing is seen, how it is zoomed around
// a point and how it is panned. The SVG (src/web/galibos/) only applies the result to its `viewBox`. Everything in drawing coordinates: metres, with
// the vertical axis inverted (y = -h). The full view depends on the drawing range (`rangoDeDibujo`), which changes with the gauge type.
import type { RangoDibujo } from './geometria';

/** The part of the drawing that is seen: its top-left corner and its size. Always with the proportions of the full view. */
export interface Vista {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Margin of the full view around the range, in metres: room for the axis numbers. */
const MARGEN = { lateral: 0.4, arriba: 0.25, abajo: 0.4 };

/** The whole drawing: the range with its margin. */
export function vistaCompleta(rango: RangoDibujo): Vista {
  return {
    x: -rango.semiancho - MARGEN.lateral,
    y: -rango.alto - MARGEN.arriba,
    ancho: 2 * (rango.semiancho + MARGEN.lateral),
    alto: rango.alto + MARGEN.arriba + MARGEN.abajo,
  };
}

/** Maximum magnification relative to the full view. */
export const AMPLIACION_MAXIMA = 10;

/** How much it zooms in or out with each press of the + and − buttons. */
export const PASO_ZOOM = 1.5;

/** Brings the view inside the full drawing, without changing its size. */
function dentro(v: Vista, completa: Vista): Vista {
  const x = Math.min(Math.max(v.x, completa.x), completa.x + completa.ancho - v.ancho);
  const y = Math.min(Math.max(v.y, completa.y), completa.y + completa.alto - v.alto);
  return { ...v, x, y };
}

/** Current magnification relative to the full view: 1 if everything is seen. */
export function ampliacionDe(v: Vista, completa: Vista): number {
  return completa.ancho / v.ancho;
}

/**
 * Zooms in (`factor` > 1) or out (`factor` < 1) the view, keeping the point (`cx`, `cy`) of the drawing fixed: the point under the mouse stays under
 * the mouse. The magnification stays between 1 (the whole drawing) and `AMPLIACION_MAXIMA`.
 */
export function ampliar(v: Vista, factor: number, cx: number, cy: number, completa: Vista): Vista {
  const ampliacion = Math.min(AMPLIACION_MAXIMA, Math.max(1, ampliacionDe(v, completa) * factor));
  const ancho = completa.ancho / ampliacion;
  const razon = ancho / v.ancho;
  return dentro({ x: cx - (cx - v.x) * razon, y: cy - (cy - v.y) * razon, ancho, alto: completa.alto / ampliacion }, completa);
}

/** Pans the view by `dx`, `dy` (in drawing coordinates), without leaving the drawing. */
export function desplazar(v: Vista, dx: number, dy: number, completa: Vista): Vista {
  return dentro({ ...v, x: v.x + dx, y: v.y + dy }, completa);
}

/** The centre of the view, which is where the buttons zoom. */
export function centroDe(v: Vista): { x: number; y: number } {
  return { x: v.x + v.ancho / 2, y: v.y + v.alto / 2 };
}

/**
 * How many metres of the drawing one screen pixel occupies with this view, to give numbers, letters and points a size that does not change with the
 * zoom: a size in pixels is multiplied by this to convert it to metres.
 */
export function metrosPorPixel(v: Vista, anchoEnPixeles: number): number {
  return anchoEnPixeles > 0 ? v.ancho / anchoEnPixeles : 0;
}

/** The value of the `viewBox` attribute of a view. */
export function viewBoxDe(v: Vista): string {
  const r = (n: number) => String(Math.round(n * 1e4) / 1e4);
  return `${r(v.x)} ${r(v.y)} ${r(v.ancho)} ${r(v.alto)}`;
}
