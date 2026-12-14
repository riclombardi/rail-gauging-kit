import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileFormula } from '../src/core/formula';
import { khDomain, bracketOf, resolveData, khValue, s0Value } from '../src/core/gauges/kinematics';
import { BASIC_DATA_CATALOG, zeroData, isOptionalDatum, isReference, usesKh } from '../src/core/gauges/basicData';
import { addGauge, duplicateGauge, GaugeEditError, writeCoordinate, makeGauge, removeGauge, renameGauge } from '../src/core/gauges/edit';
import {
  addKhBracket,
  writeDatum,
  writeKhLimit,
  writeKhValue,
  referableGauges,
  removeKhBracket,
  useDataOf,
  useOwnData,
} from '../src/core/gauges/rulesEdit';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import { DATA_IDS, type GaugeCollection, type BasicData } from '../src/core/gauges/model';
import { initialProjections } from '../src/core/gauges/projections';
import { initialVerticals } from '../src/core/gauges/verticalProjections';
import { RULES_PROBLEMS, collectionProblems } from '../src/core/gauges/validation';

const TEXT = readFileSync(new URL('./data/test-gauges.gauge.json', import.meta.url), 'utf8');

function collection(): GaugeCollection {
  const l = readGaugeCollection(TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}

/** The example gauges whose basic data are not known yet: they are at 0 and flagged. */
const NO_DATA = ['G2', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16'];

/** The example gauges that have the projections table of the standard; in the others (and their copies) it is at its initial value and flagged. */
const WITH_PROJECTIONS = ['G1', 'GA'];

/** The problems of the collection without the data that are missing in those gauges, to see the others. */
const problems = (c: GaugeCollection) =>
  collectionProblems(c).filter((p) => {
    const name = c.gauges[p.where.gauge ?? -1]?.name ?? '';
    return !(p.code === 'non_positive_datum' && NO_DATA.includes(name)) && !(p.code.startsWith('projections_') && !WITH_PROJECTIONS.includes(name)) && !p.code.startsWith('vertical_projection') && !p.code.startsWith('verticals_');
  });

const indexOf = (c: GaugeCollection, name: string) => c.gauges.findIndex((g) => g.name === name);
const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof GaugeEditError) return e.code;
    throw e;
  }
  return 'no_error';
};
const dataOf = (c: GaugeCollection, name: string): BasicData => {
  const d = c.gauges[indexOf(c, name)]!.rules.data;
  if (isReference(d)) throw new Error('it is a reference');
  return d;
};
const khOf = (c: GaugeCollection, name: string) => c.gauges[indexOf(c, name)]!.rules.kh;
/** The collection with the projections of GA like those of G1, which carry no kh: so only the s0 of GA decides whether it has a k_h table. */
const projectionsWithoutKh = (c: GaugeCollection): GaugeCollection => {
  const fromG1 = c.gauges[indexOf(c, 'G1')]!.rules.projections;
  return { ...c, gauges: c.gauges.map((g) => (g.name === 'GA' ? { ...g, rules: { ...g.rules, projections: fromG1 } } : g)) };
};

describe('basic data: the catalogue', () => {
  it('there are thirteen, fixed, and their identifiers are the keys of the JSON', () => {
    expect(BASIC_DATA_CATALOG.map((d) => d.id)).toEqual([...DATA_IDS]);
    expect(BASIC_DATA_CATALOG).toHaveLength(13);
  });

  it('L, D0, I0, hc0, Dmax, Imax, Ic, lnom, lmax, Rmin and Rvmin are in metres, η0,r in degrees and s0 has no unit', () => {
    const unit = Object.fromEntries(BASIC_DATA_CATALOG.map((d) => [d.id, d.unit]));
    expect(unit.eta0r).toBe('deg');
    expect(unit.s0).toBeNull();
    expect(Object.entries(unit).filter(([, u]) => u === 'm')).toHaveLength(11);
  });

  it('only a formula with the term kh carries kh: a number, or a formula without it, does not', () => {
    expect(usesKh('0.4-0.1*kh')).toBe(true);
    expect(usesKh('0.5*kh')).toBe(true);
    expect(usesKh('0.4')).toBe(false);
    expect(usesKh(0.4)).toBe(false);
    expect(usesKh('0.4-(')).toBe(false); // a formula that cannot be read carries nothing
    expect(usesKh('2*3')).toBe(false);
  });
});

