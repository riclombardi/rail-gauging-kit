import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { NEW_PROJECT_OPTIONS, STANDARD } from './defaultFiles';
import { insideCombination, outsideCombination, primeSides, secondSigma, tiltFactor } from '../src/core/quasiStaticEffects/combination';
import { readGaugeCollection } from '../src/core/gauges/file';
import { rulesAtPoints } from '../src/core/gauges/rulesAtPoints';
import { resolveGauge } from '../src/core/gauges/resolved';
import { changeCombination, changeMethod, changeTrackDisplacement, newProject, writeNumber, writeRadius } from '../src/core/infrastructure/edit';
import { appliedCombination, projectRandomCalculation } from '../src/core/infrastructure/effectsCombination';
import { sectionInput } from '../src/core/infrastructure/input';
import { installationContour } from '../src/core/infrastructure/installation';
import type { Combination, InfrastructureProject } from '../src/core/infrastructure/model';
import { quasiStaticCalculation } from '../src/core/infrastructure/quasiStaticEffects';
import { randomCalculation, randomConfiguration } from '../src/core/infrastructure/randomPhenomena';

describe('formulas (22) to (25), with cases solved by hand', () => {
  const carbody = { L: 1.5, s0: 0.3, hc0: 0.5 };

  it('K (24): 0,3 / 1,5 · (3 − 0,5) = 0,5, and 0 under the roll centre', () => {
    expect(tiltFactor(3, carbody)).toBeCloseTo(0.5, 12);
    expect(tiltFactor(0.4, carbody)).toBe(0);
  });

  it('Σ″₂ (25): 1,2 · √(0,03² + (0,02 / 1,5 · 3)²) = 1,2 · 0,05 = 0,06', () => {
    expect(secondSigma(3, carbody, 1.2, 0.03, 0.02)).toBeCloseTo(0.06, 12);
  });

  const terms = { primeInside: 0.08, primeOutside: 0.1, second: 0.06, K: 0.5 };

  it('Σ₂,i (22): each of the three terms can govern, and qs_i is subtracted', () => {
    // D = 0,15: 0,08 + 0,05 = 0,13, minus qs_i = 0,05
    expect(insideCombination(terms, 0.15 - 0.05, 0.05).sigma).toBeCloseTo(0.08, 12);
    // D = 0: max(0,08 − 0,025; 0,06; 0,1 − 0,025)
    expect(insideCombination(terms, 0 - 0.05, 0.05).sigma).toBeCloseTo(0.075, 12);
    // with I₀ = 0,1: max(0,055; 0,06; 0,05)
    expect(insideCombination(terms, 0 - 0.05, 0.1).sigma).toBeCloseTo(0.06, 12);
  });

  it('Σ₂,a (23): the second term is Σ′₂,i in 2025 and Σ″₂ in 2014', () => {
    // I = I₀ + 0,1: 0,1 + 0,05 − 0,05 in both
    expect(outsideCombination(terms, 0.1, null, 'en_15273_3_2025').sigma).toBeCloseTo(0.1, 12);
    expect(outsideCombination(terms, 0.1, null, 'en_15273_3_2014').sigma).toBeCloseTo(0.1, 12);
    // I = I₀ − 0,1: 0,1 − 0,05 = 0,05 does not govern
    expect(outsideCombination(terms, -0.1, null, 'en_15273_3_2025').sigma).toBeCloseTo(0.08, 12);
    expect(outsideCombination(terms, -0.1, null, 'en_15273_3_2014').sigma).toBeCloseTo(0.06, 12);
  });
});

describe('sides that take part in the calculation', () => {
  const terms = { primeInside: 0.08, primeOutside: 0.1, second: 0.06, K: 0.5 };

  it('both Σ′₂, except on the outside in the 2014 edition, which only uses Σ′₂,a', () => {
    expect(primeSides(insideCombination(terms, 0, 0.05))).toEqual(['inside', 'outside']);
    expect(primeSides(outsideCombination(terms, 0, null, 'en_15273_3_2025'))).toEqual(['inside', 'outside']);
    expect(primeSides(outsideCombination(terms, 0, 0.1, 'en_15273_3_2014'))).toEqual(['outside']);
  });
});

