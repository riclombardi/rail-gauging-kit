// Geometry of the drawing of a gauge, as pure functions: the complete contour (the stored half and its mirror image about the track axis) and the
// drawing range. The SVG drawing (src/web/gauges/) only translates this into elements. Everything in metres; the vertical axis is the height `h`,
// upwards.
import type { GaugePoint, GaugeType } from './model';
import { PARTS_SEPARATION_HEIGHT, B_RANGE, H_RANGES } from './ranges';
import { fullPoints } from './rules';

export interface PlanePoint {
  /** Lateral position with respect to the track axis: negative on the left. */
  x: number;
  h: number;
}

/**
 * The complete contour, following the points in list order: it goes up the left half (the mirror image), reaches the axis point (`axisPoint`,
 * deduced; the lower parts and the pantograph do not have it, and their last point is joined to its mirror image) and comes down the right side.
 */
export function fullContour(points: readonly GaugePoint[], type: GaugeType): PlanePoint[] {
  const right = fullPoints(points, type).map((p): PlanePoint => ({ x: p.b, h: p.h }));
  const left = right.map((p): PlanePoint => ({ x: p.x === 0 ? 0 : -p.x, h: p.h }));
  const descent = [...right].reverse();
  const onAxis = right.at(-1)?.x === 0;
  return [...left, ...(onAxis ? descent.slice(1) : descent)];
}

/** What the drawing covers, in metres: on each side of the track axis up to `halfWidth`, and from 0 (running table) to `totalHeight`. */
export interface DrawingRange {
  halfWidth: number;
  totalHeight: number;
}

/** Minimum height covered by the drawing: from 0 to 5 m. */
const MIN_HEIGHT = 5;

/**
 * The drawing range of a gauge of the given type, fixed for each type: 2 m on each side of the axis (the maximum width of any gauge) and from 0 to 5
 * m, or up to the maximum height of the type if it exceeds 5 (the pantograph, 6,5 m).
 */
export function drawingRange(type: GaugeType): DrawingRange {
  return { halfWidth: B_RANGE.max, totalHeight: Math.max(MIN_HEIGHT, H_RANGES[type].max) };
}

/**
 * The height that is marked in the drawing, besides the grid: the one that separates the lower parts from the upper ones, which is the limit between
 * the two. The pantograph does not have it.
 */
export function markedHeight(type: GaugeType): number | null {
  return type === 'pantograph' ? null : PARTS_SEPARATION_HEIGHT;
}

/** Grid values every `step`, from 0 to `upTo` (included if it falls exactly). */
export function marks(upTo: number, step: number): number[] {
  const n = Math.floor(upTo / step + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * step * 1e6) / 1e6);
}
