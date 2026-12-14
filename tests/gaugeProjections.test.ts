import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveProjections, trackGaugeWideningProjection, projectionValue } from '../src/core/gauges/kinematics';
import { addGauge, GaugeEditError, makeGauge, removeGauge, renameGauge } from '../src/core/gauges/edit';
import { writeDatum } from '../src/core/gauges/rulesEdit';
import { addProjectionRow, writeProjectionLimit, writeProjection, gaugesWithReferableProjections, removeProjectionRow, useProjectionsOf, useOwnProjections } from '../src/core/gauges/projectionsEdit';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import { CURVES, type GaugeCollection, type ProjectionTable } from '../src/core/gauges/model';
import { isProjectionReference, hasHeightBrackets, initialProjections, usesKhInProjections, PROJECTION_VARIABLES } from '../src/core/gauges/projections';
import { RULES_PROBLEMS, collectionProblems } from '../src/core/gauges/validation';

const TEXT = readFileSync(new URL('./data/test-gauges.gauge.json', import.meta.url), 'utf8');

function collection(): GaugeCollection {
  const l = readGaugeCollection(TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}

const indexOf = (c: GaugeCollection, name: string) => c.gauges.findIndex((g) => g.name === name);
const rulesOf = (c: GaugeCollection, name: string) => c.gauges[indexOf(c, name)]!.rules;
/** The own projections table of a gauge (fails if it is a reference). */
const projectionsOf = (c: GaugeCollection, name: string): ProjectionTable => {
  const s = rulesOf(c, name).projections;
  if (isProjectionReference(s) || hasHeightBrackets(s)) throw new Error('it is a reference or has height brackets');
  return s;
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
/** The problems of the projections of a gauge. */
const problemsOf = (c: GaugeCollection, name: string) =>
  collectionProblems(c).filter((p) => p.where.gauge === indexOf(c, name) && (p.code.startsWith('projections_') || (p.code.startsWith('projection_') && !p.code.startsWith('vertical_projection'))));

describe('projections table: the example collection', () => {
  it('the variables of the formulas are R and kh, and the curves, the inside and the outside', () => {
    expect([...PROJECTION_VARIABLES]).toEqual(['R', 'kh']);
    expect([...CURVES]).toEqual(['inside', 'outside']);
  });

  it('G1 has table 38 of the standard, without kh', () => {
    const projections = projectionsOf(collection(), 'G1');
    expect(projections).toEqual({ limits: [250], rows: [{ inside: '50/R-0.185', outside: '60/R-0.225' }, { inside: '3.75/R', outside: '3.75/R' }] });
    expect(usesKhInProjections(projections)).toBe(false);
  });

  it('GA has table 42 of the standard, with kh', () => {
    const projections = projectionsOf(collection(), 'GA');
    expect(projections.limits).toEqual([250]);
    expect(projections.rows[1]).toEqual({ inside: '3.75/R+16.25*kh/R', outside: '3.75/R+16.25*kh/R' });
    expect(usesKhInProjections(projections)).toBe(true);
  });

  it('G1 and GA have no projection problems; the gauges without data have it at its initial value, flagged', () => {
    const c = collection();
    expect(problemsOf(c, 'G1')).toEqual([]);
    expect(problemsOf(c, 'GA')).toEqual([]);
    expect(projectionsOf(c, 'GB')).toEqual(initialProjections());
    expect(problemsOf(c, 'GB').map((p) => p.code)).toEqual(['projections_limit_out_of_range']);
  });
});

describe('calculation of the projections', () => {
  const c = collection();
  const g1 = { projections: projectionsOf(c, 'G1') };
  const ga = { projections: projectionsOf(c, 'GA'), kh: rulesOf(c, 'GA').kh };

  it('G1: 3,75/R for R ≥ 250 in both curves, and 50/R − 0,185 (inside) and 60/R − 0,225 (outside) below', () => {
    for (const curve of CURVES) expect(projectionValue(g1.projections, undefined, curve, 1000, 4)).toBeCloseTo(0.00375, 12);
    expect(projectionValue(g1.projections, undefined, 'inside', 200, 4)).toBeCloseTo(0.065, 12);
    expect(projectionValue(g1.projections, undefined, 'outside', 200, 4)).toBeCloseTo(0.075, 12);
    expect(projectionValue(g1.projections, undefined, 'inside', 150, 4)).toBeCloseTo(50 / 150 - 0.185, 12);
    expect(projectionValue(g1.projections, undefined, 'outside', 150, 4)).toBeCloseTo(0.175, 12);
  });

  it('the limit between brackets belongs to the upper one: at R = 250 it is 3,75/R, and just below, the other formula', () => {
    expect(projectionValue(g1.projections, undefined, 'inside', 250, 4)).toBeCloseTo(0.015, 12);
    expect(projectionValue(g1.projections, undefined, 'inside', 249.999, 4)).toBeCloseTo(50 / 249.999 - 0.185, 12);
  });

  it('GA: the formulas carry the k_h of the table at height h_CR', () => {
    // below 3,25 m, k_h = 0; above 3,88 m, k_h = 1
    expect(projectionValue(ga.projections, ga.kh, 'inside', 200, 3)).toBeCloseTo(0.065, 12);
    expect(projectionValue(ga.projections, ga.kh, 'inside', 200, 4)).toBeCloseTo(0.13, 12);
    expect(projectionValue(ga.projections, ga.kh, 'outside', 200, 4)).toBeCloseTo(0.075 + 0.055, 12);
    expect(projectionValue(ga.projections, ga.kh, 'outside', 1000, 4)).toBeCloseTo(0.02, 12);
    // in the transition segment, k_h = (h_CR − 3,25)/0,63
    const kh = (3.565 - 3.25) / 0.63;
    expect(projectionValue(ga.projections, ga.kh, 'inside', 1000, 3.565)).toBeCloseTo((3.75 + 16.25 * kh) / 1000, 12);
  });

  it('if the formula carries kh and there is no k_h table, there is no value; one that does not carry it does not need it', () => {
    expect(projectionValue(ga.projections, undefined, 'inside', 200, 4)).toBeNaN();
    expect(projectionValue(g1.projections, undefined, 'inside', 200, 4)).not.toBeNaN();
  });

  it('the projection due to track gauge widening is half the positive part of l − l_nom', () => {
    expect(trackGaugeWideningProjection(1.465, 1.435)).toBeCloseTo(0.015, 12);
    expect(trackGaugeWideningProjection(1.435, 1.435)).toBe(0);
    expect(trackGaugeWideningProjection(1.4, 1.435)).toBe(0);
    expect(trackGaugeWideningProjection(Number.NaN, 1.435)).toBeNaN();
  });
});

describe('edits of the projections', () => {
  it('writing a formula stores it in canonical form and with the exact names of the variables', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    const newCollection = writeProjection(c, i, 0, 'inside', '50,5/r-0,185');
    expect(projectionsOf(newCollection, 'G1').rows[0]).toEqual({ inside: '50.5/R-0.185', outside: '60/R-0.225' });
    expect(projectionsOf(writeProjection(c, i, 1, 'outside', 0.01), 'G1').rows[1]!.outside).toBe(0.01);
    expect(projectionsOf(c, 'G1').rows[0]!.inside).toBe('50/R-0.185'); // the previous collection does not change
  });

  it('a formula that cannot be read, a variable that is neither R nor kh or a value that is not finite are rejected', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    expect(codeOf(() => writeProjection(c, i, 0, 'inside', '50/('))).toBe('invalid_formula');
    expect(codeOf(() => writeProjection(c, i, 0, 'inside', '50/V'))).toBe('invalid_formula');
    expect(codeOf(() => writeProjection(c, i, 0, 'inside', 'hCR'))).toBe('invalid_formula');
    expect(codeOf(() => writeProjection(c, i, 0, 'inside', Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeProjection(c, i, 5, 'inside', 1))).toBe('bracket_missing');
  });

  it('writing kh in a projection creates the k_h table of the gauge, and removing it removes it if s0 does not use it either', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    const having = writeProjection(c, i, 1, 'inside', '3.75/R+kh');
    expect(rulesOf(having, 'G1').kh).toEqual({ limits: [0.4], values: [0, 0] });
    expect(rulesOf(writeProjection(having, i, 1, 'inside', '3.75/R'), 'G1').kh).toBeUndefined();
  });

  it('the k_h table of a gauge whose s0 carries kh stays even if the projections stop carrying it, and vice versa', () => {
    const c = collection();
    const iGA = indexOf(c, 'GA');
    const withoutKhInProjections = writeProjection(writeProjection(writeProjection(writeProjection(c, iGA, 0, 'inside', '1/R'), iGA, 0, 'outside', '1/R'), iGA, 1, 'inside', '1/R'), iGA, 1, 'outside', '1/R');
    expect(rulesOf(withoutKhInProjections, 'GA').kh).toEqual(rulesOf(c, 'GA').kh); // s0 keeps it
    const withoutKhInS0 = writeDatum(c, iGA, 's0', 0.4);
    expect(rulesOf(withoutKhInS0, 'GA').kh).toEqual(rulesOf(c, 'GA').kh); // the projections keep it
    expect(rulesOf(writeDatum(withoutKhInProjections, iGA, 's0', 0.4), 'GA').kh).toBeUndefined();
  });

  it('the pantograph has no k_h table, so its projections cannot carry kh; in the lower parts they can, and create the table', () => {
    const p = addGauge({ ...collection(), gauges: [] }, 'X', 'pantograph');
    expect(codeOf(() => writeProjection(p, 0, 0, 'inside', '1/R+kh'))).toBe('kh_not_applicable');
    expect(codeOf(() => writeProjection(p, 0, 0, 'inside', '1/R'))).toBe('no_error');
    const lower = addGauge({ ...collection(), gauges: [] }, 'X', 'lower_parts');
    expect(writeProjection(lower, 0, 0, 'inside', '1/R+kh').gauges[0]!.rules.kh).toEqual({ limits: [0], values: [0, 0] });
  });

  it('a limit must be greater than R_min, greater than the previous one and smaller than the next one', () => {
    const c = collection();
    const i = indexOf(c, 'G1'); // R_min = 150
    expect(projectionsOf(writeProjectionLimit(c, i, 0, 300), 'G1').limits).toEqual([300]);
    expect(codeOf(() => writeProjectionLimit(c, i, 0, 150))).toBe('projection_limit_out_of_range');
    expect(codeOf(() => writeProjectionLimit(c, i, 0, 100))).toBe('projection_limit_out_of_range');
    expect(codeOf(() => writeProjectionLimit(c, i, 0, Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeProjectionLimit(c, i, 3, 300))).toBe('bracket_missing');
    const three = addProjectionRow(c, i); // limits [250, 250]
    expect(codeOf(() => writeProjectionLimit(three, i, 1, 250))).toBe('projection_limit_out_of_order');
    expect(codeOf(() => writeProjectionLimit(three, i, 0, 260))).toBe('projection_limit_out_of_order');
    expect(projectionsOf(writeProjectionLimit(three, i, 1, 400), 'G1').limits).toEqual([250, 400]);
  });

  it('the limit of a gauge that refers to another is compared with the R_min of the data it points to', () => {
    const c = collection(); // GC points to G1: R_min = 150
    const i = indexOf(c, 'GC');
    expect(codeOf(() => writeProjectionLimit(c, i, 0, 100))).toBe('projection_limit_out_of_range');
    expect(projectionsOf(writeProjectionLimit(c, i, 0, 200), 'GC').limits).toEqual([200]);
  });

  it('adding a bracket copies the top one (and is flagged until its limit is changed); removing deletes the top one and leaves at least two', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    const plus = addProjectionRow(c, i);
    expect(projectionsOf(plus, 'G1')).toEqual({ limits: [250, 250], rows: [...projectionsOf(c, 'G1').rows, { inside: '3.75/R', outside: '3.75/R' }] });
    expect(problemsOf(plus, 'G1').map((p) => [p.code, p.where.radiusLimit])).toEqual([['projections_limit_not_increasing', 1]]);
    expect(projectionsOf(removeProjectionRow(plus, i), 'G1')).toEqual(projectionsOf(c, 'G1'));
    expect(codeOf(() => removeProjectionRow(c, i))).toBe('projection_minimum_rows');
  });
});

