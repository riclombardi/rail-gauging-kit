// Order conditions of the points of a gauge, which depend on the type (SPEC.md, section 6). The points are joined in list order, and these conditions
// give that sequence consistency:
//
// - Upper parts: from bottom to top, so the `h` of a point is equal to or greater than that of the previous one.
// - Lower parts: from outside to inside, so the `b` of a point is equal to or smaller than that of the previous one.
// - Pantograph: no conditions, for the moment.
import type { Coordinate, GaugePoint, GaugeType } from './model';

/** Which coordinate cannot decrease (`h`) or increase (`b`) from one point to the next. */
export interface OrderConditions {
  hDoesNotDecrease: boolean;
  bDoesNotGrow: boolean;
}

export const ORDER_CONDITIONS: Readonly<Record<GaugeType, OrderConditions>> = {
  upper_parts: { hDoesNotDecrease: true, bDoesNotGrow: false },
  lower_parts: { hDoesNotDecrease: false, bDoesNotGrow: true },
  pantograph: { hDoesNotDecrease: false, bDoesNotGrow: false },
};

/** Does `after` following `before` in that coordinate break the order, for the given type? */
export function breaksOrder(type: GaugeType, coordinate: Coordinate, before: number, after: number): boolean {
  const conditions = ORDER_CONDITIONS[type];
  if (coordinate === 'h' && conditions.hDoesNotDecrease) return after < before;
  if (coordinate === 'b' && conditions.bDoesNotGrow) return after > before;
  return false;
}

/** Does the value of point `k` respect the order with its neighbours, the previous and the next one? */
export function respectsOrder(type: GaugeType, points: readonly GaugePoint[], k: number, coordinate: Coordinate, value: number): boolean {
  const previous = points[k - 1];
  const next = points[k + 1];
  return !(previous && breaksOrder(type, coordinate, previous[coordinate], value)) && !(next && breaksOrder(type, coordinate, value, next[coordinate]));
}
