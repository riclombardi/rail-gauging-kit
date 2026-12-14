// The matrix of rules per point of a gauge (SPEC.md, section 6): for each point of the reference contour, the associated rules already resolved at
// its height (`rulesAtElevation`) and what is only known by looking at the point inside the contour, which is not a property of the whole gauge. Today
// that is whether the point is the **PT** and its **exposure**: whether the point is exposed upwards or downwards, that is, whether moving from it in
// that direction leaves the reference contour. Whoever needs to know whether a point is exposed asks here; the exposure rule does not leave this
// module. Pure functions.
import type { GaugePoint, GaugeType } from './model';
import { pointNames, fullPoints } from './rules';
import { rulesAtElevation, type RulesAtElevation } from './rulesAtElevation';
import type { ResolvedGauge } from './resolved';

/** The rules of a gauge at one of its points: those of its height, and the information of the point in the contour. */
export interface RulesAtPoint extends RulesAtElevation {
  /** The lateral coordinate b of the point in the stored half of the contour; 0 at the axis point. The mirror point inherits everything else. */
  readonly b: number;
  /** Whether the point is the PT (also if it is P and PT at once): the roll effects only count there. */
  readonly isPT: boolean;
  /** Whether moving upwards from the point leaves the reference contour. */
  readonly exposedUp: boolean;
  /** Whether moving downwards from the point leaves the reference contour. */
  readonly exposedDown: boolean;
}

interface Exposure {
  up: boolean;
  down: boolean;
}

/**
 * Is the point (with coordinate `b`) exposed towards the side of `neighbor`, the next point in that direction? If b decreases towards that side, yes;
 * if it increases, no; if it stays constant, only if towards the opposite side (`contrary`) it increases. Without a neighbour, it cannot be said:
 * no.
 */
function exposedTowards(b: number, neighbor: GaugePoint | undefined, contrary: GaugePoint | undefined): boolean {
  if (!neighbor) return false;
  if (neighbor.b < b) return true;
  if (neighbor.b > b) return false;
  return contrary !== undefined && contrary.b > b;
}

/**
 * Upper parts: the points go from bottom to top (the previous one is the lower one and the next one the upper one). The first is always considered
 * exposed downwards and the last (the axis one) upwards; the others, by the behaviour of b towards their neighbours.
 */
function upperPartsExposure(points: readonly GaugePoint[]): Exposure[] {
  const last = points.length - 1;
  return points.map((p, k) => {
    const down = points[k - 1];
    const up = points[k + 1];
    return { up: k === last || exposedTowards(p.b, up, down), down: k === 0 || exposedTowards(p.b, down, up) };
  });
}

/** Lower parts: the contour faces downwards, and all its points are considered exposed downwards and none upwards. */
const lowerPartsExposure = (points: readonly GaugePoint[]): Exposure[] => points.map(() => ({ up: false, down: true }));

/** The pantograph has no vertical projections, for the moment: no point is exposed. */
const pantographExposure = (points: readonly GaugePoint[]): Exposure[] => points.map(() => ({ up: false, down: false }));

const EXPOSURE: Readonly<Record<GaugeType, (points: readonly GaugePoint[]) => Exposure[]>> = {
  upper_parts: upperPartsExposure,
  lower_parts: lowerPartsExposure,
  pantograph: pantographExposure,
};

/**
 * The rules of the gauge at each point of the stored half of the contour, in table order and, at the end, the axis point if there is one
 * (`fullPoints`). A point exposed on both sides is still a single entry, with both fields active.
 */
export function rulesAtPoints(gauge: ResolvedGauge): RulesAtPoint[] {
  const points = fullPoints(gauge.points, gauge.type);
  const exposure = EXPOSURE[gauge.type](points);
  const names = pointNames(gauge.points, gauge.type); // the axis point, if there is one, has no name
  const byHeight = new Map<number, RulesAtElevation>();
  const rulesAt = (h: number): RulesAtElevation => {
    let r = byHeight.get(h);
    if (!r) byHeight.set(h, (r = rulesAtElevation(gauge, h)));
    return r;
  };
  return points.map((p, k) => ({ ...rulesAt(p.h), b: p.b, isPT: names[k]?.includes('PT') ?? false, exposedUp: exposure[k]!.up, exposedDown: exposure[k]!.down }));
}