describe('validation of the projections', () => {
  it('a new gauge has the initial table and only its limit is flagged', () => {
    expect(makeGauge('X', 'upper_parts').rules.projections).toEqual(initialProjections());
    const c = addGauge({ ...collection(), gauges: [] }, 'X', 'upper_parts');
    expect(problemsOf(c, 'X').map((p) => [p.code, p.where.radiusLimit])).toEqual([['projections_limit_out_of_range', 0]]);
  });

  it('flags a formula that cannot be read or a value that is not a number, on its cell', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    const poor = { ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, rules: { ...g.rules, projections: { limits: [250], rows: [{ inside: '50/(', outside: Number.NaN }, { inside: '3.75/V', outside: 1 }] } } } : g)) };
    expect(problemsOf(poor, 'G1').map((p) => [p.code, p.where.projection])).toEqual([
      ['projection_invalid', { row: 0, curve: 'inside' }],
      ['projection_invalid', { row: 0, curve: 'outside' }],
      ['projection_invalid', { row: 1, curve: 'inside' }],
    ]);
  });

  it('a formula with kh without a k_h table is flagged on its cell (a file can bring it, the edit does not allow it)', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    const sin = { ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, rules: { ...g.rules, projections: { ...(g.rules.projections as ProjectionTable), rows: [{ inside: '1/R+kh', outside: 1 }, (g.rules.projections as ProjectionTable).rows[1]!] } } } : g)) };
    expect(problemsOf(sin, 'G1').map((p) => [p.code, p.where.projection])).toEqual([['projection_without_kh', { row: 0, curve: 'inside' }]]);
  });

  it('the number of rows must be the number of limits plus one, and there must be at least one limit', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    const having = (projections: { limits: number[]; rows: { inside: number; outside: number }[] }) => ({ ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, rules: { ...g.rules, projections } } : g)) });
    expect(problemsOf(having({ limits: [], rows: [{ inside: 1, outside: 1 }] }), 'G1').map((p) => p.code)).toEqual(['projections_without_limits']);
    expect(problemsOf(having({ limits: [250], rows: [{ inside: 1, outside: 1 }] }), 'G1').map((p) => [p.code, p.detail])).toEqual([['projections_number_of_rows', '1/2']]);
  });

  it('a limit that stops being greater than R_min, because R_min changes afterwards, is flagged', () => {
    const c = collection();
    const raised = writeDatum(c, indexOf(c, 'G1'), 'Rmin', 300);
    expect(problemsOf(raised, 'G1').map((p) => [p.code, p.where.radiusLimit])).toEqual([['projections_limit_out_of_range', 0]]);
    expect(problemsOf(raised, 'GA')).toEqual([]); // GA has its data
  });

  it('the problems of a projections cell are flagged on it and do not go to the list', () => {
    for (const code of ['projections_limit_invalid', 'projections_limit_not_increasing', 'projections_limit_out_of_range', 'projection_invalid', 'projection_without_kh'] as const) {
      expect(RULES_PROBLEMS.has(code), code).toBe(true);
    }
    expect(RULES_PROBLEMS.has('projections_without_limits')).toBe(false);
    expect(RULES_PROBLEMS.has('projections_number_of_rows')).toBe(false);
  });
});