describe('combination in a project', () => {
  const g = readGaugeCollection(readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8'));
  if (!g.ok) throw new Error('invalid example library');
  const gauges = g.collection.gauges.flatMap((_, i) => resolveGauge(g.collection, i) ?? []);
  const G1 = gauges.find((x) => x.type === 'upper_parts' && x.name === 'G1')!;
  const points = rulesAtPoints(G1);
  const P4 = points[3]!; // b = 1,645, h = 3,25
  const K = (0.4 / 1.5) * 2.75;
  const D0 = 0.05, I0 = 0.05;

  /** A limit project with a curve to the right of 300 m (the inside is on the right) at 120 km/h. */
  const project = (combination: Combination, cant: number, deficiency: number, radius: number | null = 300): InfrastructureProject => {
    let p = changeCombination(newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS), combination);
    p = writeNumber(writeRadius(p, 0, 'horizontal_radius', radius), 0, 'speed', 120);
    return writeNumber(writeNumber(p, 0, 'cant', cant), 0, 'cant_deficiency', deficiency);
  };
  const having = (p: InfrastructureProject) => {
    const c = randomConfiguration(p, p.track_parameters, p.sections[0]!);
    if (!c.ok) throw new Error(c.parameter);
    return { settings: c.settings, input: sectionInput(p.sections[0]!) };
  };
  const calculation = (p: InfrastructureProject) => {
    const { settings, input } = having(p);
    return projectRandomCalculation(p, settings, input);
  };
  const prime = (side: 'inside' | 'outside') => randomCalculation(having(project('no_combination', 0, 0)).settings)(P4, G1, side).lateral;
  // T_voie = 25 mm and T_D = 15 mm of the group `standard` for 120 km/h
  const second = 1.2 * Math.hypot(0.025, (0.015 / 1.5) * 3.25);

  it('it only applies in the limit method; the others keep what was chosen and calculate without it', () => {
    const p = project('en_15273_3_2025', 0, 0);
    expect(appliedCombination(p)).toBe('en_15273_3_2025');
    for (const method of ['nominal', 'verification'] as const) {
      const other = changeMethod(p, method);
      expect(other.effects_combination).toBe('en_15273_3_2025');
      expect(appliedCombination(other)).toBe('no_combination');
      expect(calculation(other)(P4, G1, 'inside')).toEqual(randomCalculation(having(other).settings)(P4, G1, 'inside'));
    }
  });

  it('it gives the terms of the point, with Σ₂ only for its side', () => {
    const inside = calculation(project('en_15273_3_2025', 0, 0))(P4, G1, 'inside');
    const c = inside.detail!.combination!;
    expect(c.primeInside).toBeCloseTo(prime('inside'), 12);
    expect(c.primeOutside).toBeCloseTo(prime('outside'), 12);
    expect(c.second).toBeCloseTo(second, 12);
    expect(c.K).toBeCloseTo(K, 12);
    expect(c.side).toBe('inside');
    expect(c.result.sigma).toBe(inside.lateral);
    expect(inside.lateral).toBeCloseTo(Math.max(prime('inside') - K * D0, second, prime('outside') - K * I0), 12);
  });

  it('without deficiency, the outside is limited by Σ′₂,i in 2025 and by Σ″₂ in 2014', () => {
    const first = prime('outside') - K * I0;
    expect(calculation(project('en_15273_3_2025', 0, 0))(P4, G1, 'outside').lateral).toBeCloseTo(Math.max(first, prime('inside')), 12);
    expect(calculation(project('en_15273_3_2014', 0, 0))(P4, G1, 'outside').lateral).toBeCloseTo(Math.max(first, second), 12);
    expect(prime('inside')).toBeGreaterThan(Math.max(first, second));
  });

  it('it gives the terms of the Max of its side and the random phenomena of both sides', () => {
    const inside = calculation(project('en_15273_3_2025', 100, 80))(P4, G1, 'inside').detail!.combination!;
    expect(inside.result.terms.map((x) => x.kind)).toEqual(['inside_excess', 'second', 'outside_reference']);
    expect(inside.result.quasiStatic).toBeCloseTo(K * 0.05, 12);
    for (const side of ['inside', 'outside'] as const) {
      expect(1.2 * Math.hypot(...inside.phenomena[side].map((x) => x.value))).toBeCloseTo(prime(side), 12);
    }
    const kinds = (combination: Combination, cant: number) => calculation(project(combination, cant, 80))(P4, G1, 'outside').detail!.combination!.result.terms.map((x) => x.kind);
    expect(kinds('en_15273_3_2025', 100)).toEqual(['outside_deficiency', 'inside']);
    expect(kinds('en_15273_3_2014', 100)).toEqual(['outside_deficiency', 'second']);
    expect(kinds('en_15273_3_2025', -100)).toEqual(['outside_deficiency', 'outside_excess', 'inside']);
  });

  it('on a straight, the larger of Σ₂,i and Σ₂,a', () => {
    const r = calculation(project('en_15273_3_2014', 0, 0, null))(P4, G1, null);
    const c = calculation(project('en_15273_3_2014', 0, 0));
    expect(r.lateral).toBe(Math.max(c(P4, G1, 'inside').lateral, c(P4, G1, 'outside').lateral));
    expect(r.detail!.combination!.result.sigma).toBe(r.lateral);
  });

  it('with negative cant, the excess acts on the outside and not on the inside', () => {
    const c = calculation(project('en_15273_3_2014', -100, 0));
    expect(c(P4, G1, 'outside').lateral).toBeCloseTo(prime('outside'), 12); // governed by Σ′₂,a + K · (D − D₀), minus qs
    expect(c(P4, G1, 'inside').lateral).toBeCloseTo(calculation(project('en_15273_3_2014', 0, 0))(P4, G1, 'inside').lateral, 12);
  });

  it('the overridden T_voie also enters Σ″₂', () => {
    const p = changeTrackDisplacement(project('en_15273_3_2025', 0, 0), 0);
    expect(calculation(p)(P4, G1, 'inside').detail!.combination!.second).toBeCloseTo(1.2 * 0.0325, 12);
  });

  it('the vertical increments do not change, and the axis points have no lateral combination', () => {
    const having = calculation(project('en_15273_3_2025', 100, 80));
    const without = calculation(project('no_combination', 100, 80));
    for (const point of points) {
      expect(having(point, G1, 'inside').up).toBe(without(point, G1, 'inside').up);
      expect(having(point, G1, 'inside').down).toBe(without(point, G1, 'inside').down);
    }
    expect(having(points[7]!, G1, 'inside').detail!.combination).toBeUndefined();
  });

  it('in the contour, qs and Σ₂ add up to the Max of the formula', () => {
    const p = project('en_15273_3_2025', 100, 80);
    const { input } = having(p);
    const vertex = installationContour(G1, input, 0, calculation(p), quasiStaticCalculation(input)).find((v) => v.reference.x === 1.645 && v.reference.h === 3.25)!;
    const { quasiStatic, random } = vertex.breakdown.lateral;
    expect(quasiStatic + random).toBeCloseTo(Math.max(prime('inside') + K * (0.1 - D0), second, prime('outside') - K * I0), 12);
    expect(vertex.breakdown.randomPhenomena!.combination!.result.sigma).toBe(random);
  });
});
