// Drawing of a gauge in SVG (SPEC.md, section 6). It is not edited: it is redrawn whole on every change. The geometry (the complete contour, the
// range and the view) comes from the core; here it is only translated into elements. The SVG coordinates are metres, with the vertical axis inverted
// (y = -h).
//
// The zoom changes the `viewBox`, and with it the scale. What must always be seen at the same size (the line thickness, the numbers, the letters and
// the points) is not sized in metres: lines carry `vector-effect`, and everything else is given in screen pixels in the stylesheet, multiplying by
// `--u` (metres per pixel), which the editor updates when the view changes (`metresPerPixel`). The offsets of the labels with respect to their point
// are also in pixels (`transform`), so that they do not move away from the point when zooming in.
import { markedHeight, fullContour, marks, type DrawingRange } from '../../core/gauges/geometry';
import type { GaugePoint, GaugeType } from '../../core/gauges/model';
import { pointNames, fullPoints } from '../../core/gauges/rules';
import { viewBoxOf, type View } from '../../core/gauges/view';

const SVG = 'http://www.w3.org/2000/svg';

/** Texts of the drawing, already in the current language. */
export interface DrawingLabels {
  title: string;
  axisB: string;
  axisH: string;
}

type Attributes = Record<string, string | number>;

export function node<K extends keyof SVGElementTagNameMap>(label: K, attributes: Attributes = {}, text?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, label);
  for (const [name, value] of Object.entries(attributes)) e.setAttribute(name, typeof value === 'number' ? String(Math.round(value * 1e4) / 1e4) : value);
  if (text !== undefined) e.textContent = text;
  return e;
}

const line = (x1: number, y1: number, x2: number, y2: number, styleClass: string) => node('line', { x1, y1, x2, y2, class: styleClass });

/** The points as an `x,y` list of a polygon, with the vertical axis inverted. */
export const list = (points: readonly { x: number; h: number }[]) => points.map((p) => `${Math.round(p.x * 1e4) / 1e4},${Math.round(-p.h * 1e4) / 1e4}`).join(' ');

/** Number of a grid mark: without decimals if it is a whole number (0, 1, 2) and with one if not (0.5). */
const mark = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/**
 * The canvas of a gauge drawing, without any contour: the grid every 0,5 m with its numbers, the track axis, the axis titles and, if given, a marked
 * height (h = 0,4 m, the one that separates the lower parts from the upper ones). `range` is what the drawing covers and `view` the part that is
 * seen (the zoom). It is shared by the gauge drawing and the infrastructure one, which add their contours to it.
 */
export function canvasWithGrid(view: View, range: DrawingRange, marked: number | null, labels: DrawingLabels): SVGSVGElement {
  const { halfWidth, totalHeight } = range;
  const svg = node('svg', { viewBox: viewBoxOf(view), class: 'gauge-drawing', role: 'img', 'aria-label': labels.title });

  const verticals = marks(halfWidth, 0.5);
  const horizontals = marks(totalHeight, 0.5);
  const grid = node('g', { class: 'grid' });
  for (const b of verticals) for (const x of b === 0 ? [0] : [-b, b]) grid.append(line(x, 0, x, -totalHeight, 'grid-line'));
  for (const h of horizontals) grid.append(line(-halfWidth, -h, halfWidth, -h, 'grid-line'));
  svg.append(grid);

  const nums = node('g', { class: 'nums' });
  for (const b of verticals.filter((v) => Number.isInteger(v))) for (const x of b === 0 ? [0] : [-b, b]) nums.append(node('text', { x, y: 0, class: 'num number-b' }, mark(b)));
  for (const h of horizontals.filter((v) => Number.isInteger(v) && v > 0)) nums.append(node('text', { x: -halfWidth, y: -h, class: 'num number-h' }, mark(h)));
  nums.append(node('text', { x: halfWidth, y: 0, class: 'axis-title axis-b-title' }, labels.axisB));
  nums.append(node('text', { x: -halfWidth, y: -totalHeight, class: 'axis-title axis-h-title' }, labels.axisH));
  svg.append(nums);

  // The horizontal axis (h = 0) is one more grid line. The track axis is dashed, and the height that separates the lower parts from the upper ones,
  // marked and labelled, if given.
  svg.append(line(0, 0, 0, -totalHeight, 'track-axis'));
  if (marked !== null) {
    svg.append(line(-halfWidth, -marked, halfWidth, -marked, 'marked-height'), node('text', { x: halfWidth, y: -marked, class: 'height-title' }, mark(marked)));
  }
  return svg;
}

/**
 * The complete gauge (the stored half and its mirror image, joined following the points in table order) over a grid every 0,5 m, with the track axis,
 * the marked height (h = 0,4, in the upper and lower parts) and the points numbered as in the table. `selected` is the point of the table the
 * person is on; the named points (P, PT, given by the rules of `rules.ts`) are labelled.
 */
export function drawGauge(points: readonly GaugePoint[], type: GaugeType, selected: number | null, view: View, range: DrawingRange, labels: DrawingLabels): SVGSVGElement {
  const svg = canvasWithGrid(view, range, markedHeight(type), labels);

  if (points.length > 0) {
    const contour = fullContour(points, type);
    svg.append(node('polygon', { points: list(contour), class: 'gauge-fill' }), node('polyline', { points: list(contour), class: 'gauge-contour' }));
  }

  // All the points are hollow circles of the same size, named or not. To the right of each one, its number in the table and, if it has one, its name
  // in parentheses (`7 (PT)`), with the same colour and weight. If there is an axis point, it is the last one.
  const marked = node('g', { class: 'points' });
  const names = pointNames(points, type);
  fullPoints(points, type).forEach((p, k) => {
    const name = (names[k] ?? []).join('/');
    for (const x of p.b === 0 ? [0] : [-p.b, p.b]) {
      marked.append(node('circle', { cx: x, cy: -p.h, r: 0.03, class: 'point' }));
      if (k === selected) marked.append(node('circle', { cx: x, cy: -p.h, r: 0.07, class: 'selected-point' }));
    }
    marked.append(node('text', { x: p.b, y: -p.h, class: k === selected ? 'index selected-index' : 'index' }, name === '' ? String(k + 1) : `${k + 1} (${name})`));
  });
  svg.append(marked);
  return svg;
}
