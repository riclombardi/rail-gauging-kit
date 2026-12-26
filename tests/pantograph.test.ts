import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addGauge, duplicateGauge, GaugeEditError } from '../src/core/gauges/edit';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import { PANTOGRAPH_DATA_IDS, type GaugeCollection, type PantographDatumId } from '../src/core/gauges/model';
import { PANTOGRAPH_DATA_CATALOG } from '../src/core/gauges/pantograph';
import { addPantograph, choosePantograph, duplicatePantograph, removePantograph, renamePantograph, writePantographDatum, writePantographProjection } from '../src/core/gauges/pantographEdit';
import { collectionProblems } from '../src/core/gauges/validation';

const read = (path: string): GaugeCollection => {
  const l = readGaugeCollection(readFileSync(new URL(path, import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
};
const DEFAULT = read('../DefaultData/default.gauge.json');
/** The upper-parts gauges G1 to GHE16, all with the `standard` pantograph, and the three pantograph gauges: `standard`, `belgium` and `GEE10`. */
const C = read('./data/test-gauges.gauge.json');

const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof GaugeEditError) return e.code;
    throw e;
  }
  return 'no_error';
};
/** The problems of the pantograph gauges and of the references to them. */
const problems = (c: GaugeCollection) => collectionProblems(c).filter((p) => p.where.pantograph !== undefined || p.code.startsWith('pantograph_'));

describe('pantograph gauges of the default collection (EN 15273-4, tables 71 to 75)', () => {
  const values = (name: string) => {
    const { data, projection } = DEFAULT.pantographs.find((p) => p.name === name)!;
    return [...PANTOGRAPH_DATA_IDS.map((id) => data[id]), projection];
  };

  it('standard, belgium and GEE10 have the values of the standard', () => {
    expect(DEFAULT.pantographs.map((p) => p.name)).toEqual(['standard', 'belgium', 'GEE10']);
    expect(values('standard')).toEqual([-0.015, 0.02, 0.17, 0.11, 0.225, 0.5, 150, 0.066, 0.066, 0.2, 0.2, 6.5, 5, '2.5/R']);
    expect(values('belgium')).toEqual([-0.015, 0.02, 0.245, 0.17, 0.4, 0.5, 150, 0.066, 0.066, 0.2, 0.2, 6.5, 5, '2.5/R']);
    expect(values('GEE10')).toEqual([-0.02, 0, 0.15, 0.082, 0.225, 0.5, 80, 0.07, 0.07, 0.12, 0.12, 5.5, 4.3, '1/R']);
  });

  it('the sums e_po + A_bto and e_pu + A_btu are those of the notes of the tables', () => {
    const sums = DEFAULT.pantographs.map(({ data }) => [data.epo + data.Abto, data.epu + data.Abtu]);
    [[0.155, 0.13], [0.23, 0.19], [0.13, 0.082]].forEach((expected, k) => expected.forEach((v, j) => expect(sums[k]![j]).toBeCloseTo(v, 12)));
  });

  it('BE1 uses belgium, GEE10 its own, GED10 does not admit one and the rest of the upper parts use standard; the lower parts have none', () => {
    for (const g of DEFAULT.gauges) {
      const expected = g.type === 'lower_parts' ? undefined : g.name === 'BE1' ? 'belgium' : g.name === 'GEE10' ? 'GEE10' : g.name === 'GED10' ? null : 'standard';
      expect(g.pantograph, `${g.type} ${g.name}`).toBe(expected);
    }
  });
});

describe('pantograph gauge of an upper-parts gauge', () => {
  it('it is chosen among those of the collection, or none', () => {
    expect(choosePantograph(C, 0, 'belgium').gauges[0]!.pantograph).toBe('belgium');
    const none = choosePantograph(C, 0, undefined);
    expect('pantograph' in none.gauges[0]!).toBe(false);
    expect(problems(none)).toEqual([]);
    expect(codeOf(() => choosePantograph(C, 0, 'other'))).toBe('pantograph_missing');
    expect(C.gauges[0]!.pantograph).toBe('standard');
  });

  it('the lower parts cannot have one, neither by editing nor in a file', () => {
    const c = addGauge(C, 'X', 'lower_parts');
    const i = c.gauges.length - 1;
    expect(codeOf(() => choosePantograph(c, i, 'standard'))).toBe('pantograph_not_applicable');
    const having = { ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, pantograph: 'standard' } : g)) };
    expect(problems(having)).toEqual([{ code: 'pantograph_not_applicable', where: { gauge: i } }]);
  });

  it('a gauge may not admit a pantograph, which is not the same as not having one assigned', () => {
    const c = choosePantograph(C, 0, null);
    expect(c.gauges[0]!.pantograph).toBeNull();
    expect(problems(c)).toEqual([]);
    expect(JSON.parse(serializeGaugeCollection(c)).gauges[0].pantograph).toBeNull();
    expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
    expect(renamePantograph(c, 0, 'other').gauges[0]!.pantograph).toBeNull();
  });

  it('a new gauge starts without one, and a copy keeps that of the original', () => {
    expect(addGauge(C, 'X', 'upper_parts').gauges.at(-1)!.pantograph).toBeUndefined();
    expect(duplicateGauge(choosePantograph(C, 0, 'belgium'), 0).gauges[1]!.pantograph).toBe('belgium');
  });

  it('renaming a pantograph gauge updates those that use it, and removing it leaves them flagged', () => {
    const c = choosePantograph(C, 0, 'belgium');
    expect(renamePantograph(c, 1, ' BE ').gauges.slice(0, 2).map((g) => g.pantograph)).toEqual(['BE', 'standard']);
    expect(problems(renamePantograph(c, 1, 'BE'))).toEqual([]);
    expect(problems(removePantograph(c, 1))).toEqual([{ code: 'pantograph_missing', where: { gauge: 0 }, detail: 'belgium' }]);
  });
});

