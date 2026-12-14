// Vertical random phenomena (EN 15273-3, 5.2.3.3): the track displacements (T_N), which affect the points exposed upwards or downwards, and the roll
// effects, which only count at the PT point.
import { sideOscillation } from './horizontals';
import { inRadians, flexibilityFactor, type CarbodyData, type OscillationExpression, type Side, type Term, type OscillationValue } from './model';

/**
 * Δh₁, vehicle oscillations (formula 8) at the PT point, with lateral coordinate b_PT: b_PT · (s₀ / L) · T_osc, or b_PT · (s₀ / 0,4) ·
 * tan(T_osc_alfa) if T_osc is the rotation angle of the body.
 */
export function verticalOscillation(bPT: number, carbody: CarbodyData, expression: OscillationExpression, value: number): number {
  return expression === 'cant' ? bPT * (carbody.s0 / carbody.L) * value : bPT * flexibilityFactor(carbody.s0) * Math.tan(inRadians(value));
}

/**
 * The geometric effect of the cant deviation at the PT point (formulas 9 to 12). The centre of rotation is on the lower rail. With positive cant, the
 * outside of the curve has (b_PT + L/2)·T_D/L (9) and the inside (b_PT − L/2)·T_D/L (10); with negative cant, they are swapped (11 and 12). On a
 * straight the larger of (9) and (10) is taken. A negative effect is neglected and limited to 0. The sign of the cant only chooses the formulas: the
 * side is given by the sign of the radius.
 */
export function geometricCantVertical(bPT: number, L: number, TD: number, side: Side | null, negativeCant: boolean): number {
  const towards = (bPT + L / 2) * (TD / L); // (9) and (11)
  const from = (bPT - L / 2) * (TD / L); // (10) and (12)
  if (side === null) return Math.max(towards, from, 0);
  const withSum = negativeCant ? side === 'inside' : side === 'outside';
  return withSum ? towards : Math.max(from, 0);
}

/** Δh₂, suspension effect of the cant deviation (formula 13): s₀ · b_PT · T_D / L. */
export function suspensionCantVertical(bPT: number, carbody: CarbodyData, TD: number): number {
  return carbody.s0 * bPT * (TD / carbody.L);
}

/** The two effects of T_D at the PT, always present together and not independent, as a single term: the geometric one, limited to 0, plus the suspension one. */
export function cantDeviationVertical(bPT: number, carbody: CarbodyData, TD: number, side: Side | null, negativeCant: boolean): number {
  return geometricCantVertical(bPT, carbody.L, TD, side, negativeCant) + suspensionCantVertical(bPT, carbody, TD);
}

/**
 * Δh₃ or Δh₄, vehicle dissymmetry at the PT (formulas 14 and 15): b_PT · tan(T), with T in degrees (T_charge, the load distribution, or T_susp, the
 * suspension adjustment). Like the other body rotation angles, they are given for s₀ = 0,4 and scaled by s₀ / 0,4.
 */
export function verticalDissymmetry(bPT: number, carbody: CarbodyData, degrees: number): number {
  return bPT * flexibilityFactor(carbody.s0) * Math.tan(inRadians(degrees));
}

/** What the vertical calculation needs at a point. */
export interface VerticalInput {
  readonly carbody: CarbodyData;
  /** The side of the curve on which the point lies; null on a straight. */
  readonly side: Side | null;
  readonly exposedUp: boolean;
  readonly exposedDown: boolean;
  /** Whether the point is the PT (also if it is P and PT at once). The roll effects only count there. */
  readonly isPT: boolean;
  /** The lateral coordinate b of the point, in absolute value: b_PT if it is the PT. */
  readonly b: number;
  /** Whether the cant is negative: the body is tilted towards the outside of the curve. */
  readonly negativeCant: boolean;
  readonly oscillationExpression: OscillationExpression;
  readonly oscillation: OscillationValue;
  readonly TD: number;
  /** In degrees. */
  readonly Tcharge: number;
  /** In degrees. */
  readonly Tsusp: number;
  /** T_N,o, the upward movement due to track maintenance. */
  readonly TNo: number;
  /** T_N,u, the downward movement, with the value that corresponds to the obstacle (attached to the track or not). */
  readonly TNu: number;
}

/** The vertical increments of a point, in the direction in which they move it: upwards if it is exposed upwards, and downwards if it is exposed downwards. */
export interface VerticalIncrements {
  readonly up: Term[];
  readonly down: Term[];
}

export function verticalPhenomena(e: VerticalInput): VerticalIncrements {
  const up: Term[] = [];
  if (e.exposedUp) {
    up.push({ phenomenon: 'T_No', value: e.TNo, isTrackDisplacement: true });
    if (e.isPT) {
      up.push({ phenomenon: 'T_osc', value: verticalOscillation(e.b, e.carbody, e.oscillationExpression, sideOscillation(e.oscillation, 'vertical', e.side)), isTrackDisplacement: false });
      up.push({ phenomenon: 'T_D', value: cantDeviationVertical(e.b, e.carbody, e.TD, e.side, e.negativeCant), isTrackDisplacement: true });
      up.push({ phenomenon: 'T_charge', value: verticalDissymmetry(e.b, e.carbody, e.Tcharge), isTrackDisplacement: false });
      up.push({ phenomenon: 'T_susp', value: verticalDissymmetry(e.b, e.carbody, e.Tsusp), isTrackDisplacement: false });
    }
  }
  const down: Term[] = e.exposedDown ? [{ phenomenon: 'T_Nu', value: e.TNu, isTrackDisplacement: true }] : [];
  return { up, down };
}