describe('rules of the example collection', () => {
  it('G1 has its data (table 36) with s0 = 0,4 and without a k_h table; GA, its own (table 39) with s0 as a function of kh and its k_h table (table 40)', () => {
    const c = collection();
    expect(dataOf(c, 'G1')).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.2, Imax: 0.2, Ic: 0.18, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
    expect(khOf(c, 'G1')).toBeUndefined();
    expect(dataOf(c, 'GA').s0).toBe('0.4-0.1*kh');
    expect(khOf(c, 'GA')).toEqual({ limits: [3.25, 3.88], values: [0, '(hCR-3.25)/0.63', 1] });
  });

  it('GC refers to G1; the others have own data, at 0 for those not yet known', () => {
    const c = collection();
    expect(c.gauges[indexOf(c, 'GC')]!.rules).toEqual({ data: { same_data_as: 'G1' }, projections: initialProjections(), vertical_projections: { same_vertical_projections_as: 'G1' } });
    for (const name of NO_DATA) expect(dataOf(c, name), name).toEqual(zeroData('upper_parts'));
  });

  it('the stored formulas are in canonical form, and only the data of the gauges that do not have them yet are missing', () => {
    const c = collection();
    expect(compileFormula('0,4-0,1*kh', ['kh'])).toMatchObject({ ok: true, canonical: '0.4-0.1*kh' });
    expect(compileFormula('(hCR-3.25)/0.63', ['hCR'])).toMatchObject({ ok: true, canonical: '(hCR-3.25)/0.63' });
    expect(problems(c)).toEqual([]);
    const pending = collectionProblems(c).filter((p) => p.code === 'non_positive_datum');
    expect(pending).toHaveLength(NO_DATA.length * 13);
  });

  it('serializing and reading again gives the same collection, with its rules', () => {
    const c = collection();
    expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('every gauge has rules: a new gauge starts with own data at 0, and the file requires them', () => {
    expect(makeGauge('X', 'upper_parts').rules).toEqual({ data: zeroData('upper_parts'), projections: initialProjections(), ...initialVerticals('upper_parts') });
    const sin = JSON.parse(TEXT);
    delete sin.gauges[0].rules;
    expect(readGaugeCollection(JSON.stringify(sin))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.gauges[0].rules', expected: 'object' }] });
    expect(collection().gauges.every((g) => g.rules !== undefined)).toBe(true);
  });
});

describe('references: «reference to» another gauge', () => {
  it('they resolve to the data of the gauge they refer to, and own data resolve to themselves', () => {
    const c = collection();
    expect(resolveData(c, indexOf(c, 'GC'))).toEqual({ ok: true, data: dataOf(c, 'G1') });
    expect(resolveData(c, indexOf(c, 'G1'))).toEqual({ ok: true, data: dataOf(c, 'G1') });
  });

  it('a reference can only be made to a gauge with own data: a target that does not exist or is another reference does not resolve', () => {
    const c = collection();
    const broken = { ...c, gauges: c.gauges.map((g) => (g.name === 'GC' ? { ...g, rules: { ...g.rules, data: { same_data_as: 'X' } } } : g)) };
    expect(resolveData(broken, indexOf(broken, 'GC'))).toEqual({ ok: false, error: 'missing', gauge: 'X' });
    const chain = { ...c, gauges: c.gauges.map((g) => (g.name === 'G1' ? { ...g, rules: { ...g.rules, data: { same_data_as: 'G2' } } } : g)) };
    expect(resolveData(chain, indexOf(chain, 'GC'))).toEqual({ ok: false, error: 'not_owned', gauge: 'G1' });
    expect(collectionProblems(chain).filter((p) => p.code === 'reference_not_own')).toEqual([
      { code: 'reference_not_own', where: { gauge: indexOf(chain, 'GC') }, detail: 'G1' },
    ]);
  });

  it('a reference to itself, or a cycle, does not resolve: there are no own data to reach', () => {
    const c = collection();
    const a = { ...c, gauges: c.gauges.map((g) => (g.name === 'GC' ? { ...g, rules: { ...g.rules, data: { same_data_as: 'GC' } } } : g)) };
    expect(resolveData(a, indexOf(a, 'GC')).ok).toBe(false);
    const cycle = { ...c, gauges: c.gauges.map((g) => (g.name === 'G1' ? { ...g, rules: { ...g.rules, data: { same_data_as: 'GC' } } } : g)) };
    expect(resolveData(cycle, indexOf(cycle, 'GC')).ok).toBe(false);
    expect(resolveData(cycle, indexOf(cycle, 'G1')).ok).toBe(false);
  });

  it('a gauge can only refer to the others with own data, and to none if another one refers to it', () => {
    const c = collection();
    expect(referableGauges(c, indexOf(c, 'G2'))).toEqual(['G1', 'GA', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16']); // without it, without GC (which is a reference)
    expect(referableGauges(c, indexOf(c, 'GC'))).toEqual(['G1', 'G2', 'GA', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16']);
    expect(referableGauges(c, indexOf(c, 'G1'))).toEqual([]); // GC refers to G1: a reference of G1 would be a chain
  });

  it('useDataOf rejects the gauge itself, one that does not exist, another reference and whatever would make a chain', () => {
    const c = collection();
    expect(codeOf(() => useDataOf(c, indexOf(c, 'G2'), 'G2'))).toBe('reference_invalid');
    expect(codeOf(() => useDataOf(c, indexOf(c, 'G2'), 'nadie'))).toBe('reference_invalid');
    expect(codeOf(() => useDataOf(c, indexOf(c, 'G2'), 'GC'))).toBe('reference_invalid'); // GC is a reference
    expect(codeOf(() => useDataOf(c, indexOf(c, 'G1'), 'G2'))).toBe('reference_invalid'); // GC points to G1
  });

  it('useDataOf turns the gauge into a reference, and the data it had are lost', () => {
    const c = collection();
    const fresh = useDataOf(c, indexOf(c, 'GB'), 'G1');
    expect(fresh.gauges[indexOf(fresh, 'GB')]!.rules.data).toEqual({ same_data_as: 'G1' });
    expect(resolveData(fresh, indexOf(fresh, 'GB'))).toEqual({ ok: true, data: dataOf(c, 'G1') });
    expect(problems(fresh)).toEqual([]);
  });

  it('useOwnData from a reference starts with a copy of the data it pointed to; if they were already own, nothing changes', () => {
    const c = collection();
    const copy = useOwnData(c, indexOf(c, 'GC'));
    expect(dataOf(copy, 'GC')).toEqual(dataOf(c, 'G1'));
    expect(dataOf(copy, 'GC')).not.toBe(dataOf(c, 'G1'));
    expect(useOwnData(c, indexOf(c, 'G1'))).toBe(c);
  });

  it('renaming a gauge updates the references to it, and duplicating a reference copies it', () => {
    const c = collection();
    const renamed = renameGauge(c, indexOf(c, 'G1'), 'G1 fresh');
    expect(renamed.gauges[indexOf(renamed, 'GC')]!.rules.data).toEqual({ same_data_as: 'G1 fresh' });
    expect(problems(renamed)).toEqual([]);
    const duplicate = duplicateGauge(c, indexOf(c, 'GC'));
    expect(duplicate.gauges[indexOf(duplicate, 'GC 2')]!.rules.data).toEqual({ same_data_as: 'G1' });
    expect(problems(duplicate)).toEqual([]);
  });

  it('removing the gauge another one refers to leaves the reference flagged as a problem', () => {
    const c = collection();
    const withoutG1 = removeGauge(c, indexOf(c, 'G1'));
    expect(problems(withoutG1)).toEqual([{ code: 'reference_missing', where: { gauge: indexOf(withoutG1, 'GC') }, detail: 'G1' }]);
  });
});

describe('k_h and s0', () => {
  const c = collection();
  const kh = khOf(c, 'GA')!;

  it('table 40: 1 above 3,88, (h − 3,25)/0,63 between 3,25 and 3,88 and 0 below', () => {
    expect(khValue(kh, 4)).toBe(1);
    expect(khValue(kh, 3.5)).toBeCloseTo(0.25 / 0.63, 12);
    expect(khValue(kh, 3)).toBe(0);
  });

  it('each limit belongs to the upper bracket', () => {
    expect(bracketOf(kh.limits, 3.88)).toBe(2);
    expect(khValue(kh, 3.88)).toBe(1);
    expect(bracketOf(kh.limits, 3.25)).toBe(1);
    expect(khValue(kh, 3.25)).toBe(0);
    expect(bracketOf(kh.limits, 3.2499)).toBe(0);
    expect(bracketOf(kh.limits, 3.8799)).toBe(1);
  });

  it('s0 of GA is 0,4 − 0,1·k_h: 0,3 above 3,88, 0,4 below 3,25 and in between, what k_h gives', () => {
    const data = dataOf(c, 'GA');
    expect(s0Value(data, kh, 4)).toBeCloseTo(0.3, 12);
    expect(s0Value(data, kh, 3)).toBeCloseTo(0.4, 12);
    expect(s0Value(data, kh, 3.5)).toBeCloseTo(0.4 - (0.1 * 0.25) / 0.63, 12);
  });

  it('a numeric s0 depends neither on the height nor on the table, and a formula without a table gives NaN', () => {
    expect(s0Value(dataOf(c, 'G1'), undefined, 3.5)).toBe(0.4);
    expect(s0Value(dataOf(c, 'G1'), kh, 4)).toBe(0.4);
    expect(s0Value(dataOf(c, 'GA'), undefined, 4)).toBeNaN();
  });

  it('with a single limit the two values share the axis', () => {
    expect(khValue({ limits: [2], values: ['0.5', 1] }, 1.9)).toBe(0.5);
    expect(khValue({ limits: [2], values: ['0.5', 1] }, 2)).toBe(1);
  });
});

describe('file: rules', () => {
  const changed = (change: (j: any) => void) => {
    const j = JSON.parse(TEXT);
    change(j);
    return JSON.stringify(j);
  };
  const index = (j: any, name: string) => j.gauges.findIndex((g: any) => g.name === name);

  it('requires all the own basic data, with s0 number or formula, and rejects unknown keys', () => {
    expect(readGaugeCollection(changed((j) => delete j.gauges[0].rules.data.Rmin))).toEqual({
      ok: false,
      errors: [{ code: 'invalid_shape', jsonPath: '$.gauges[0].rules.data.Rmin', expected: 'number' }],
    });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].rules.data.L = '1,5')))).toMatchObject({ ok: false }); // only s0 accepts a formula
    expect(readGaugeCollection(changed((j) => (j.gauges[0].rules.data.s0 = '0.5*kh')))).toMatchObject({ ok: true });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].rules.data.other = 1)))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.gauges[0].rules.data.other' }] });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].rules.calculated = 1)))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.gauges[0].rules.calculated' }] });
  });

  it('a reference only carries the name of the gauge, as text', () => {
    const iGC = index(JSON.parse(TEXT), 'GC');
    expect(readGaugeCollection(changed((j) => (j.gauges[iGC].rules.data.L = 1)))).toEqual({
      ok: false,
      errors: [{ code: 'unknown_key', jsonPath: `$.gauges[${iGC}].rules.data.L` }],
    });
    expect(readGaugeCollection(changed((j) => (j.gauges[iGC].rules.data.same_data_as = 3)))).toMatchObject({ ok: false });
  });

  it('the k_h table carries limits and values, numbers or formulas', () => {
    const iGA = index(JSON.parse(TEXT), 'GA');
    expect(readGaugeCollection(changed((j) => (j.gauges[iGA].rules.kh.limits = ['3,25', 3.88])))).toMatchObject({ ok: false });
    expect(readGaugeCollection(changed((j) => (j.gauges[iGA].rules.kh.values[0] = true)))).toMatchObject({ ok: false });
    expect(readGaugeCollection(changed((j) => delete j.gauges[iGA].rules.kh.values))).toMatchObject({ ok: false });
  });
});

