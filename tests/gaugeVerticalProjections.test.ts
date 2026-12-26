import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveVerticals, verticalProjectionValue } from '../src/core/gauges/kinematics';
import { addGauge, GaugeEditError, makeGauge, removeGauge, renameGauge } from '../src/core/gauges/edit';
import { writeVerticalProjection, gaugesWithReferableVerticals, useVerticalsOf, useOwnVerticals } from '../src/core/gauges/verticalsEdit';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import type { GaugeCollection, VerticalProjectionTable } from '../src/core/gauges/model';
import { isVerticalReference, verticalProjectionsOf, hasVerticalProjections, VERTICAL_VARIABLES, initialVerticals } from '../src/core/gauges/verticalProjections';
import { RULES_PROBLEMS, collectionProblems } from '../src/core/gauges/validation';

const TEXT = readFileSync(new URL('../defaultdata/default.gauge.json', import.meta.url), 'utf8');

function collection(): GaugeCollection {
  const l = readGaugeCollection(TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}

const index = (c: GaugeCollection, type: string, name: string) => c.gauges.findIndex((g) => g.type === type && g.name === name);
const ownOf = (c: GaugeCollection, type: string, name: string): VerticalProjectionTable => {
  const v = c.gauges[index(c, type, name)]!.rules.vertical_projections;
  if (!v || isVerticalReference(v)) throw new Error('they are not own');
  return v;
};
const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof GaugeEditError) return e.code;
    throw e;
  }
  return 'no_error';
};
const problemsOf = (c: GaugeCollection, i: number) => collectionProblems(c).filter((p) => p.where.gauge === i && (p.code.startsWith('verticals_') || p.code.startsWith('vertical_projection')));

describe('which vertical projections each type has', () => {
  it('the upper parts, both; the lower ones, only the lower one (they have no upward faces); the pantograph, none', () => {
    expect([...verticalProjectionsOf('upper_parts')]).toEqual(['lower', 'upper']);
    expect([...verticalProjectionsOf('lower_parts')]).toEqual(['lower']);
    expect(hasVerticalProjections('pantograph')).toBe(false);
    expect([...VERTICAL_VARIABLES]).toEqual(['Rv', 'hCR']);
  });

  it('a new gauge starts with the formulas of its type at 0 and the pantograph with none', () => {
    expect(initialVerticals('upper_parts')).toEqual({ vertical_projections: { lower: 0, upper: 0 } });
    expect(initialVerticals('lower_parts')).toEqual({ vertical_projections: { lower: 0 } });
    expect(initialVerticals('pantograph')).toEqual({});
    expect('vertical_projections' in makeGauge('X', 'pantograph').rules).toBe(false);
  });
});

describe('example collection', () => {
  it('G1 has the formulas of table 38 and GI1 that of table 27, and the others of their type refer to them', () => {
    const c = collection();
    expect(ownOf(c, 'upper_parts', 'G1')).toEqual({ lower: 'min(hCR;50/Rv)', upper: '50/Rv' });
    expect(ownOf(c, 'lower_parts', 'GI1')).toEqual({ lower: 'min(hCR;50/Rv)' });
    for (const g of c.gauges) {
      if (g.name === 'G1' || g.name === 'GI1') continue;
      expect(g.rules.vertical_projections, `${g.type} ${g.name}`).toEqual({ same_vertical_projections_as: g.type === 'upper_parts' ? 'G1' : 'GI1' });
    }
  });

  it('they resolve and have no problems', () => {
    const c = collection();
    c.gauges.forEach((g, i) => {
      expect(resolveVerticals(c, i).ok, g.name).toBe(true);
      expect(problemsOf(c, i), g.name).toEqual([]);
    });
  });
});

describe('calculation of the vertical projections', () => {
  const c = collection();
  const g1 = ownOf(c, 'upper_parts', 'G1');

  it('the lower one is the minimum of h_CR and 50/Rv, and the upper one 50/Rv', () => {
    expect(verticalProjectionValue(g1, 'upper', 1000, 3)).toBeCloseTo(0.05, 12);
    expect(verticalProjectionValue(g1, 'lower', 1000, 3)).toBeCloseTo(0.05, 12);
    expect(verticalProjectionValue(g1, 'upper', 10, 3)).toBeCloseTo(5, 12);
    expect(verticalProjectionValue(g1, 'lower', 10, 3)).toBe(3); // the minimum prevents the point from going below zero
    expect(verticalProjectionValue(g1, 'lower', 10, 0.4)).toBe(0.4);
  });

  it('with infinite radius the projection is 0, and with radius 0 the lower one is the height', () => {
    expect(verticalProjectionValue(g1, 'lower', Number.POSITIVE_INFINITY, 3)).toBe(0);
    expect(verticalProjectionValue(g1, 'lower', 0, 3)).toBe(3);
  });

  it('a projection the gauge does not have, or a formula that cannot be read, give NaN', () => {
    expect(verticalProjectionValue(ownOf(c, 'lower_parts', 'GI1'), 'upper', 1000, 0.2)).toBeNaN();
    expect(verticalProjectionValue({ lower: '50/(' }, 'lower', 1000, 3)).toBeNaN();
  });
});

