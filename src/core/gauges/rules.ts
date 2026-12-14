// Rules that give names to the points of a gauge. Nobody writes the name and it is not stored: the application determines it every time the gauge
// changes, with these rules.
//
// - P is the highest of the points that have the greatest width (maximum b). It is generally the one used to calculate the track spacing.
// - PT is the point that delimits the top face of the gauge: of all the points with the greatest height (maximum h), the outermost one (the one with
// the greatest b).
//
// With equal points the first in the list wins. Points with a coordinate that is not a number are ignored. The same point can be P and PT at once (a
// rectangular gauge). Only the upper parts have these points.
import type { GaugePoint, GaugeType } from './model';

export const POINT_NAMES = ['P', 'PT'] as const;
export type PointName = (typeof POINT_NAMES)[number];

const hasFiniteCoordinates = (p: GaugePoint) => Number.isFinite(p.b) && Number.isFinite(p.h);

/** Position of the first point that maximises `main` and, among ties, `secondary`; null if there are no valid points. */
function bestPoint(points: readonly GaugePoint[], main: 'b' | 'h', secondary: 'b' | 'h'): number | null {
  let best: number | null = null;
  points.forEach((p, k) => {
    if (!hasFiniteCoordinates(p)) return;
    const actual = best === null ? undefined : points[best];
    if (!actual || p[main] > actual[main] || (p[main] === actual[main] && p[secondary] > actual[secondary])) best = k;
  });
  return best;
}

/** Position of point P: the highest among those with the greatest b. */
export function positionP(points: readonly GaugePoint[]): number | null {
  return bestPoint(points, 'b', 'h');
}

/** Position of point PT: the outermost among those with the greatest h. */
export function positionPT(points: readonly GaugePoint[]): number | null {
  return bestPoint(points, 'h', 'b');
}

/** Does the gauge type have P and PT points? Only the upper parts: in the lower parts and the pantograph they do not exist. */
export function hasPAndPTPoints(type: GaugeType): boolean {
  return type === 'upper_parts';
}

/** The names of each point, in list order: empty if it has none (almost all), `P`, `PT` or both; and empty for all if the type has neither P nor PT. */
export function pointNames(points: readonly GaugePoint[], type: GaugeType): PointName[][] {
  const p = hasPAndPTPoints(type) ? positionP(points) : null;
  const pt = hasPAndPTPoints(type) ? positionPT(points) : null;
  return points.map((_, k): PointName[] => [...(k === p ? (['P'] as const) : []), ...(k === pt ? (['PT'] as const) : [])]);
}

/**
 * The track axis point, which closes the contour: at b = 0 and at the height of the PT point, the maximum of the gauge. Nobody writes it and it is
 * not stored: it is deduced from the other points. null if there is no valid one or if the type has no PT (lower parts and pantograph), in which case
 * the last point is joined to its mirror image.
 */
export function axisPoint(points: readonly GaugePoint[], type: GaugeType): GaugePoint | null {
  const pt = hasPAndPTPoints(type) ? positionPT(points) : null;
  const point = pt === null ? undefined : points[pt];
  return point ? { b: 0, h: point.h } : null;
}

/** The points of the gauge, the stored ones and, at the end, the deduced axis point (which is the last one of the table and of the contour). */
export function fullPoints(points: readonly GaugePoint[], type: GaugeType): GaugePoint[] {
  const axis = axisPoint(points, type);
  return axis ? [...points, axis] : [...points];
}
