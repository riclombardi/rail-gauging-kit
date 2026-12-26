// Combination of the quasi-static effect with the random phenomena in the installation limit gauge (EN 15273-3, 5.3.2.1.3; SPEC.md, section 6): the
// lateral allowance Σ₂ of each side of the curve, formulas (22) to (25). It is what remains to be added to the quasi-static effect, which the formulas
// subtract at the end. This module only has the formulas, over numbers in metres, and knows nothing about gauges, sections or methods. Pure functions.
import { geometricCantLateral } from '../randomPhenomena/horizontals';
import { upperPart, type CarbodyData } from '../randomPhenomena/model';

/** The editions of EN 15273-3 with a combination: they only differ in the second term of formula (23). */
export type CombinationEdition = 'en_15273_3_2025' | 'en_15273_3_2014';

/** What the formulas (22) and (23) share at a point: Σ′₂,i and Σ′₂,a (formula 21), Σ″₂ (25) and K (24). */
export interface CombinationTerms {
  readonly primeInside: number;
  readonly primeOutside: number;
  readonly second: number;
  readonly K: number;
}

/** K, formula (24): (s₀ / L) · (h − h_c0)>0. Not to be confused with the safety coefficient k. */
export function tiltFactor(h: number, carbody: CarbodyData): number {
  return (carbody.s0 / carbody.L) * upperPart(h - carbody.hc0);
}

/** Σ″₂, formula (25): k · √(T_voie² + (T_D / L · h)²), with k the safety coefficient. */
export function secondSigma(h: number, carbody: CarbodyData, k: number, Tvoie: number, TD: number): number {
  return k * Math.hypot(Tvoie, geometricCantLateral(h, carbody, TD));
}

/** Σ₂,i, formula (22): Max[Σ′₂,i + K · (D − D₀); Σ″₂; Σ′₂,a − K · I₀] − qs_i. D − D₀ keeps its sign. */
export function insideSigma(c: CombinationTerms, excess: { readonly D: number; readonly D0: number }, I0: number): number {
  const overReference = excess.D - excess.D0;
  return Math.max(c.primeInside + c.K * overReference, c.second, c.primeOutside - c.K * I0) - c.K * upperPart(overReference);
}

/** The second term of formula (23): Σ′₂,i in the 2025 edition and Σ″₂ in that of 2014. */
const OUTSIDE_SECOND_TERM: Readonly<Record<CombinationEdition, (c: CombinationTerms) => number>> = {
  en_15273_3_2025: (c) => c.primeInside,
  en_15273_3_2014: (c) => c.second,
};

/** Σ₂,a, formula (23): Max[Σ′₂,a + K · (I − I₀); second term of the edition] − qs_a. `overReference` is I − I₀, with its sign. */
export function outsideSigma(c: CombinationTerms, overReference: number, edition: CombinationEdition): number {
  return Math.max(c.primeOutside + c.K * overReference, OUTSIDE_SECOND_TERM[edition](c)) - c.K * upperPart(overReference);
}