describe('edits of the vertical projections', () => {
  it('writing a formula stores it in canonical form and with the exact names of the variables', () => {
    const c = collection();
    const i = index(c, 'upper_parts', 'G1');
    const newCollection = writeVerticalProjection(c, i, 'lower', 'MIN(HCR; 60,5/rv)');
    expect(ownOf(newCollection, 'upper_parts', 'G1').lower).toBe('min(hCR;60.5/Rv)');
    expect(ownOf(writeVerticalProjection(c, i, 'upper', 0.01), 'upper_parts', 'G1').upper).toBe(0.01);
    expect(ownOf(c, 'upper_parts', 'G1').lower).toBe('min(hCR;50/Rv)'); // the previous collection does not change
  });

  it('rejects a formula that cannot be read, another variable (R, kh) or a value that is not finite', () => {
    const c = collection();
    const i = index(c, 'upper_parts', 'G1');
    expect(codeOf(() => writeVerticalProjection(c, i, 'lower', '50/('))).toBe('invalid_formula');
    expect(codeOf(() => writeVerticalProjection(c, i, 'lower', '50/R'))).toBe('invalid_formula');
    expect(codeOf(() => writeVerticalProjection(c, i, 'lower', 'kh'))).toBe('invalid_formula');
    expect(codeOf(() => writeVerticalProjection(c, i, 'lower', Number.NaN))).toBe('invalid_value');
  });

  it('the lower parts do not have the upper projection, and the pantograph has none', () => {
    const c = collection();
    const gi1 = index(c, 'lower_parts', 'GI1');
    expect(codeOf(() => writeVerticalProjection(c, gi1, 'upper', '50/Rv'))).toBe('vertical_projection_not_applicable');
    expect(codeOf(() => writeVerticalProjection(c, gi1, 'lower', '40/Rv'))).toBe('no_error');
    const p = addGauge({ ...c, gauges: [] }, 'P', 'pantograph');
    expect(codeOf(() => writeVerticalProjection(p, 0, 'lower', '50/Rv'))).toBe('vertical_projection_not_applicable');
  });

  it('with a reference the formulas are not edited; using own ones copies those of the gauge it pointed to', () => {
    const c = collection();
    const g2 = index(c, 'upper_parts', 'G2');
    expect(codeOf(() => writeVerticalProjection(c, g2, 'lower', 1))).toBe('verticals_not_own');
    const own = useOwnVerticals(c, g2);
    expect(ownOf(own, 'upper_parts', 'G2')).toEqual(ownOf(c, 'upper_parts', 'G1'));
    expect(ownOf(own, 'upper_parts', 'G2')).not.toBe(ownOf(c, 'upper_parts', 'G1'));
    expect(useOwnVerticals(own, g2)).toBe(own);
  });

  it('only gauges of the same type with own formulas are referred to, and none if another one refers to this one', () => {
    const c = collection();
    expect(gaugesWithReferableVerticals(c, index(c, 'upper_parts', 'G2'))).toEqual(['G1']);
    expect(gaugesWithReferableVerticals(c, index(c, 'lower_parts', 'GI2'))).toEqual(['GI1']);
    expect(gaugesWithReferableVerticals(c, index(c, 'upper_parts', 'G1'))).toEqual([]);
    const g2 = index(c, 'upper_parts', 'G2');
    expect(codeOf(() => useVerticalsOf(c, g2, 'GI1'))).toBe('reference_invalid'); // of another type
    expect(codeOf(() => useVerticalsOf(c, g2, 'GC'))).toBe('reference_invalid'); // GC is a reference
    const own = useOwnVerticals(c, g2);
    expect(ownOf(useVerticalsOf(own, g2, 'G1'), 'upper_parts', 'G1')).toEqual(ownOf(c, 'upper_parts', 'G1')); // and it is a reference again
    expect(useVerticalsOf(own, g2, 'G1').gauges[g2]!.rules.vertical_projections).toEqual({ same_vertical_projections_as: 'G1' });
  });

  it('renaming the referred gauge updates the reference only in those of its type, and removing it leaves it flagged', () => {
    const c = collection();
    const renamed = renameGauge(c, index(c, 'upper_parts', 'G1'), 'G1 fresh');
    expect(renamed.gauges[index(renamed, 'upper_parts', 'G2')]!.rules.vertical_projections).toEqual({ same_vertical_projections_as: 'G1 fresh' });
    expect(renamed.gauges[index(renamed, 'lower_parts', 'GI2')]!.rules.vertical_projections).toEqual({ same_vertical_projections_as: 'GI1' });
    const sin = removeGauge(c, index(c, 'lower_parts', 'GI1'));
    const gi2 = index(sin, 'lower_parts', 'GI2');
    expect(problemsOf(sin, gi2).map((p) => [p.code, p.detail])).toEqual([['verticals_reference_missing', 'GI1']]);
  });
});

