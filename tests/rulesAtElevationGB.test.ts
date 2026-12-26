import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileFormula } from '../src/core/formula';
import { projectionValue, verticalProjectionValue } from '../src/core/gauges/kinematics';
import { readGaugeCollection } from '../src/core/gauges/file';
import { fullPoints } from '../src/core/gauges/rules';
import { rulesAtElevations } from '../src/core/gauges/rulesAtElevation';
import { resolveGauge } from '../src/core/gauges/resolved';

// The associated rules of GB resolved at the heights of the points of its reference contour (one point, one row) and at 3,50 and 3,70 m. GB takes its
// basic data and lateral projections from GA, its vertical projections from G1, and has its own k_h table.
const TEXT = readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8');
const reading = readGaugeCollection(TEXT);
if (!reading.ok) throw new Error(JSON.stringify(reading.errors));
const collection = reading.collection;
const gb = resolveGauge(collection, collection.gauges.findIndex((g) => g.type === 'upper_parts' && g.name === 'GB'))!;

/** The points of the contour: the six stored ones and the axis point, which is deduced (last one in the table). */
const POINTS = fullPoints(gb.points, gb.type);
const ELEVATIONS = [...POINTS.map((p) => p.h), 3.5, 3.7];
const rules = rulesAtElevations(gb, ELEVATIONS);

/** Each row: the point (or the added heights) with k_h, s0 and the projection formulas at that height, which only carry the radius. */
const rows = rules.map((r, k) => ({
  point: k < POINTS.length ? k + 1 : null,
  b: POINTS[k]?.b ?? null,
  h: r.elevation,
  kh: r.kh,
  s0: r.s0,
  lateralOfSmallerRadius: r.projections.rows[0],
  lateralOfLargerRadius: r.projections.rows[1],
  vertical: r.vertical_projections,
}));

describe('rules of GB at the heights of its reference contour and at 3,50 and 3,70 m', () => {
  it('the points of the contour are the six stored ones plus the axis point, at the PT height; the added heights go after', () => {
    expect(POINTS).toEqual([
      { b: 1.62, h: 0.4 }, { b: 1.62, h: 1.17 }, { b: 1.645, h: 1.17 }, { b: 1.645, h: 3.25 }, { b: 1.36, h: 4.11 }, { b: 0.545, h: 4.35 }, { b: 0, h: 4.35 },
    ]);
    expect(ELEVATIONS).toEqual([0.4, 1.17, 1.17, 3.25, 4.11, 4.35, 4.35, 3.5, 3.7]);
    expect(rows).toHaveLength(9);
  });

  it('the basic data are those of GA and do not depend on the height: only s0 carries k_h', () => {
    expect(gb.data).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: '0.4-0.1*kh', eta0r: 1, Dmax: 0.2, Imax: 0.2, Ic: 0.18, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
  });

  it('k_h and s0 at each height: k_h is 0 up to 3,25 m, (h − 3,25)/0,86 up to 4,11 m and 1 from there, and s0 = 0,4 − 0,1·k_h', () => {
    expect(rows.map((f) => [f.h, f.kh])).toEqual([
      [0.4, 0], [1.17, 0], [1.17, 0], [3.25, 0], [4.11, 1], [4.35, 1], [4.35, 1], [3.5, 0.29069767441860467], [3.7, 0.5232558139534886],
    ]);
    expect(rows[7]!.kh).toBeCloseTo(0.25 / 0.86, 12);
    expect(rows[8]!.kh).toBeCloseTo(0.45 / 0.86, 12);
    for (const f of rows) expect(f.s0).toBeCloseTo(0.4 - 0.1 * f.kh!, 12);
  });

  it('the lateral projection formulas at each height, with k_h already substituted', () => {
    const withoutKh = { lateralOfSmallerRadius: { inside: '50/R-0.185+0', outside: '60/R-0.225+0*(0.105-10/R)' }, lateralOfLargerRadius: { inside: '3.75/R+0/R', outside: '3.75/R+0/R' } };
    const withKh1 = { lateralOfSmallerRadius: { inside: '50/R-0.185+0.065', outside: '60/R-0.225+1*(0.105-10/R)' }, lateralOfLargerRadius: { inside: '3.75/R+16.25/R', outside: '3.75/R+16.25/R' } };
    expect(rows.map(({ h, lateralOfSmallerRadius, lateralOfLargerRadius }) => ({ h, lateralOfSmallerRadius, lateralOfLargerRadius }))).toEqual([
      { h: 0.4, ...withoutKh }, { h: 1.17, ...withoutKh }, { h: 1.17, ...withoutKh }, { h: 3.25, ...withoutKh },
      { h: 4.11, ...withKh1 }, { h: 4.35, ...withKh1 }, { h: 4.35, ...withKh1 },
      { h: 3.5, lateralOfSmallerRadius: { inside: '50/R-0.185+0.018895348837209305', outside: '60/R-0.225+0.29069767441860467*(0.105-10/R)' }, lateralOfLargerRadius: { inside: '3.75/R+4.723837209302326/R', outside: '3.75/R+4.723837209302326/R' } },
      { h: 3.7, lateralOfSmallerRadius: { inside: '50/R-0.185+0.03401162790697676', outside: '60/R-0.225+0.5232558139534886*(0.105-10/R)' }, lateralOfLargerRadius: { inside: '3.75/R+8.50290697674419/R', outside: '3.75/R+8.50290697674419/R' } },
    ]);
    expect(rules.every((r) => r.projections.limits.length === 1 && r.projections.limits[0] === 250)).toBe(true); // the bracket is of R, not of the height
  });

  it('the vertical projection formulas at each height, with h_CR already substituted: the lower one carries the minimum with the height and the upper one does not change', () => {
    expect(rows.map((f) => [f.h, f.vertical])).toEqual(ELEVATIONS.map((h) => [h, { lower: `min(${h};50/Rv)`, upper: '50/Rv' }]));
  });

  it('neither k_h nor h_CR appears in any formula: in the lateral projections only R remains, and in the vertical ones only Rv', () => {
    const variables = (text: unknown) => {
      if (typeof text === 'number') return [];
      const c = compileFormula(text as string, ['R', 'Rv', 'kh', 'hCR']);
      if (!c.ok) throw new Error(`cannot be read: ${String(text)}`);
      return [...c.variables];
    };
    for (const f of rows) {
      for (const row of [f.lateralOfSmallerRadius!, f.lateralOfLargerRadius!]) for (const text of [row.inside, row.outside]) expect(variables(text).filter((v) => v !== 'R'), `${f.h} ${String(text)}`).toEqual([]);
      for (const text of [f.vertical!.lower, f.vertical!.upper]) expect(variables(text).filter((v) => v !== 'Rv'), `${f.h} ${String(text)}`).toEqual([]);
    }
  });

  it('evaluating the resolved formulas gives exactly the same as calculating the gauge with k_h and h_CR, at each height and radius', () => {
    for (const r of rules) {
      for (const radius of [150, 200, 249.999, 250, 400, 1000, 1e6]) {
        for (const curve of ['inside', 'outside'] as const) expect(r.lateral(curve, radius), `${r.elevation} ${curve} R=${radius}`).toBe(projectionValue(gb.projections, gb.kh, curve, radius, r.elevation));
      }
      for (const radius of [500, 2000, 1e5]) {
        for (const which of ['lower', 'upper'] as const) expect(r.vertical(which, radius), `${r.elevation} ${which} Rv=${radius}`).toBe(verticalProjectionValue(gb.vertical_projections!, which, radius, r.elevation));
      }
    }
  });
});
