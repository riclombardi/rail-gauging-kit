// Lateral random phenomena (EN 15273-3, 5.2.2.3): the Δb increments that widen the reference contour at a point of height h.
import { inRadians, flexibilityFactor, upperPart, type CarbodyData, type OscillationExpression, type Side, type Term, type OscillationValue } from './model';

/**
 * The T_osc value that acts on one side. Laterally, the outside of the curve uses T_osc,a and the inside T_osc,i; vertically it is the other way
 * round, because the rotation of the body moves the contour sideways towards the outside and raises it on the inside. On a straight, T_osc,a is used,
 * also vertically.
 */
export function sideOscillation(value: OscillationValue, direction: 'lateral' | 'vertical', side: Side | null): number {
  if (side === null) return value.a;
  return (direction === 'lateral') === (side === 'outside') ? value.a : value.i;
}

/**
 * Δb₁, vehicle oscillations due to track irregularities (formula 1): (s₀ / L) · T_osc · (h − h_c0)>0 if T_osc is a cant deficiency, and (s₀ / 0,4) ·
 * tan(T_osc_alfa) · (h − h_c0)>0 if it is the rotation angle of the body, like the dissymmetries (see `flexibilityFactor`).
 */
export function lateralOscillation(h: number, carbody: CarbodyData, expression: OscillationExpression, value: number): number {
  const height = upperPart(h - carbody.hc0);
  return expression === 'cant' ? (carbody.s0 / carbody.L) * value * height : flexibilityFactor(carbody.s0) * Math.tan(inRadians(value)) * height;
}

/** Δb₂, geometric effect of the cant deviation (formula 2): (T_D / L) · h. */
export function geometricCantLateral(h: number, carbody: CarbodyData, TD: number): number {
  return (TD / carbody.L) * h;
}

/** Δb₃, suspension effect of the cant deviation (formula 3): (s₀ / L) · T_D · (h − h_c0)>0. */
export function suspensionCantLateral(h: number, carbody: CarbodyData, TD: number): number {
  return (carbody.s0 / carbody.L) * TD * upperPart(h - carbody.hc0);
}

/** The two effects of T_D, which are always present together and are not independent, as a single term: Δb₂ + Δb₃. */
export function cantDeviationLateral(h: number, carbody: CarbodyData, TD: number): number {
  return geometricCantLateral(h, carbody, TD) + suspensionCantLateral(h, carbody, TD);
}

/**
 * Δb₄ or Δb₅, dissymmetry (formulas 5 and 6): tan(T) · (h − h_c0)>0, with T in degrees (T_charge, the load distribution, or T_susp, the suspension
 * adjustment), given for s₀ = 0,4 and scaled by s₀ / 0,4 for a more or less flexible gauge.
 */
export function lateralDissymmetry(h: number, carbody: CarbodyData, degrees: number): number {
  return flexibilityFactor(carbody.s0) * Math.tan(inRadians(degrees)) * upperPart(h - carbody.hc0);
}

/** What the lateral calculation needs at a point. */
export interface LateralInput {
  /** The height h_CR of the point. */
  readonly h: number;
  readonly carbody: CarbodyData;
  /** The side of the curve on which the point lies; null on a straight. */
  readonly side: Side | null;
  readonly oscillationExpression: OscillationExpression;
  /** T_osc or T_osc_alfa, depending on the expression, on the outside and on the inside. */
  readonly oscillation: OscillationValue;
  readonly Tvoie: number;
  readonly TD: number;
  /** In degrees. */
  readonly Tcharge: number;
  /** In degrees. */
  readonly Tsusp: number;
}

/** The lateral increments of the point, one per phenomenon. T_D goes as a single term (its two effects are not independent); the two dissymmetries, as two. */
export function lateralPhenomena(e: LateralInput): Term[] {
  return [
    { phenomenon: 'T_osc', value: lateralOscillation(e.h, e.carbody, e.oscillationExpression, sideOscillation(e.oscillation, 'lateral', e.side)), isTrackDisplacement: false },
    { phenomenon: 'T_voie', value: e.Tvoie, isTrackDisplacement: true },
    { phenomenon: 'T_D', value: cantDeviationLateral(e.h, e.carbody, e.TD), isTrackDisplacement: true },
    { phenomenon: 'T_charge', value: lateralDissymmetry(e.h, e.carbody, e.Tcharge), isTrackDisplacement: false },
    { phenomenon: 'T_susp', value: lateralDissymmetry(e.h, e.carbody, e.Tsusp), isTrackDisplacement: false },
  ];
}