describe('validation of the vertical projections', () => {
  it('a new gauge flags its unwritten formulas, one per projection its type has, and the pantograph none', () => {
    const base = { ...collection(), gauges: [] };
    const totalHeight = addGauge(base, 'X', 'upper_parts');
    expect(problemsOf(totalHeight, 0).map((p) => [p.code, p.where.vertical])).toEqual([['vertical_projection_unwritten', 'lower'], ['vertical_projection_unwritten', 'upper']]);
    const low = addGauge(base, 'X', 'lower_parts');
    expect(problemsOf(low, 0).map((p) => [p.code, p.where.vertical])).toEqual([['vertical_projection_unwritten', 'lower']]);
    expect(problemsOf(addGauge(base, 'X', 'pantograph'), 0)).toEqual([]);
  });

  it('flags formulas that are missing, superfluous or cannot be read, on their cell', () => {
    const c = collection();
    const i = index(c, 'upper_parts', 'G1');
    const having = (v: unknown) => ({ ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, rules: { ...g.rules, vertical_projections: v as VerticalProjectionTable } } : g)) });
    expect(problemsOf(having({ lower: '50/(', upper: Number.NaN }), i).map((p) => [p.code, p.where.vertical])).toEqual([['vertical_projection_invalid', 'lower'], ['vertical_projection_invalid', 'upper']]);
    expect(problemsOf(having({ lower: '50/R', upper: '50/Rv' }), i).map((p) => p.code)).toEqual(['vertical_projection_invalid']); // R is not a variable here
    expect(problemsOf(having({ lower: 'min(hCR;50/Rv)' }), i).map((p) => [p.code, p.where.vertical])).toEqual([['vertical_projection_invalid', 'upper']]);
    const gi1 = index(c, 'lower_parts', 'GI1');
    const withUpper = { ...c, gauges: c.gauges.map((g, k) => (k === gi1 ? { ...g, rules: { ...g.rules, vertical_projections: { lower: '50/Rv', upper: '50/Rv' } } } : g)) };
    expect(problemsOf(withUpper, gi1).map((p) => [p.code, p.where.vertical])).toEqual([['vertical_projection_not_applicable', 'upper']]);
  });

  it('a gauge without the key, if its type needs it, or with it, if it does not need it, is flagged', () => {
    const c = collection();
    const sin = { ...c, gauges: c.gauges.map((g) => (g.name === 'G1' ? { ...g, rules: { data: g.rules.data, projections: g.rules.projections } } : g)) };
    expect(problemsOf(sin, index(sin, 'upper_parts', 'G1')).map((p) => p.code)).toEqual(['verticals_missing']);
    const p = addGauge({ ...c, gauges: [] }, 'P', 'pantograph');
    const having = { ...p, gauges: p.gauges.map((g) => ({ ...g, rules: { ...g.rules, vertical_projections: { lower: '50/Rv' } } })) };
    expect(problemsOf(having, 0).map((x) => x.code)).toEqual(['verticals_not_applicable']);
  });

  it('a reference to one that is not own either is flagged', () => {
    const c = collection();
    const chain = { ...c, gauges: c.gauges.map((g) => (g.type === 'upper_parts' && g.name === 'G1' ? { ...g, rules: { ...g.rules, vertical_projections: { same_vertical_projections_as: 'GA' } } } : g)) };
    expect(problemsOf(chain, index(chain, 'upper_parts', 'G2')).map((p) => [p.code, p.detail])).toEqual([['verticals_reference_not_own', 'G1']]);
  });

  it('the problems of a cell are flagged on it, and the others go to the list', () => {
    for (const code of ['vertical_projection_invalid', 'vertical_projection_unwritten'] as const) expect(RULES_PROBLEMS.has(code), code).toBe(true);
    for (const code of ['verticals_missing', 'verticals_not_applicable', 'verticals_reference_missing', 'verticals_reference_not_own', 'vertical_projection_not_applicable'] as const) expect(RULES_PROBLEMS.has(code), code).toBe(false);
  });
});

describe('file with vertical projections', () => {
  it('it is saved again the same', () => {
    expect(serializeGaugeCollection(collection())).toBe(TEXT);
    const c = writeVerticalProjection(collection(), index(collection(), 'upper_parts', 'G1'), 'lower', 0.5);
    expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('a file without the key is opened, with the problem flagged, and extra keys are rejected', () => {
    const json = JSON.parse(TEXT);
    delete json.gauges[0].rules.vertical_projections;
    const reading = readGaugeCollection(JSON.stringify(json));
    expect(reading.ok).toBe(true);
    if (reading.ok) expect(problemsOf(reading.collection, 0).map((p) => p.code)).toEqual(['verticals_missing']);
    const odd = JSON.parse(TEXT);
    odd.gauges[0].rules.vertical_projections.center = 1;
    expect(readGaugeCollection(JSON.stringify(odd)).ok).toBe(false);
  });
});
