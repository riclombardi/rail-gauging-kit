// The vertical projections of a gauge (SPEC.md, section 6): which projections each type has, the variables their formulas accept and their initial
// value. Pure functions; the calculation is in `kinematics.ts`.
import { HEIGHT_VARIABLE } from './basicData';
import type { VerticalReference, VerticalProjection, VerticalProjectionTable, GaugeType } from './model';

/** The vertical radius variable of the vertical projection formulas: Rv. */
export const VERTICAL_RADIUS_VARIABLE = 'Rv';

/** The only variables those formulas accept: the vertical radius and the height of the point (the same as in the k_h table). */
export const VERTICAL_VARIABLES: readonly string[] = [VERTICAL_RADIUS_VARIABLE, HEIGHT_VARIABLE];

/** The vertical projections of each type: the lower parts have no upward faces. */
const PROJECTIONS_OF_TYPE: Record<GaugeType, readonly VerticalProjection[]> = {
  upper_parts: ['lower', 'upper'],
  lower_parts: ['lower'],
};

export function verticalProjectionsOf(type: GaugeType): readonly VerticalProjection[] {
  return PROJECTIONS_OF_TYPE[type];
}

/** Are they «same vertical projections as another gauge» and not own formulas? */
export function isVerticalReference(v: VerticalProjectionTable | VerticalReference): v is VerticalReference {
  return 'same_vertical_projections_as' in v;
}

/** The formulas a new gauge starts with: at 0, which the validation flags until they are written. */
export function initialVerticals(type: GaugeType): { vertical_projections: VerticalProjectionTable } {
  return { vertical_projections: Object.fromEntries(verticalProjectionsOf(type).map((s) => [s, 0])) as VerticalProjectionTable };
}
