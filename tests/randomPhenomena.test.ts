import { describe, expect, it } from 'vitest';
import { flexibilityFactor, REFERENCE_S0, type Term } from '../src/core/randomPhenomena/model';
import {
  cantDeviationLateral,
  lateralDissymmetry,
  lateralPhenomena,
  sideOscillation,
  lateralOscillation,
  geometricCantLateral,
  suspensionCantLateral,
} from '../src/core/randomPhenomena/horizontals';
import {
  cantDeviationVertical,
  verticalDissymmetry,
  verticalPhenomena,
  verticalOscillation,
  geometricCantVertical,
  suspensionCantVertical,
} from '../src/core/randomPhenomena/verticals';

// Cases solved by hand with L = 1,5 m, s0 = 0,4 and h_c0 = 0,5 m
const carbody = { L: 1.5, s0: 0.4, hc0: 0.5 };
const degree = Math.PI / 180;

describe('lateral random phenomena', () => {
  it('oscillations, formula (1) with T_osc = 0,05 m at h = 3,5 m: (0,4 / 1,5) · 0,05 · 3 = 0,04 m', () => {
    expect(lateralOscillation(3.5, carbody, 'cant', 0.05)).toBeCloseTo(0.04, 12);
  });

  it('oscillations with T_osc as body rotation angle, like the dissymmetries: tan(1°) · (h − h_c0)', () => {
    expect(lateralOscillation(3.5, carbody, 'angle', 1)).toBeCloseTo(Math.tan(degree) * 3, 12);
  });

  it('below the roll centre, the terms with (h − h_c0)>0 are 0', () => {
    expect(lateralOscillation(0.3, carbody, 'cant', 0.05)).toBe(0);
    expect(suspensionCantLateral(0.5, carbody, 0.02)).toBe(0);
    expect(lateralDissymmetry(0.2, carbody.hc0, 0.5)).toBe(0);
  });

  it('cant deviation with T_D = 0,02 m at h = 3 m: Δb₂ = 0,02/1,5 · 3 = 0,04 and Δb₃ = 0,4/1,5 · 0,02 · 2,5 = 0,01333; together, a single term', () => {
    expect(geometricCantLateral(3, carbody, 0.02)).toBeCloseTo(0.04, 12);
    expect(suspensionCantLateral(3, carbody, 0.02)).toBeCloseTo(0.4 / 1.5 * 0.02 * 2.5, 12);
    expect(cantDeviationLateral(3, carbody, 0.02)).toBeCloseTo(0.04 + 0.4 / 1.5 * 0.02 * 2.5, 12);
  });

  it('dissymmetries, formulas (5) and (6): tan(T) · (h − h_c0), with T in degrees', () => {
    expect(lateralDissymmetry(3.5, carbody.hc0, 0.5)).toBeCloseTo(Math.tan(0.5 * degree) * 3, 12);
  });

  it('T_osc: laterally the outside uses T_osc,a and the inside T_osc,i; vertically, the other way round; on a straight, always T_osc,a', () => {
    const v = { a: 5, i: 3 };
    expect(sideOscillation(v, 'lateral', 'outside')).toBe(5);
    expect(sideOscillation(v, 'lateral', 'inside')).toBe(3);
    expect(sideOscillation(v, 'vertical', 'inside')).toBe(5);
    expect(sideOscillation(v, 'vertical', 'outside')).toBe(3);
    expect(sideOscillation(v, 'lateral', null)).toBe(5);
    expect(sideOscillation(v, 'vertical', null)).toBe(5);
  });

  it('a point carries five terms: T_osc, T_voie, T_D (the two effects together), T_charge and T_susp, with the track displacements flagged', () => {
    const t = lateralPhenomena({ h: 3.5, carbody, side: 'outside', oscillationExpression: 'cant', oscillation: { a: 0.05, i: 0.03 }, Tvoie: 0.01, TD: 0.02, Tcharge: 0.5, Tsusp: 0.3 });
    expect(t.map((x) => [x.phenomenon, x.isTrackDisplacement])).toEqual([['T_osc', false], ['T_voie', true], ['T_D', true], ['T_charge', false], ['T_susp', false]]);
    expect(t[0]!.value).toBeCloseTo(0.04, 12);
    expect(t[1]!.value).toBe(0.01);
  });
});