describe('edits of the basic data', () => {
  it('writeDatum changes only that datum, accepts positive numbers and rejects the rest', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    expect(dataOf(writeDatum(c, i, 'Rmin', 120), 'G1')).toEqual({ ...dataOf(c, 'G1'), Rmin: 120 });
    expect(dataOf(c, 'G1').Rmin).toBe(150);
    expect(codeOf(() => writeDatum(c, i, 'Rmin', 0))).toBe('non_positive_datum');
    expect(codeOf(() => writeDatum(c, i, 'Rmin', -1))).toBe('non_positive_datum');
    expect(codeOf(() => writeDatum(c, i, 'Rmin', Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeDatum(c, i, 'zz' as never, 1))).toBe('unknown_datum');
  });

  it('only s0 accepts a formula (in kh): the other data are numeric', () => {
    const c = collection();
    const i = indexOf(c, 'G1');
    for (const { id } of BASIC_DATA_CATALOG.filter((d) => d.id !== 's0')) {
      expect(codeOf(() => writeDatum(c, i, id, '2*kh')), id).toBe('invalid_value');
    }
    expect(dataOf(writeDatum(c, i, 's0', '0,5 - 0,2*kh'), 'G1').s0).toBe('0.5-0.2*kh');
  });

  it('s0 rejects a variable that is not kh and a formula that cannot be read, and becomes a number again if one is written', () => {
    const c = collection();
    const i = indexOf(c, 'GA');
    expect(codeOf(() => writeDatum(c, i, 's0', '0,5-0,2*hCR'))).toBe('invalid_formula');
    expect(codeOf(() => writeDatum(c, i, 's0', '0,5-('))).toBe('invalid_formula');
    expect(dataOf(writeDatum(c, i, 's0', 0.45), 'GA').s0).toBe(0.45);
  });

  it('the data of a gauge that refers to another are not written', () => {
    const c = collection();
    expect(codeOf(() => writeDatum(c, indexOf(c, 'GC'), 'L', 2))).toBe('data_not_own');
  });
});