describe('file with projections', () => {
  it('serializing and reading again gives the same collection, with the projections', () => {
    const c = collection();
    expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('the file requires the projections and rejects the keys it does not know', () => {
    const sin = JSON.parse(TEXT);
    delete sin.gauges[0].rules.projections;
    expect(readGaugeCollection(JSON.stringify(sin))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.gauges[0].rules.projections', expected: 'object' }] });
    const odd = JSON.parse(TEXT);
    odd.gauges[0].rules.projections.rows[0].center = 1;
    const reading = readGaugeCollection(JSON.stringify(odd));
    expect(reading.ok).toBe(false);
  });
});

describe('projections: own or reference to those of another gauge', () => {
  it('a gauge can refer to the table of another with own projections, and it resolves to it', () => {
    const c = collection();
    const gb = indexOf(c, 'GB');
    const ref = useProjectionsOf(c, gb, 'G1');
    expect(rulesOf(ref, 'GB').projections).toEqual({ same_projections_as: 'G1' });
    expect(resolveProjections(ref, gb)).toEqual({ ok: true, table: projectionsOf(c, 'G1') });
    expect(problemsOf(ref, 'GB')).toEqual([]); // and the flagged initial table is no longer there
  });

  it('the basic data and the projections each have their own reference: GC can take the data from G1 and the projections from GA', () => {
    const c = collection();
    const ref = useProjectionsOf(c, indexOf(c, 'GC'), 'GA');
    expect(rulesOf(ref, 'GC').data).toEqual({ same_data_as: 'G1' });
    expect(rulesOf(ref, 'GC').projections).toEqual({ same_projections_as: 'GA' });
  });

  it('a reference can only be made to a gauge with own projections, and to none if another one refers to this one', () => {
    const c = collection();
    const gb = indexOf(c, 'GB');
    const ref = useProjectionsOf(c, gb, 'G1');
    expect(gaugesWithReferableProjections(ref, indexOf(ref, 'GC'))).not.toContain('GB'); // GB is a reference
    expect(gaugesWithReferableProjections(ref, indexOf(ref, 'G1'))).toEqual([]); // GB refers to G1
    expect(codeOf(() => useProjectionsOf(ref, indexOf(ref, 'GC'), 'GB'))).toBe('reference_invalid');
    expect(codeOf(() => useProjectionsOf(c, gb, 'GB'))).toBe('reference_invalid');
  });

  it('with a reference the projections are not edited; using own ones copies the table it pointed to', () => {
    const c = collection();
    const gb = indexOf(c, 'GB');
    const ref = useProjectionsOf(c, gb, 'GA');
    expect(codeOf(() => writeProjection(ref, gb, 0, 'inside', 1))).toBe('projections_not_own');
    expect(codeOf(() => writeProjectionLimit(ref, gb, 0, 300))).toBe('projections_not_own');
    expect(codeOf(() => addProjectionRow(ref, gb))).toBe('projections_not_own');
    const own = useOwnProjections(ref, gb);
    expect(rulesOf(own, 'GB').projections).toEqual(projectionsOf(c, 'GA'));
    expect(useOwnProjections(own, gb)).toBe(own);
  });

  it('the k_h table follows the projections that are referred to, and when going back to the own table', () => {
    const c = collection();
    const gb = indexOf(c, 'GB');
    const withKh = useProjectionsOf(c, gb, 'GA');
    expect(rulesOf(withKh, 'GB').kh).toEqual({ limits: [0.4], values: [0, 0] });
    expect(rulesOf(useProjectionsOf(withKh, gb, 'G1'), 'GB').kh).toBeUndefined();
    expect(rulesOf(useOwnProjections(withKh, gb), 'GB').kh).toBeDefined(); // the copy carries kh
    // if the gauge they refer to starts carrying kh, the references also have a table
    const g1 = writeProjection(useProjectionsOf(c, gb, 'G1'), indexOf(c, 'G1'), 1, 'inside', '3.75/R+kh');
    expect(rulesOf(g1, 'GB').kh).toBeDefined();
  });

  it('renaming the gauge that is referred to updates the reference, and removing it leaves it flagged', () => {
    const c = collection();
    const gb = indexOf(c, 'GB');
    const ref = useProjectionsOf(c, gb, 'G1');
    const renamed = renameGauge(ref, indexOf(ref, 'G1'), 'G1b');
    expect(rulesOf(renamed, 'GB').projections).toEqual({ same_projections_as: 'G1b' });
    const sin = removeGauge(ref, indexOf(ref, 'G1'));
    expect(problemsOf(sin, 'GB').map((p) => [p.code, p.detail])).toEqual([['projections_reference_missing', 'G1']]);
    expect(resolveProjections(sin, indexOf(sin, 'GB'))).toEqual({ ok: false, error: 'missing', gauge: 'G1' });
  });

  it('the validation flags a reference to another reference, and the formulas with kh of the referred table if there is no k_h table', () => {
    const c = collection();
    const gb = indexOf(c, 'GB');
    const chain = { ...useProjectionsOf(c, gb, 'G1'), gauges: useProjectionsOf(c, gb, 'G1').gauges.map((g) => (g.name === 'G1' ? { ...g, rules: { ...g.rules, projections: { same_projections_as: 'GA' } } } : g)) };
    expect(problemsOf(chain, 'GB').map((p) => [p.code, p.detail])).toEqual([['projections_reference_not_own', 'G1']]);
    const withoutTable = { ...c, gauges: useProjectionsOf(c, gb, 'GA').gauges.map((g) => (g.name === 'GB' ? { ...g, rules: { data: g.rules.data, projections: g.rules.projections } } : g)) };
    expect(problemsOf(withoutTable, 'GB').map((p) => p.code)).toEqual(['projection_without_kh', 'projection_without_kh', 'projection_without_kh', 'projection_without_kh']);
  });

  it('the file stores the reference and reads it again, and rejects extra keys', () => {
    const c = useProjectionsOf(collection(), indexOf(collection(), 'GB'), 'G1');
    expect(serializeGaugeCollection(c)).toContain('"same_projections_as": "G1"');
    expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
    const odd = JSON.parse(serializeGaugeCollection(c));
    odd.gauges[indexOf(c, 'GB')].rules.projections.other = 1;
    expect(readGaugeCollection(JSON.stringify(odd)).ok).toBe(false);
  });
});