describe('vertical random phenomena', () => {
  const bPT = 0.525; // the PT of G1
  const TD = 0.02;

  it('oscillations, formula (8) with T_osc = 0,05 m: 0,525 · (0,4 / 1,5) · 0,05 = 0,007 m, or b_PT · tan(T_osc_alfa) as an angle', () => {
    expect(verticalOscillation(bPT, carbody, 'cant', 0.05)).toBeCloseTo(0.007, 12);
    expect(verticalOscillation(bPT, carbody, 'angle', 1)).toBeCloseTo(bPT * Math.tan(degree), 12);
  });

  it('geometric effect with positive cant: the outside, (9): (0,525 + 0,75) · 0,02 / 1,5 = 0,017; the inside, (10), is negative and is limited to 0', () => {
    expect(geometricCantVertical(bPT, 1.5, TD, 'outside', false)).toBeCloseTo(0.017, 12);
    expect(geometricCantVertical(bPT, 1.5, TD, 'inside', false)).toBe(0);
  });

  it('the inside with b_PT > L/2 is not limited: (1 − 0,75) · 0,02 / 1,5 = 0,003333', () => {
    expect(geometricCantVertical(1, 1.5, TD, 'inside', false)).toBeCloseTo(0.25 * TD / 1.5, 12);
  });

  it('with negative cant they swap: the inside, (11), is 0,017 and the outside, (12), is limited to 0', () => {
    expect(geometricCantVertical(bPT, 1.5, TD, 'inside', true)).toBeCloseTo(0.017, 12);
    expect(geometricCantVertical(bPT, 1.5, TD, 'outside', true)).toBe(0);
  });

  it('on a straight the maximum of the two formulas is taken, on both sides and with any cant', () => {
    expect(geometricCantVertical(bPT, 1.5, TD, null, false)).toBeCloseTo(0.017, 12);
    expect(geometricCantVertical(bPT, 1.5, TD, null, true)).toBeCloseTo(0.017, 12);
  });

  it('suspension effect, formula (13): 0,4 · 0,525 · 0,02 / 1,5 = 0,0028', () => {
    expect(suspensionCantVertical(bPT, carbody, TD)).toBeCloseTo(0.0028, 12);
  });

  it('T_D as a single term: the limitation to 0 applies only to the geometric part, and the suspension is always added', () => {
    expect(cantDeviationVertical(bPT, carbody, TD, 'inside', false)).toBeCloseTo(0.0028, 12);
    expect(cantDeviationVertical(bPT, carbody, TD, 'outside', false)).toBeCloseTo(0.017 + 0.0028, 12);
  });

  const base = { carbody, side: 'outside' as const, b: bPT, negativeCant: false, oscillationExpression: 'cant' as const, oscillation: { a: 0.05, i: 0.03 }, TD, Tcharge: 0.5, Tsusp: 0.3, TNo: 0.01, TNu: 0.02 };

  it('dissymmetries at the PT, formulas (14) and (15): b_PT · tan(T); with T_charge = 0,5° and b_PT = 0,525, 0,525 · tan(0,5°) = 0,004581', () => {
    expect(verticalDissymmetry(bPT, 0.5)).toBeCloseTo(bPT * Math.tan(0.5 * degree), 12);
    expect(verticalDissymmetry(bPT, 0.3)).toBeCloseTo(bPT * Math.tan(0.3 * degree), 12);
  });

  it('a point exposed upwards carries T_N,o; the PT adds the oscillations, T_D and the two dissymmetries; one exposed downwards carries T_N,u', () => {
    const notPT = verticalPhenomena({ ...base, exposedUp: true, exposedDown: false, isPT: false });
    expect(notPT.up.map((t) => t.phenomenon)).toEqual(['T_No']);
    expect(notPT.down).toEqual([]);
    const pt = verticalPhenomena({ ...base, exposedUp: true, exposedDown: false, isPT: true });
    expect(pt.up.map((t) => t.phenomenon)).toEqual(['T_No', 'T_osc', 'T_D', 'T_charge', 'T_susp']);
    expect(pt.up.slice(3).map((t) => [t.value, t.isTrackDisplacement])).toEqual([[bPT * Math.tan(0.5 * degree), false], [bPT * Math.tan(0.3 * degree), false]]);
    const down = verticalPhenomena({ ...base, exposedUp: false, exposedDown: true, isPT: false });
    expect(down.up).toEqual([]);
    expect(down.down).toEqual([{ phenomenon: 'T_Nu', value: 0.02, isTrackDisplacement: true }]);
  });

  it('vertically, the oscillations use the value of the other side: on the outside of the curve, T_osc,i', () => {
    const pt = verticalPhenomena({ ...base, exposedUp: true, exposedDown: false, isPT: true });
    expect(pt.up[1]!.value).toBeCloseTo(bPT * (0.4 / 1.5) * 0.03, 12);
  });

  it('a point that is not exposed receives no vertical increment, even if it is the PT', () => {
    const r = verticalPhenomena({ ...base, exposedUp: false, exposedDown: false, isPT: true });
    expect(r).toEqual({ up: [], down: [] });
  });
});