describe('the k_h table exists if and only if s0 carries kh', () => {
  it('writing a formula with kh in s0 creates the table, with a limit at the bottom end that is flagged until changed', () => {
    const c = collection();
    const fresh = writeDatum(c, indexOf(c, 'G1'), 's0', '0.4-0.1*kh');
    expect(khOf(fresh, 'G1')).toEqual({ limits: [0.4], values: [0, 0] });
    expect(problems(fresh).filter((p) => p.where.gauge === indexOf(fresh, 'G1')).map((p) => p.code)).toEqual(['kh_limit_out_of_range']);
  });

  it('it also creates it for the gauges that refer to that one: GC, which points to G1, has a table if the s0 of G1 carries kh', () => {
    const c = collection();
    expect(khOf(c, 'GC')).toBeUndefined();
    const fresh = writeDatum(c, indexOf(c, 'G1'), 's0', '0.4-0.1*kh');
    expect(khOf(fresh, 'GC')).toEqual({ limits: [0.4], values: [0, 0] });
  });

  it('writing a number, or a formula without kh, in s0 removes the table (if the projections do not carry kh either)', () => {
    const c = projectionsWithoutKh(collection());
    const i = indexOf(c, 'GA');
    expect(khOf(writeDatum(c, i, 's0', 0.4), 'GA')).toBeUndefined();
    expect(khOf(writeDatum(c, i, 's0', '0.4+0.1*2'), 'GA')).toBeUndefined();
    expect(khOf(writeDatum(c, i, 's0', '0.5-0.1*kh'), 'GA')).toEqual(khOf(c, 'GA')); // and if it still carries kh, the table stays as it was
  });

  it('a gauge that starts referring to GA has a table (its own), and if it goes back to own data with an s0 without kh, it loses it', () => {
    const c = collection();
    const ref = useDataOf(c, indexOf(c, 'GB'), 'GA');
    expect(khOf(ref, 'GB')).toEqual({ limits: [0.4], values: [0, 0] });
    expect(khOf(ref, 'GA')).toEqual(khOf(c, 'GA')); // the table of GA is not touched: each gauge has its own
    const toG1 = useDataOf(ref, indexOf(ref, 'GB'), 'G1');
    expect(khOf(toG1, 'GB')).toBeUndefined();
    const own = useOwnData(ref, indexOf(ref, 'GB')); // copies the s0 of GA, which carries kh
    expect(khOf(own, 'GB')).toEqual({ limits: [0.4], values: [0, 0] });
  });

  it('the pantograph has no k_h table, so its s0 cannot carry kh', () => {
    const c = addGauge({ ...collection(), gauges: [] }, 'X', 'pantograph');
    expect(codeOf(() => writeDatum(c, 0, 's0', '0.4-0.1*kh'))).toBe('kh_not_applicable');
    expect(dataOf(writeDatum(c, 0, 's0', 0.4), 'X').s0).toBe(0.4);
  });

  it('the lower parts do have a k_h table: it appears when writing kh in s0, with its first limit at the bottom end (0)', () => {
    const c = addGauge({ ...collection(), gauges: [] }, 'X', 'lower_parts');
    expect(c.gauges[0]!.rules.kh).toBeUndefined();
    const having = writeDatum(c, 0, 's0', '0.4-0.1*kh');
    expect(having.gauges[0]!.rules.kh).toEqual({ limits: [0], values: [0, 0] });
    expect(problems(having).map((p) => p.code)).toContain('kh_limit_out_of_range'); // the limit at 0 is flagged until it is written
    expect(writeDatum(having, 0, 's0', 0.4).gauges[0]!.rules.kh).toBeUndefined();
  });

  it('the validation flags a table that is missing or superfluous, which cannot happen by editing but can in a file', () => {
    const c = projectionsWithoutKh(collection());
    const iGA = indexOf(c, 'GA');
    const withoutTable = { ...c, gauges: c.gauges.map((g, k) => (k === iGA ? { ...g, rules: { data: g.rules.data, projections: g.rules.projections } } : g)) };
    expect(problems(withoutTable).map((p) => [p.code, p.where.datum])).toEqual([['s0_without_kh', 's0']]);
    const iG1 = indexOf(c, 'G1');
    const extra = { ...c, gauges: c.gauges.map((g, k) => (k === iG1 ? { ...g, rules: { ...g.rules, kh: { limits: [3], values: [0, 1] } } } : g)) };
    expect(problems(extra).map((p) => [p.code, p.where.gauge])).toEqual([['kh_unused', iG1]]);
  });
});

