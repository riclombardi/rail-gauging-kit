// Combination of quasi-static and random effects in the installation gauge (SPEC.md, section 6): the wrapper of the formulas of
// `quasiStaticEffects/combination`. It only exists in the limit method and only changes the lateral random increment, which becomes Σ₂,i or Σ₂,a
// (formulas 22 and 23); the quasi-static effect is added apart, as always, and the vertical increments do not change. Pure functions.
import { insideCombination, outsideCombination, secondSigma, tiltFactor, type CombinationEdition, type CombinationTerms, type SideCombination } from '../quasiStaticEffects/combination';
import type { Side } from '../randomPhenomena/model';
import type { CalculationInput } from './input';
import type { Combination, InfrastructureProject } from './model';
import { lateralTrackValues, randomCalculation, type CountedTerm, type RandomCalculation, type RandomConfiguration } from './randomPhenomena';

/** The calculated terms of the combination at a point, in metres. Of Σ₂,i and Σ₂,a, the one that does not apply on its side of the curve is null; on a straight both apply. */
export interface CombinationDetail extends CombinationTerms {
  readonly inside: SideCombination | null;
  readonly outside: SideCombination | null;
  /** The random phenomena Σ′₂,i and Σ′₂,a come from, in the same order. */
  readonly phenomena: { readonly inside: readonly CountedTerm[]; readonly outside: readonly CountedTerm[] };
}

/** Whether the method admits combining the quasi-static and random effects: only the limit one. */
export const admitsCombination = (p: Pick<InfrastructureProject, 'method'>): boolean => p.method === 'limit';

/** The combination the project calculates with: the chosen one in the limit method and none in the others, which keep what was chosen without using it. */
export function appliedCombination(p: Pick<InfrastructureProject, 'method' | 'effects_combination'>): Combination {
  return admitsCombination(p) ? p.effects_combination : 'no_combination';
}

/** The random phenomena of a project in a section, combined with the quasi-static effects if the project says so. */
export function projectRandomCalculation(p: InfrastructureProject, c: RandomConfiguration, input: CalculationInput): RandomCalculation {
  const combination = appliedCombination(p);
  return combination === 'no_combination' ? randomCalculation(c) : combinedCalculation(c, input, combination);
}

/**
 * The random calculation of the limit method with its lateral increment replaced by Σ₂. On a straight, the larger of Σ₂,i and Σ₂,a. The formulas are
 * written for positive cant: with negative cant the body never tilts towards the inside (D counts as 0 there) and the excess acts on the outside,
 * together with the deficiency, so that the larger of I − I₀ and D − D₀ counts, like in the quasi-static effect.
 */
export function combinedCalculation(c: RandomConfiguration, input: CalculationInput, edition: CombinationEdition): RandomCalculation {
  const random = randomCalculation({ ...c, method: 'limit' });
  const D = Math.abs(input.cant) / 1000;
  const I = input.cantDeficiency / 1000;
  const excessOutside = input.inside !== null && input.cant < 0;

  return (point, gauge, side) => {
    const own = random(point, gauge, side);
    const k = own.detail?.K.lateral;
    if (point.b === 0 || !own.detail || k === null || k === undefined) return own;
    const { L, hc0, D0, I0 } = gauge.data;
    const carbody = { L, s0: point.s0, hc0 };
    const { Tvoie, TD } = lateralTrackValues(c, side);
    const ofSide = (s: Side) => random(point, gauge, s); // its lateral increment is formula (21), with the values of that side of the curve
    const [fromInside, fromOutside] = [ofSide('inside'), ofSide('outside')];
    const terms: CombinationTerms = {
      primeInside: fromInside.lateral,
      primeOutside: fromOutside.lateral,
      second: secondSigma(point.elevation, carbody, k, Tvoie, TD),
      K: tiltFactor(point.elevation, carbody),
    };
    const inside = side === 'outside' ? null : insideCombination(terms, (excessOutside ? 0 : D) - D0, I0);
    const outside = side === 'inside' ? null : outsideCombination(terms, I - I0, excessOutside ? D - D0 : null, edition);
    return {
      ...own,
      lateral: Math.max(...[inside, outside].flatMap((x) => x?.sigma ?? [])),
      detail: { ...own.detail, combination: { ...terms, inside, outside, phenomena: { inside: fromInside.detail!.lateral, outside: fromOutside.detail!.lateral } } },
    };
  };
}
