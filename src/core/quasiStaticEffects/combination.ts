// Combination of the quasi-static effect with the random phenomena in the installation limit gauge (EN 15273-3, 5.3.2.1.3; SPEC.md, section 6): the
// lateral allowance Σ₂ of each side of the curve, formulas (22) to (25). It is what remains to be added to the quasi-static effect, which the formulas
// subtract at the end. This module only has the formulas, over numbers in metres, and knows nothing about gauges, sections or methods. Pure functions.
import { geometricCantLateral } from '../randomPhenomena/horizontals';
import { upperPart, type CarbodyData, type Side } from '../randomPhenomena/model';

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

/** The terms inside the Max of formulas (22) and (23). `outside_excess` only exists with negative cant (see `outsideCombination`). */
export type MaxTermKind = 'inside_excess' | 'second' | 'outside_reference' | 'outside_deficiency' | 'outside_excess' | 'inside';

/** The side of the curve whose Σ′₂ each term uses; null for Σ″₂. */
const PRIME_OF_TERM: Readonly<Record<MaxTermKind, Side | null>> = {
  inside_excess: 'inside',
  second: null,
  outside_reference: 'outside',
  outside_deficiency: 'outside',
  outside_excess: 'outside',
  inside: 'inside',
};

export interface MaxTerm {
  readonly kind: MaxTermKind;
  readonly value: number;
}

/** The result on one side of the curve: the terms of the Max, the quasi-static effect that is subtracted from it and Σ₂ = Max[terms] − qs. */
export interface SideCombination {
  readonly terms: readonly MaxTerm[];
  readonly quasiStatic: number;
  readonly sigma: number;
}

/** The sides of the curve whose Σ′₂ takes part in a result: both, except on the outside in the 2014 edition, which only uses Σ′₂,a. */
export function primeSides(result: SideCombination): Side[] {
  return (['inside', 'outside'] as const).filter((side) => result.terms.some((t) => PRIME_OF_TERM[t.kind] === side));
}

const sideCombination = (terms: readonly MaxTerm[], quasiStatic: number): SideCombination => ({ terms, quasiStatic, sigma: Math.max(...terms.map((t) => t.value)) - quasiStatic });

/** The same result without Σ″₂ in the Max, which the pantograph gauge does not take into account (5.8.2.1.6). */
export function withoutSecondSigma(c: SideCombination): SideCombination {
  return sideCombination(c.terms.filter((t) => t.kind !== 'second'), c.quasiStatic);
}

/** Σ₂,i, formula (22): Max[Σ′₂,i + K · (D − D₀); Σ″₂; Σ′₂,a − K · I₀] − qs_i. D − D₀ keeps its sign. `excess` is D − D₀. */
export function insideCombination(c: CombinationTerms, excess: number, I0: number): SideCombination {
  return sideCombination([
    { kind: 'inside_excess', value: c.primeInside + c.K * excess },
    { kind: 'second', value: c.second },
    { kind: 'outside_reference', value: c.primeOutside - c.K * I0 },
  ], c.K * upperPart(excess));
}

/** The second term of formula (23): Σ′₂,i in the 2025 edition and Σ″₂ in that of 2014. */
const OUTSIDE_SECOND_TERM: Readonly<Record<CombinationEdition, (c: CombinationTerms) => MaxTerm>> = {
  en_15273_3_2025: (c) => ({ kind: 'inside', value: c.primeInside }),
  en_15273_3_2014: (c) => ({ kind: 'second', value: c.second }),
};

/**
 * Σ₂,a, formula (23): Max[Σ′₂,a + K · (I − I₀); second term of the edition] − qs_a. `deficiency` is I − I₀, with its sign. With negative cant the excess
 * also acts on the outside: `excess` is then D − D₀, which adds the term Σ′₂,a + K · (D − D₀), and null otherwise.
 */
export function outsideCombination(c: CombinationTerms, deficiency: number, excess: number | null, edition: CombinationEdition): SideCombination {
  return sideCombination([
    { kind: 'outside_deficiency', value: c.primeOutside + c.K * deficiency },
    ...(excess === null ? [] : [{ kind: 'outside_excess', value: c.primeOutside + c.K * excess } as const]),
    OUTSIDE_SECOND_TERM[edition](c),
  ], c.K * upperPart(Math.max(deficiency, excess ?? deficiency)));
}