describe('edits of the pantograph gauges', () => {
  it('a name is not empty or repeated, and new ones and copies take a free one', () => {
    expect(codeOf(() => renamePantograph(C, 0, ' '))).toBe('gauge_without_name');
    expect(codeOf(() => renamePantograph(C, 0, 'belgium'))).toBe('gauge_repeated');
    expect(renamePantograph(C, 0, 'standard').pantographs[0]!.name).toBe('standard');
    expect(addPantograph(C, 'GEE10').pantographs.map((p) => p.name)).toEqual(['standard', 'belgium', 'GEE10', 'GEE10 2']);
    const copy = duplicatePantograph(C, 0);
    expect(copy.pantographs.map((p) => p.name)).toEqual(['standard', 'standard 2', 'belgium', 'GEE10']);
    expect(copy.pantographs[1]!.data).toEqual(C.pantographs[0]!.data);
    expect(codeOf(() => removePantograph(C, 9))).toBe('gauge_missing');
  });

  it('the data are positive numbers, except A_bto and A_btu, which have any sign', () => {
    expect(PANTOGRAPH_DATA_CATALOG.map((d) => d.id)).toEqual([...PANTOGRAPH_DATA_IDS]);
    for (const id of PANTOGRAPH_DATA_IDS) {
      const signed = id === 'Abto' || id === 'Abtu';
      for (const value of [0, -0.01]) expect(codeOf(() => writePantographDatum(C, 0, id, value)), id).toBe(signed ? 'no_error' : 'non_positive_datum');
      expect(writePantographDatum(C, 0, id, 0.3).pantographs[0]!.data[id]).toBe(0.3);
    }
    expect(codeOf(() => writePantographDatum(C, 0, 'epo', Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writePantographDatum(C, 0, 'L' as PantographDatumId, 1))).toBe('unknown_datum');
  });

  it('the projection is a number or a formula in R, in canonical form', () => {
    expect(writePantographProjection(C, 0, '3,5 / R').pantographs[0]!.projection).toBe('3.5/R');
    expect(codeOf(() => writePantographProjection(C, 0, '2.5/R+kh'))).toBe('invalid_formula');
    expect(codeOf(() => writePantographProjection(C, 0, Number.POSITIVE_INFINITY))).toBe('invalid_value');
  });
});

describe('validation of the pantograph gauges', () => {
  it('those of the libraries have no problems, and a new one flags what is not written', () => {
    expect(problems(C)).toEqual([]);
    const fresh = problems(addPantograph(C, 'X'));
    expect(fresh.filter((p) => p.code === 'non_positive_datum').map((p) => p.where.pantographDatum)).toEqual(PANTOGRAPH_DATA_IDS.filter((id) => id !== 'Abto' && id !== 'Abtu'));
    expect(fresh.filter((p) => p.code !== 'non_positive_datum')).toEqual([{ code: 'pantograph_projection_unwritten', where: { pantograph: 3 } }]);
  });

  it("h'_o must be greater than h'_u", () => {
    expect(problems(writePantographDatum(C, 0, 'ho', 5))).toEqual([{ code: 'pantograph_heights_order', where: { pantograph: 0, pantographDatum: 'ho' } }]);
  });

  it('flags in a file repeated or empty names and formulas that cannot be read', () => {
    const having = (change: object) => ({ ...C, pantographs: C.pantographs.map((p, k) => (k === 2 ? { ...p, ...change } : p)) });
    expect(collectionProblems(having({ name: 'standard' }))).toContainEqual({ code: 'gauge_repeated', where: {}, detail: 'standard' });
    expect(problems(having({ name: '' })).map((p) => p.code)).toEqual(['gauge_without_name']);
    expect(problems(having({ projection: '1/kh' })).map((p) => p.code)).toEqual(['pantograph_projection_invalid']);
  });
});

describe('file with pantograph gauges', () => {
  it('it is saved and read again the same, with and without an assigned one', () => {
    for (const c of [C, choosePantograph(C, 0, undefined), { ...choosePantograph(C, 0, undefined), pantographs: [] }]) expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('choosing one does not change the order of the keys of the file', () => {
    expect(serializeGaugeCollection(choosePantograph(choosePantograph(C, 0, undefined), 0, 'standard'))).toBe(serializeGaugeCollection(C));
  });

  it('the list is mandatory, and missing data and unknown keys are rejected with their path', () => {
    const changed = (change: (j: any) => void) => {
      const j = JSON.parse(serializeGaugeCollection(C));
      change(j);
      return readGaugeCollection(JSON.stringify(j));
    };
    expect(changed((j) => delete j.pantographs)).toMatchObject({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.pantographs' }] });
    expect(changed((j) => delete j.pantographs[0].data.epo)).toMatchObject({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.pantographs[0].data.epo' }] });
    expect(changed((j) => (j.pantographs[1].points = []))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.pantographs[1].points' }] });
    expect(changed((j) => (j.gauges[0].pantograph = 3))).toMatchObject({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.gauges[0].pantograph' }] });
  });
});