describe('the oscillations depend on the flexibility s₀ in both expressions, and the dissymmetries do not', () => {
  const soft = { L: 1.5, s0: 0.3, hc0: 0.5 }; // a less flexible gauge: factor 0,3 / 0,4 = 0,75

  it('the factor is s₀ / 0,4, and it is 1 with s₀ = 0,4', () => {
    expect(REFERENCE_S0).toBe(0.4);
    expect(flexibilityFactor(0.4)).toBe(1);
    expect(flexibilityFactor(0.3)).toBeCloseTo(0.75, 12);
  });

  it('dissymmetries (T_charge, T_susp): the same with any s₀, laterally and at the PT, formulas (5), (6), (14) and (15)', () => {
    const dissymmetries = (terms: readonly Term[]) => terms.filter((t) => t.phenomenon === 'T_charge' || t.phenomenon === 'T_susp').map((t) => t.value);
    const common = { side: 'outside' as const, oscillationExpression: 'cant' as const, oscillation: { a: 0.05, i: 0.03 }, TD: 0.02, Tcharge: 0.77, Tsusp: 0.23 };
    for (const x of [carbody, soft]) {
      expect(dissymmetries(lateralPhenomena({ ...common, carbody: x, h: 3.5, Tvoie: 0.025 }))).toEqual([0.77, 0.23].map((a) => Math.tan(a * degree) * 3));
      const { up } = verticalPhenomena({ ...common, carbody: x, b: 0.525, negativeCant: false, TNo: 0.01, TNu: 0.02, exposedUp: true, exposedDown: false, isPT: true });
      expect(dissymmetries(up)).toEqual([0.77, 0.23].map((a) => 0.525 * Math.tan(a * degree)));
    }
  });

  it('oscillations as an angle, lateral and vertical: with s₀ = 0,3, 75 % of the effect of s₀ = 0,4', () => {
    expect(lateralOscillation(3.5, soft, 'angle', 1)).toBeCloseTo(0.75 * Math.tan(degree) * 3, 12);
    expect(verticalOscillation(0.525, soft, 'angle', 1)).toBeCloseTo(0.75 * 0.525 * Math.tan(degree), 12);
  });

  it('oscillations as cant deficiency: they already carry s₀ in their formula, and are not scaled again', () => {
    expect(lateralOscillation(3.5, soft, 'cant', 0.05)).toBeCloseTo((0.3 / 1.5) * 0.05 * 3, 12);
    expect(verticalOscillation(0.525, soft, 'cant', 0.05)).toBeCloseTo(0.525 * (0.3 / 1.5) * 0.05, 12);
  });
});
