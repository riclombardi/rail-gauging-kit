// Random phenomena of EN 15273-3 (SPEC.md, section 6): the lateral (Δb) and vertical (Δh) increments that vehicle oscillations, track movements and
// asymmetries produce at a point of a reference contour. They are physical laws or agreed approximations: the formulas live in the program and the
// user does not edit them. This module only has the formulas, over numbers, and knows nothing about gauges, sections or calculation methods; how the
// increments are combined (arithmetic sum, quadratic sum with K...) is up to whoever uses them. Pure functions.

/** Side of the curve on which a point lies: the inside or the outside. On a straight there is none, and the data that carry a side are taken from the outside (`a`). */
export type Side = 'inside' | 'outside';

/** The gauge data used by the formulas, at the height of the point: L, s₀ (which may depend on k_h) and the height of the roll centre h_c0. All in metres. */
export interface CarbodyData {
  readonly L: number;
  readonly s0: number;
  readonly hc0: number;
}

/** How T_osc is given: as a cant deficiency (T_osc, in metres) or as the rotation angle of the body (T_osc_alfa, in degrees). */
export const OSCILLATION_EXPRESSIONS = ['cant', 'angle'] as const;
export type OscillationExpression = (typeof OSCILLATION_EXPRESSIONS)[number];

/** The value of T_osc (or of T_osc_alfa) on the outside (`a`) and on the inside (`i`) of the curve. */
export interface OscillationValue {
  readonly a: number;
  readonly i: number;
}

/** The phenomena that contribute a term. */
export type Phenomenon = 'T_osc' | 'T_voie' | 'T_D' | 'T_charge' | 'T_susp' | 'T_No' | 'T_Nu';

/**
 * An increment (m, non-negative) of a phenomenon at a point. `isTrackDisplacement` says whether it is a track displacement (T_voie, T_N, T_D), which the
 * verification method does not take into account.
 */
export interface Term {
  readonly phenomenon: Phenomenon;
  readonly value: number;
  readonly isTrackDisplacement: boolean;
}

/**
 * The value of s₀ for which the rotation angles of the body (T_osc_alfa, T_charge and T_susp) are given. With another s₀, a more or less flexible
 * gauge, the effect of those angles is proportional: it is multiplied by s₀ / 0,4.
 */
export const REFERENCE_S0 = 0.4;

/** The factor by which the effect of a body rotation angle is scaled in a gauge of flexibility s₀: s₀ / 0,4. */
export const flexibilityFactor = (s0: number): number => s0 / REFERENCE_S0;

/** The positive part, `( )>0` of the standard. */
export const upperPart = (x: number): number => Math.max(x, 0);

export const inRadians = (degrees: number): number => (degrees * Math.PI) / 180;