describe('edits of the k_h table', () => {
  const c = collection();
  const i = indexOf(c, 'GA');

  it('a limit of the table must stay between the previous and the next one', () => {
    expect(writeKhLimit(c, i, 0, 3.3).gauges[i]!.rules.kh!.limits).toEqual([3.3, 3.88]);
    expect(codeOf(() => writeKhLimit(c, i, 0, 3.88))).toBe('kh_limit_out_of_order');
    expect(codeOf(() => writeKhLimit(c, i, 1, 3.25))).toBe('kh_limit_out_of_order');
    expect(codeOf(() => writeKhLimit(c, i, 5, 3.5))).toBe('bracket_missing');
    expect(codeOf(() => writeKhLimit(c, i, 0, Number.NaN))).toBe('invalid_value');
  });

  it('without a table there are no limits or values to write', () => {
    const j = indexOf(c, 'G1');
    expect(codeOf(() => writeKhLimit(c, j, 0, 3))).toBe('no_kh');
    expect(codeOf(() => writeKhValue(c, j, 0, 1))).toBe('no_kh');
  });

  it('the value of a bracket is a number or a formula in hCR, in canonical form', () => {
    expect(writeKhValue(c, i, 1, '(hCR - 3,25) / 0,7').gauges[i]!.rules.kh!.values[1]).toBe('(hCR-3.25)/0.7');
    expect(writeKhValue(c, i, 0, 0.1).gauges[i]!.rules.kh!.values[0]).toBe(0.1);
    expect(codeOf(() => writeKhValue(c, i, 1, 'kh*2'))).toBe('invalid_formula');
    expect(codeOf(() => writeKhValue(c, i, 9, 1))).toBe('bracket_missing');
    expect(codeOf(() => writeKhValue(c, i, 0, Number.POSITIVE_INFINITY))).toBe('invalid_value');
  });

  it('adding a bracket copies the top one (and is flagged until its limit is changed); removing deletes the top one and leaves at least two', () => {
    const plus = addKhBracket(c, i);
    expect(plus.gauges[i]!.rules.kh).toEqual({ limits: [3.25, 3.88, 3.88], values: [0, '(hCR-3.25)/0.63', 1, 1] });
    expect(problems(plus).map((p) => p.code)).toEqual(['kh_limit_not_increasing']);
    expect(writeKhLimit(plus, i, 2, 4.2).gauges[i]!.rules.kh!.limits).toEqual([3.25, 3.88, 4.2]);
    expect(removeKhBracket(plus, i).gauges[i]!.rules.kh).toEqual(c.gauges[i]!.rules.kh);
    const single = removeKhBracket(c, i);
    expect(single.gauges[i]!.rules.kh).toEqual({ limits: [3.25], values: [0, '(hCR-3.25)/0.63'] });
    expect(codeOf(() => removeKhBracket(single, i))).toBe('kh_minimum_limits');
  });
});

