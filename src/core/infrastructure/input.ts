// Processing of the data of a section before calculating (SPEC.md, section 6): it is the only thing that looks at the sign of the radii. The
// calculation rules receive only absolute values and the side of the inside of the curve, and know nothing about signs. Pure functions.
import type { InfrastructureSection } from './model';

/** Which side of the track axis the inside of the curve is on, looking in the direction of travel. */
export type InsideSide = 'right' | 'left';

/** The data of a section as the calculation rules receive them. */
export interface CalculationInput {
  trackType: string;
  /** km/h. */
  speed: number;
  /** m, always positive; `Infinity` on a straight. */
  horizontalRadius: number;
  /** The side of the inside of the curve; null on a straight, which has none. */
  inside: InsideSide | null;
  /** mm, positive if the outer rail is raised. */
  cant: number;
  /** mm. */
  cantDeficiency: number;
  /** m, always positive; `Infinity` if it is infinite. */
  verticalRadius: number;
}

/**
 * The data of a section for the calculation: the sign of the horizontal radius becomes the side of the inside (positive, on the right; negative, on
 * the left) and the two radii, in absolute value, with `Infinity` where there is no radius.
 */
export function sectionInput(s: InfrastructureSection): CalculationInput {
  const horizontal = s.horizontal_radius;
  return {
    trackType: s.track_type,
    speed: s.speed,
    horizontalRadius: horizontal === null ? Number.POSITIVE_INFINITY : Math.abs(horizontal),
    inside: horizontal === null || horizontal === 0 ? null : horizontal > 0 ? 'right' : 'left',
    cant: s.cant,
    cantDeficiency: s.cant_deficiency,
    verticalRadius: s.vertical_radius === null ? Number.POSITIVE_INFINITY : Math.abs(s.vertical_radius),
  };
}
