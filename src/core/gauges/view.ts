// The view of the drawing of a gauge and its zoom, as pure functions (CLAUDE.md, rule 1): which part of the drawing is seen, how it is zoomed around
// a point and how it is panned. The SVG (src/web/gauges/) only applies the result to its `viewBox`. Everything in drawing coordinates: metres, with
// the vertical axis inverted (y = -h). The full view depends on the drawing range (`drawingRange`), which changes with the gauge type.
import type { DrawingRange } from './geometry';

/** The part of the drawing that is seen: its top-left corner and its size. Always with the proportions of the full view. */
export interface View {
  x: number;
  y: number;
  width: number;
  totalHeight: number;
}

/** Margin of the full view around the range, in metres: room for the axis numbers. */
const MARGIN = { lateral: 0.4, up: 0.25, down: 0.4 };

/** The whole drawing: the range with its margin. */
export function fullView(range: DrawingRange): View {
  return {
    x: -range.halfWidth - MARGIN.lateral,
    y: -range.totalHeight - MARGIN.up,
    width: 2 * (range.halfWidth + MARGIN.lateral),
    totalHeight: range.totalHeight + MARGIN.up + MARGIN.down,
  };
}

/** Maximum magnification relative to the full view. */
export const MAX_ZOOM = 10;

/** How much it zooms in or out with each press of the + and − buttons. */
export const ZOOM_STEP = 1.5;

/** Brings the view inside the full drawing, without changing its size. */
function within(v: View, complete: View): View {
  const x = Math.min(Math.max(v.x, complete.x), complete.x + complete.width - v.width);
  const y = Math.min(Math.max(v.y, complete.y), complete.y + complete.totalHeight - v.totalHeight);
  return { ...v, x, y };
}

/** Current magnification relative to the full view: 1 if everything is seen. */
export function zoomOf(v: View, complete: View): number {
  return complete.width / v.width;
}

/**
 * Zooms in (`factor` > 1) or out (`factor` < 1) the view, keeping the point (`cx`, `cy`) of the drawing fixed: the point under the mouse stays under
 * the mouse. The magnification stays between 1 (the whole drawing) and `MAX_ZOOM`.
 */
export function zoomIn(v: View, factor: number, cx: number, cy: number, complete: View): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, zoomOf(v, complete) * factor));
  const width = complete.width / zoom;
  const reason = width / v.width;
  return within({ x: cx - (cx - v.x) * reason, y: cy - (cy - v.y) * reason, width, totalHeight: complete.totalHeight / zoom }, complete);
}

/** Pans the view by `dx`, `dy` (in drawing coordinates), without leaving the drawing. */
export function pan(v: View, dx: number, dy: number, complete: View): View {
  return within({ ...v, x: v.x + dx, y: v.y + dy }, complete);
}

/** The centre of the view, which is where the buttons zoom. */
export function centerOf(v: View): { x: number; y: number } {
  return { x: v.x + v.width / 2, y: v.y + v.totalHeight / 2 };
}

/**
 * How many metres of the drawing one screen pixel occupies with this view, to give numbers, letters and points a size that does not change with the
 * zoom: a size in pixels is multiplied by this to convert it to metres.
 */
export function metresPerPixel(v: View, widthInPixels: number): number {
  return widthInPixels > 0 ? v.width / widthInPixels : 0;
}

/** The value of the `viewBox` attribute of a view. */
export function viewBoxOf(v: View): string {
  const r = (n: number) => String(Math.round(n * 1e4) / 1e4);
  return `${r(v.x)} ${r(v.y)} ${r(v.width)} ${r(v.totalHeight)}`;
}