describe('problems of the rules', () => {
  it('own basic data must be positive numbers, and those of a reference are checked in the gauge they come from', () => {
    const c = collection();
    const fresh = addGauge(c, 'fresh', 'upper_parts');
    const i = fresh.gauges.length - 1;
    const ofNew = collectionProblems(fresh).filter((p) => p.where.gauge === i && p.code === 'non_positive_datum');
    expect(ofNew).toHaveLength(13);
    expect(ofNew.map((p) => p.where.datum)).toEqual([...DATA_IDS]);
    const gc = { ...c, gauges: c.gauges.map((g) => (g.name === 'G1' ? { ...g, rules: { ...g.rules, data: { ...dataOf(c, 'G1'), Ic: -1 } } } : g)) };
    expect(problems(gc).map((p) => [p.code, p.where.gauge, p.where.datum])).toEqual([['non_positive_datum', indexOf(gc, 'G1'), 'Ic']]);
  });

  it('flags a formula that cannot be read, a limit that does not increase and a bracket value that is not valid', () => {
    const c = projectionsWithoutKh(collection());
    const i = indexOf(c, 'GA');
    const poor = {
      ...c,
      gauges: c.gauges.map((g, k) =>
        k === i ? { ...g, rules: { ...g.rules, data: { ...dataOf(c, 'GA'), s0: '0.4-(' }, kh: { limits: [3.88, 3.25], values: [0, 'kh+1', Number.NaN] } } } : g,
      ),
    };
    expect(problems(poor).map((p) => [p.code, p.where.datum ?? p.where.limit ?? p.where.bracket])).toEqual([
      ['invalid_formula', 's0'],
      ['kh_unused', undefined], // a formula that cannot be read does not carry kh, so the table is superfluous
      ['kh_limit_not_increasing', 1],
      ['kh_value_invalid', 1],
      ['kh_value_invalid', 2],
    ]);
  });

  it('the k_h table needs one more value than limits, and at least one limit', () => {
    const c = collection();
    const i = indexOf(c, 'GA');
    const having = (kh: { limits: number[]; values: (number | string)[] }) => ({ ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, rules: { ...g.rules, kh } } : g)) });
    expect(problems(having({ limits: [], values: [1] })).map((p) => p.code)).toEqual(['kh_without_limits']);
    expect(problems(having({ limits: [3.25], values: [0, 1, 1] })).map((p) => [p.code, p.detail])).toEqual([['kh_number_of_values', '3/2']]);
  });

  it('the problems of a cell are flagged on it, and the others go in the list', () => {
    for (const code of ['non_positive_datum', 'invalid_datum', 'invalid_formula', 's0_without_kh', 'kh_limit_not_increasing', 'kh_limit_invalid', 'kh_limit_out_of_range', 'kh_value_invalid'] as const) {
      expect(RULES_PROBLEMS.has(code), code).toBe(true);
    }
    for (const code of ['reference_missing', 'reference_not_own', 'kh_unused', 'kh_without_limits', 'kh_number_of_values', 'kh_not_applicable'] as const) {
      expect(RULES_PROBLEMS.has(code), code).toBe(false);
    }
  });
});

