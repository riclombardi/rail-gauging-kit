// Drawing of the infrastructure gauge in SVG: the grid of the gauge drawing, larger (from -2,5 to 2,5 m on each side of the axis and from 0 to 6 m
// high), with the contours of the two chosen reference gauges (upper parts and lower parts) and the sides of the curve. Later it will also carry the
// installation contours that come out of the calculation. It is not edited: it is redrawn whole on every change. The SVG coordinates are metres, with
// the vertical axis inverted (y = -h).
import type { DrawingRange, PlanePoint } from '../../core/gauges/geometry';
import type { View } from '../../core/gauges/view';
import type { InsideSide } from '../../core/infrastructure/input';
import type { InstallationVertex } from '../../core/infrastructure/installation';
import type { PantographKind } from '../../core/infrastructure/pantograph';
import type { Speed } from '../../core/overhead/model';
import { canvasWithGrid, list, node, type DrawingLabels } from '../gauges/drawing';
import { helperRails, type Segment } from './rails';

/** What the infrastructure drawing covers: 2,5 m on each side of the track axis and 6 m high. */
export const INFRASTRUCTURE_RANGE: DrawingRange = { halfWidth: 2.5, totalHeight: 6 };

/** Distance from the axis to the centre of the text of a contour, in metres. */
const LABEL_OFFSET = 0.6;

/** The range that also covers a contour of that height, in whole metres. */
export const rangeUpTo = (height: number): DrawingRange => ({ ...INFRASTRUCTURE_RANGE, totalHeight: Math.max(INFRASTRUCTURE_RANGE.totalHeight, Math.ceil(height + 0.1)) });

/** A vertex over which the mouse is moved: the point of the calculated contour and that of the reference one it comes from. */
export type DrawnVertex = Pick<InstallationVertex, 'reference' | 'installation'>;

/** A contour to draw: its points (the complete contour, with its mirror image) and the style class. */
export interface DrawnContour {
  points: readonly { x: number; h: number }[];
  /** `gauge` and `lower`: the reference contours of upper and lower parts; `installation-gauge` and `installation-lower`: the installation ones that come from them; and those of the pantograph, the reference one and the calculated ones. */
  styleClass: 'gauge' | 'lower' | 'installation-gauge' | 'installation-lower' | 'pantograph-reference' | `pantograph-${PantographKind}-${Speed}`;
  /** In an installation contour, its vertices with those of the reference contour: the mouse is moved over them to see their coordinates. */
  vertices?: readonly DrawnVertex[];
  /** The name of the gauge the installation contour comes from. */
  gauge?: string;
  /** A text on the top line of the contour, on one side of the axis, so that those of contours of almost the same height do not overlap. */
  label?: { text: string; side: InsideSide };
}

export interface InfrastructureLabels extends DrawingLabels {
  inside: string;
  outside: string;
}

/**
 * The contours over the grid. `inside` is the side of the axis on which the inside of the curve lies (null on a straight), which is labelled at the
 * top together with the outside.
 */
/**
 * The vertices of an installation contour and the reference ones they come from, as points to move the mouse over. Each pair is a group with its
 * number (`data-vertex`), the same on both points, to highlight them together and give their coordinates. Its content (`data-ref-*`, `data-inst-*`)
 * is the metres, with full precision. The detail of a vertex is not here: it comes from its `InstallationVertex`.
 */
function activeVertices(vertices: readonly DrawnVertex[], contour: string, styleClass: DrawnContour['styleClass']): SVGGElement {
  const group = node('g', { class: `vertices vertices-${styleClass}` });
  vertices.forEach(({ reference, installation }, k) => {
    if (!Number.isFinite(installation.x) || !Number.isFinite(installation.h)) return;
    const cell = node('g', {
      class: 'vertex-infra',
      'data-vertex': `${contour}-${k}`,
      'data-ref-b': String(Math.abs(reference.x)),
      'data-ref-h': String(reference.h),
      'data-inst-b': String(Math.abs(installation.x)),
      'data-inst-h': String(installation.h),
      'data-side': reference.x === 0 ? '' : reference.x > 0 ? 'right' : 'left',
    });
    cell.append(
      node('line', { x1: reference.x, y1: -reference.h, x2: installation.x, y2: -installation.h, class: 'displacement' }),
      node('circle', { cx: reference.x, cy: -reference.h, class: 'vertex-reference' }),
      node('circle', { cx: installation.x, cy: -installation.h, class: 'vertex-installation' }),
    );
    group.append(cell);
  });
  return group;
}

/** The helper rails with their sleepers, at the back: behind the contours, but over the grid. */
function backgroundRails(inside: InsideSide | null): SVGGElement {
  const { rails, sleepers } = helperRails(inside);
  const group = node('g', { class: 'helper-rails', 'aria-hidden': 'true' });
  const stroke = ({ from, upTo, thickness, opacity }: Segment, styleClass: string) =>
    node('line', { x1: from.x, y1: -from.h, x2: upTo.x, y2: -upTo.h, class: styleClass, 'stroke-width': thickness, opacity: opacity });
  group.append(...sleepers.map((s) => stroke(s, 'helper-sleeper')), ...rails.map((s) => stroke(s, 'helper-rail')));
  return group;
}

/**
 * The lines a contour is drawn with. Those of the pantograph are drawn in pieces, the sides from the bottom and the top from the axis, so that the
 * dashes of two contours that coincide also do, and they are not seen as a continuous line.
 */
function linesOf({ points, styleClass }: DrawnContour): (readonly PlanePoint[])[] {
  if (!styleClass.startsWith('pantograph-')) return [points];
  const left = points.slice(0, points.length / 2);
  const right = points.slice(points.length / 2).reverse();
  if (styleClass === 'pantograph-reference') return [left, right]; // it is open at the top
  return [left, right, ...[left, right].map((side) => [{ x: 0, h: side.at(-1)!.h }, side.at(-1)!])];
}

export function drawInfrastructure(contours: readonly DrawnContour[], inside: InsideSide | null, view: View, range: DrawingRange, labels: InfrastructureLabels): SVGSVGElement {
  const svg = canvasWithGrid(view, range, labels);
  svg.append(backgroundRails(inside));
  for (const contour of contours) {
    const { points, styleClass } = contour;
    if (points.length === 0) continue;
    svg.append(node('polygon', { points: list(points), class: `fill-${styleClass}` }), ...linesOf(contour).map((x) => node('polyline', { points: list(x), class: `contour-${styleClass}` })));
  }
  // the texts, over all the lines
  for (const { points, styleClass, label } of contours) {
    if (label) svg.append(node('text', { x: label.side === 'left' ? -LABEL_OFFSET : LABEL_OFFSET, y: -Math.max(...points.map((p) => p.h)), class: `contour-label label-${styleClass}` }, label.text));
  }
  contours.forEach(({ styleClass, vertices }, c) => {
    if (vertices) svg.append(activeVertices(vertices, `${c}`, styleClass));
  });
  if (inside !== null) {
    const { halfWidth, totalHeight } = range;
    const label = (side: InsideSide, text: string) => node('text', { x: side === 'right' ? halfWidth : -halfWidth, y: -totalHeight, class: `curve-side side-${side}` }, text);
    svg.append(label(inside, labels.inside), label(inside === 'right' ? 'left' : 'right', labels.outside));
  }
  return svg;
}
