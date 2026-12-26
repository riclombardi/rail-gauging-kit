import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { khValue, s0Value, projectionValue, verticalProjectionValue } from '../src/core/gauges/kinematics';
import { readGaugeCollection } from '../src/core/gauges/file';
import { resolveGauge, type ResolvedGauge } from '../src/core/gauges/resolved';
import { rulesAtElevation, rulesAtElevations } from '../src/core/gauges/rulesAtElevation';

const TEXT = readFileSync(new URL('../defaultdata/default.gauge.json', import.meta.url), 'utf8');
const l = readGaugeCollection(TEXT);
if (!l.ok) throw new Error(JSON.stringify(l.errors));
const collection = l.collection;
const gauge = (type: 'upper_parts' | 'lower_parts', name: string): ResolvedGauge => resolveGauge(collection, collection.gauges.findIndex((g) => g.type === type && g.name === name))!;

const ELEVATIONS = [0.4, 1.17, 3.25, 3.5, 3.88, 4.08, 4.35];
const RADII = [150, 249.999, 250, 400, 1000, 5000];

describe('rules of a gauge at a height', () => {
  it('k_h and s0 are a number at that height: in GA, k_h is 0 below 3,25 m, grows up to 3,88 m and is 1 above, and s0 = 0,4 − 0,1·k_h', () => {
    const ga = gauge('upper_parts', 'GA');
    expect(rulesAtElevation(ga, 3).kh).toBe(0);
    expect(rulesAtElevation(ga, 3.565).kh).toBeCloseTo((3.565 - 3.25) / 0.63, 12);
    expect(rulesAtElevation(ga, 4).kh).toBe(1);
    expect(rulesAtElevation(ga, 3).s0).toBeCloseTo(0.4, 12);
    expect(rulesAtElevation(ga, 4).s0).toBeCloseTo(0.3, 12);
  });

  it('a gauge without a k_h table has kh null and its s0 numeric', () => {
    const g1 = gauge('upper_parts', 'G1');
    const r = rulesAtElevation(g1, 2);
    expect(r.kh).toBeNull();
    expect(r.s0).toBe(0.4);
    expect(r.elevation).toBe(2);
  });

  it('the lateral and vertical projections give the same as calculating them with the gauge, at each height and radius', () => {
    for (const [type, name] of [['upper_parts', 'GA'], ['upper_parts', 'G1'], ['upper_parts', 'GB'], ['lower_parts', 'GI3'], ['lower_parts', 'GEI3']] as const) {
      const g = gauge(type, name);
      for (const h of ELEVATIONS.map((x) => (type === 'lower_parts' ? x / 10 : x))) {
        const r = rulesAtElevation(g, h);
        expect(r.kh).toBe(g.kh ? khValue(g.kh, h) : null);
        expect(r.s0).toBe(s0Value(g.data, g.kh, h));
        for (const radius of RADII) {
          for (const curve of ['inside', 'outside'] as const) expect(r.lateral(curve, radius), `${name} ${curve} R=${radius} h=${h}`).toBe(projectionValue(g.projections, g.kh, curve, radius, h));
          for (const which of ['lower', 'upper'] as const) {
            const expected = g.vertical_projections ? verticalProjectionValue(g.vertical_projections, which, radius, h) : Number.NaN;
            expect(r.vertical(which, radius)).toBe(expected);
          }
        }
      }
    }
  });

  it('known values: in G1, the lateral projection is 3,75/R for R ≥ 250 and 50/R − 0,185 below; in GA, with k_h = 1, 3,75/R + 16,25/R', () => {
    expect(rulesAtElevation(gauge('upper_parts', 'G1'), 3).lateral('inside', 1000)).toBeCloseTo(0.00375, 12);
    expect(rulesAtElevation(gauge('upper_parts', 'G1'), 3).lateral('outside', 200)).toBeCloseTo(0.075, 12);
    expect(rulesAtElevation(gauge('upper_parts', 'GA'), 4).lateral('inside', 1000)).toBeCloseTo(0.02, 12);
    expect(rulesAtElevation(gauge('upper_parts', 'GA'), 3).lateral('inside', 1000)).toBeCloseTo(0.00375, 12);
  });

  it('the lower vertical projection does not exceed the height, and the upper one does not limit it', () => {
    const r = rulesAtElevation(gauge('upper_parts', 'G1'), 0.4);
    expect(r.vertical('lower', 10)).toBe(0.4);
    expect(r.vertical('upper', 10)).toBeCloseTo(5, 12);
    expect(r.vertical('lower', 1e6)).toBeCloseTo(0.00005, 12);
  });

  it('the lower parts only have the lower vertical projection: the upper one is NaN', () => {
    const r = rulesAtElevation(gauge('lower_parts', 'GI1'), 0.2);
    expect(Number.isNaN(r.vertical('upper', 1000))).toBe(true);
    expect(Number.isNaN(r.vertical('lower', 1000))).toBe(false);
  });

  it('with infinite radius there is no projection by the curve', () => {
    const r = rulesAtElevation(gauge('upper_parts', 'G1'), 3);
    expect(r.lateral('inside', Number.POSITIVE_INFINITY)).toBe(0);
    expect(r.vertical('lower', Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('heights with a very small k_h', () => {
  it('in GB, at 3,25 m + 1e-9 (k_h in scientific notation) the projections are evaluated, without NaN', () => {
    const r = rulesAtElevation(gauge('upper_parts', 'GB'), 3.25 + 1e-9);
    expect(r.kh).toBeGreaterThan(0);
    expect(r.kh).toBeLessThan(1e-6);
    for (const R of [150, 400, 5000]) {
      expect(Number.isNaN(r.lateral('inside', R))).toBe(false);
      expect(Number.isNaN(r.lateral('outside', R))).toBe(false);
    }
  });
});

describe('rules in a vector of heights', () => {
  it('one entry per height and in its order, independent of each other, also with repeated heights or none', () => {
    const ga = gauge('upper_parts', 'GA');
    const rules = rulesAtElevations(ga, ELEVATIONS);
    expect(rules.map((r) => r.elevation)).toEqual(ELEVATIONS);
    expect(rules[0]!.kh).toBe(0);
    expect(rules[4]!.kh).toBe(1);
    expect(rulesAtElevations(ga, [])).toEqual([]);
    expect(rulesAtElevations(ga, [3.5, 3.5]).map((r) => r.kh)).toEqual([rules[3]!.kh, rules[3]!.kh]);
  });

  it('with the heights of the gauge vertices, and the axis point at the height of its last point, one row per point comes out', () => {
    const g1 = gauge('upper_parts', 'G1');
    const elevations = [...g1.points.map((p) => p.h), g1.points.at(-1)!.h];
    expect(rulesAtElevations(g1, elevations)).toHaveLength(g1.points.length + 1);
  });
});