describe('domain of the k_h table', () => {
  const c = collection();
  const iGA = indexOf(c, 'GA');

  it('it goes from 0,4 m to the PT height, and is different for each gauge', () => {
    expect(khDomain(c.gauges[iGA]!)).toEqual({ min: 0.4, max: 4.35 });
    expect(khDomain(c.gauges[indexOf(c, 'GC')]!)).toEqual({ min: 0.4, max: 4.7 });
    expect(khDomain(c.gauges[indexOf(c, 'G1')]!)).toEqual({ min: 0.4, max: 4.31 });
  });

  it('the top end follows the PT height when the points of the gauge change', () => {
    const raised = writeCoordinate(c, iGA, 6, 'h', 4.5);
    expect(khDomain(raised.gauges[iGA]!)).toEqual({ min: 0.4, max: 4.5 });
  });

  it('the domain is from 0,4 m to the PT in the upper parts and from 0 to 0,4 m in the lower ones; the pantograph has none, nor do upper parts without valid points', () => {
    const ga = c.gauges[iGA]!;
    expect(khDomain({ ...ga, type: 'lower_parts' })).toEqual({ min: 0, max: 0.4 });
    expect(khDomain({ ...ga, type: 'pantograph' })).toBeNull();
    expect(khDomain({ ...ga, points: [] })).toBeNull();
  });

  it('the limits of the table must fall inside the domain, without reaching its ends', () => {
    expect(writeKhLimit(c, iGA, 0, 3.3).gauges[iGA]!.rules.kh!.limits[0]).toBe(3.3);
    expect(writeKhLimit(c, iGA, 0, 0.41).gauges[iGA]!.rules.kh!.limits[0]).toBe(0.41);
    expect(codeOf(() => writeKhLimit(c, iGA, 0, 0.4))).toBe('kh_limit_out_of_range');
    expect(codeOf(() => writeKhLimit(c, iGA, 0, 0.3))).toBe('kh_limit_out_of_range');
    expect(codeOf(() => writeKhLimit(c, iGA, 1, 4.35))).toBe('kh_limit_out_of_range');
    expect(codeOf(() => writeKhLimit(c, iGA, 1, 5))).toBe('kh_limit_out_of_range');
    expect(writeKhLimit(c, iGA, 1, 4.34).gauges[iGA]!.rules.kh!.limits[1]).toBe(4.34);
  });

  it('the validation flags a limit outside the domain, also if the points change afterwards, and the example collection has none', () => {
    expect(problems(c)).toEqual([]);
    const ga = c.gauges[iGA]!;
    const lowered = { ...c, gauges: c.gauges.map((g, k) => (k === iGA ? { ...ga, points: ga.points.map((p) => ({ ...p, h: Math.min(p.h, 3.5) })) } : g)) }; // the PT height goes down to 3,5 and the limit 3,88 falls outside
    expect(problems(lowered).filter((p) => p.code === 'kh_limit_out_of_range').map((p) => p.where.limit)).toEqual([1]);
    const poor = { ...c, gauges: c.gauges.map((g, k) => (k === iGA ? { ...g, rules: { ...g.rules, kh: { limits: [0.4, 5], values: [0, 1, 2] } } } : g)) };
    expect(problems(poor).map((p) => [p.code, p.where.limit])).toEqual([['kh_limit_out_of_range', 0], ['kh_limit_out_of_range', 1]]);
  });

  it('the pantograph has no k_h table: a table in that type is flagged', () => {
    const lower = addGauge(c, 'low', 'pantograph');
    const i = lower.gauges.length - 1;
    const withKh = { ...lower, gauges: lower.gauges.map((g, k) => (k === i ? { ...g, rules: { ...g.rules, data: dataOf(c, 'G1'), kh: { limits: [5], values: [0, 1] } } } : g)) };
    expect(problems(withKh).map((p) => p.code)).toContain('kh_not_applicable');
    expect(codeOf(() => writeKhLimit(withKh, i, 0, 0.3))).toBe('kh_not_applicable');
  });
});

describe('gauges with the same name in different types', () => {
  /** A lower-parts G1, with another upper-parts G1 already in the collection. */
  function withLowG1(): GaugeCollection {
    const c = addGauge(collection(), 'G1', 'lower_parts');
    return { ...c, gauges: c.gauges.map((g) => (g.type === 'lower_parts' ? { ...g, rules: { ...g.rules, data: { ...zeroData('lower_parts'), Rmin: 100 } } } : g)) };
  }

  it('references are between gauges of the same type: a name points to the one of the type of the gauge that uses it', () => {
    const c = withLowG1();
    const iLow = c.gauges.findIndex((g) => g.type === 'lower_parts');
    const other = addGauge(c, 'other low', 'lower_parts');
    const iOther = other.gauges.length - 1;
    const ref = useDataOf(other, iOther, 'G1');
    expect(resolveData(ref, iOther)).toEqual({ ok: true, data: { ...zeroData('lower_parts'), Rmin: 100 } }); // the G1 of the lower parts, not that of the upper ones
    expect(referableGauges(other, iOther)).toEqual(['G1']);
    expect(referableGauges(other, indexOf(other, 'GC'))).not.toContain('other low');
    expect(referableGauges(c, iLow)).toEqual([]);
  });

  it('an upper-parts gauge cannot refer to a lower-parts one, and renaming only updates the references of its type', () => {
    const c = withLowG1();
    const iHigh = indexOf(c, 'GC'); // reference to the upper G1
    const iLow = c.gauges.findIndex((g) => g.type === 'lower_parts');
    expect(codeOf(() => useDataOf(c, iHigh, 'other'))).toBe('reference_invalid');
    const renamed = renameGauge(c, iLow, 'G1 low');
    expect(renamed.gauges[iHigh]!.rules.data).toEqual({ same_data_as: 'G1' });
    const totalHeight = renameGauge(c, indexOf(c, 'G1'), 'G1 totalHeight');
    expect(totalHeight.gauges[iHigh]!.rules.data).toEqual({ same_data_as: 'G1 totalHeight' });
  });
});

describe('Ic is optional only in the lower parts', () => {
  const fresh = (type: 'upper_parts' | 'lower_parts' | 'pantograph') => addGauge({ ...collection(), gauges: [] }, 'X', type);

  it('only Ic, and only in the lower parts, can be missing', () => {
    expect(isOptionalDatum('lower_parts', 'Ic')).toBe(true);
    expect(isOptionalDatum('upper_parts', 'Ic')).toBe(false);
    expect(isOptionalDatum('pantograph', 'Ic')).toBe(false);
    for (const id of BASIC_DATA_CATALOG.map((d) => d.id).filter((id) => id !== 'Ic')) expect(isOptionalDatum('lower_parts', id), id).toBe(false);
  });

  it('a new lower-parts gauge starts without Ic and that is not flagged; in the other types it starts at 0 and is flagged', () => {
    expect('Ic' in zeroData('lower_parts')).toBe(false);
    expect(problems(fresh('lower_parts')).filter((p) => p.where.datum === 'Ic')).toEqual([]);
    for (const type of ['upper_parts', 'pantograph'] as const) {
      expect(zeroData(type).Ic, type).toBe(0);
      expect(problems(fresh(type)).filter((p) => p.where.datum === 'Ic').map((p) => p.code), type).toEqual(['non_positive_datum']);
    }
  });

  it('it is written like any datum (positive); in the lower parts it is removed with null, and in the other types and for the other data it is not', () => {
    const lower = fresh('lower_parts');
    const having = writeDatum(lower, 0, 'Ic', 0.175);
    expect(dataOf(having, 'X').Ic).toBe(0.175);
    expect(codeOf(() => writeDatum(lower, 0, 'Ic', -1))).toBe('non_positive_datum');
    expect('Ic' in dataOf(writeDatum(having, 0, 'Ic', null), 'X')).toBe(false);
    expect(codeOf(() => writeDatum(lower, 0, 'L', null))).toBe('mandatory_datum');
    expect(codeOf(() => writeDatum(fresh('upper_parts'), 0, 'Ic', null))).toBe('mandatory_datum');
  });

  it('the lower-parts file is read with or without Ic, and saved again the same; in the upper parts it is required', () => {
    const lower = fresh('lower_parts');
    for (const c of [lower, writeDatum(lower, 0, 'Ic', 0.175)]) expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
    const upper = JSON.parse(TEXT);
    delete upper.gauges[0].rules.data.Ic;
    expect(readGaugeCollection(JSON.stringify(upper)).ok).toBe(false);
  });
});
