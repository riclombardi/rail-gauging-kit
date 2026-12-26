import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../src/core/overhead/countries';
import {
  addClearance, addCountry, addHead, addLine, availableSystems, chooseDefaultLine, chooseDefaultSystem, chooseSystem, writeDefaultWireHeight, duplicateLine, OverheadEditError, removeClearance, removeCountry, removeHead, removeLine, renameLine,
  writeClearance, writeHeadWidth, writeHornWidth, writeValue,
} from '../src/core/overhead/edit';
import { readOverheadCollection, serializeOverheadCollection, withOverheadExtension } from '../src/core/overhead/file';
import { countryData, defaultClearance, defaultLine, ELECTRIFICATION_SYSTEMS, halfWidth, VALUE_IDS, valueOf, widestHead, type OverheadCollection, type OverheadLine } from '../src/core/overhead/model';
import { clearanceCell, collectionProblems, headCell, lineCell, WIRE_HEIGHT_CELL } from '../src/core/overhead/validation';
import { TRANSLATIONS } from '../src/web/i18n/i18n';

const TEXT = readFileSync(new URL('../DefaultData/default.overhead.json', import.meta.url), 'utf8');
const reading = readOverheadCollection(TEXT);
if (!reading.ok) throw new Error(JSON.stringify(reading.errors));
const DEFAULT = reading.collection;

const line = (name: string, base: number): OverheadLine => ({ name, fs: { midspan: { vmax: base, v0: base + 1 }, support: { vmax: base + 2, v0: base + 3 } }, fws_fwa: base + 4 });
/** Spain with two lines, two widths and two systems, and France with a line. */
const C: OverheadCollection = {
  schema_version: DEFAULT.schema_version,
  countries: [
    { country: 'ES', overhead_lines: [line('A', 10), line('B', 20)], pantograph_heads: [{ width: 1.6, insulated_horn_width: 0.2 }, { width: 1.95, insulated_horn_width: null }], electrical_clearances: [{ system: 'dc_3kv', v0: 0.15, running: 0.05 }, { system: 'ac_25kv_50hz', v0: 0.27, running: 0.15 }], default_overhead_line: 'B', default_system: 'ac_25kv_50hz', default_contact_wire_height: 5 },
    { country: 'FR', overhead_lines: [line('A', 30)], pantograph_heads: [], electrical_clearances: [], default_overhead_line: null, default_system: null, default_contact_wire_height: null },
  ],
};

const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof OverheadEditError) return e.code;
    throw e;
  }
  return 'no_error';
};
const of = (c: OverheadCollection, country = 'ES') => countryData(c, country)!;
const names = (c: OverheadCollection, country?: string) => of(c, country).overhead_lines.map((l) => l.name);
const widths = (c: OverheadCollection) => of(c).pantograph_heads.map((head) => head.width);
const horns = (c: OverheadCollection) => of(c).pantograph_heads.map((head) => head.insulated_horn_width);
const clearances = (c: OverheadCollection) => of(c).electrical_clearances;

describe('default collection of overhead contact line data', () => {
  it('has the six types of Spain, with f_s at midspan and support (V_max, V = 0) and f_ws + f_wa', () => {
    expect(DEFAULT.countries.map((d) => d.country)).toEqual(['ES']);
    expect(of(DEFAULT).overhead_lines.map((l) => [l.name, ...VALUE_IDS.map((id) => valueOf(l, id))])).toEqual([
      ['CA-160', 0.195, 0.078, 0.096, 0.039, 0.07],
      ['CAU-220', 0.152, 0.046, 0.076, 0.023, 0.07],
      ['CA-220', 0.148, 0.045, 0.1, 0.03, 0.07],
      ['SICAT 1.0', 0.154, 0.04, 0.14, 0.036, 0.07],
      ['C-350', 0.162, 0.041, 0.133, 0.035, 0.07],
      ['Rígida', 0.015, 0.015, 0.015, 0.015, 0.07],
    ]);
  });

  it('has the pantograph heads, with their c_w, and M_elec of the three systems of Spain (V = 0, V ≠ 0)', () => {
    expect(widths(DEFAULT)).toEqual([1.6, 1.7, 1.95]);
    expect(widths(DEFAULT).map((width) => halfWidth(width!))).toEqual([0.8, 0.85, 0.975]);
    expect(horns(DEFAULT)).toEqual([0.2, 0.2, 0.2]);
    expect(clearances(DEFAULT).map((x) => [x.system, x.v0, x.running])).toEqual([['dc_1_5kv', 0.1, 0.05], ['dc_3kv', 0.15, 0.05], ['ac_25kv_50hz', 0.27, 0.15]]);
  });

  it('it has no problems, and saving it again gives the same file', () => {
    expect(collectionProblems(DEFAULT)).toEqual([]);
    expect(serializeOverheadCollection(DEFAULT)).toBe(TEXT);
  });
});

describe('countries', () => {
  it('they are the 249 codes of ISO 3166-1, without repetitions, and all have a name in the languages of the interface', () => {
    expect(new Set(COUNTRIES).size).toBe(249);
    expect(COUNTRIES).toHaveLength(249);
    for (const language of Object.keys(TRANSLATIONS)) {
      const known = new Intl.DisplayNames([language], { type: 'region', fallback: 'none' });
      expect(COUNTRIES.filter((code) => known.of(code) === undefined), language).toEqual([]);
    }
  });

  it('one is added without data, once, and removed with all it has', () => {
    const c = addCountry(C, 'PT');
    expect(of(c, 'PT')).toEqual({ country: 'PT', overhead_lines: [], pantograph_heads: [], electrical_clearances: [], default_overhead_line: null, default_system: null, default_contact_wire_height: null });
    expect(collectionProblems(c)).toEqual([]);
    expect(codeOf(() => addCountry(C, 'ES'))).toBe('country_repeated');
    expect(codeOf(() => addCountry(C, 'XX'))).toBe('unknown_country');
    expect(removeCountry(removeCountry(C, 'ES'), 'FR').countries).toEqual([]);
    expect(codeOf(() => removeCountry(C, 'PT'))).toBe('country_missing');
  });

  it('the edits of the data only touch their country', () => {
    const c = writeHeadWidth(addHead(addLine(C, 'ES', 0, 'X'), 'ES'), 'ES', 2, 1.8);
    expect(of(c, 'FR')).toBe(of(C, 'FR'));
    expect(codeOf(() => addHead(C, 'PT'))).toBe('country_missing');
  });
});

describe('types of overhead contact line', () => {
  it('a new one goes where it is asked, with a free name in its country and without values, which are flagged', () => {
    const c = addLine(C, 'ES', 1, 'A');
    expect(names(c)).toEqual(['A', 'A 2', 'B']);
    expect(collectionProblems(c)).toEqual(VALUE_IDS.map((id) => ({ code: 'value_unwritten', country: 'ES', cell: lineCell(1, id) })));
    expect(names(addLine(C, 'FR', 1, 'B'), 'FR')).toEqual(['A', 'B']);
  });

  it('a copy goes right after the original, with its values, and all can be removed', () => {
    const c = duplicateLine(C, 'ES', 0);
    expect(names(c)).toEqual(['A', 'A 2', 'B']);
    expect(of(c).overhead_lines[1]!.fs).toEqual(of(C).overhead_lines[0]!.fs);
    expect(names(removeLine(removeLine(C, 'ES', 0), 'ES', 0))).toEqual([]);
    expect(codeOf(() => removeLine(C, 'ES', 2))).toBe('line_missing');
  });

  it('a name is not empty nor repeated within its country', () => {
    expect(names(renameLine(C, 'ES', 1, ' C '))).toEqual(['A', 'C']);
    expect(codeOf(() => renameLine(C, 'ES', 1, ' '))).toBe('line_without_name');
    expect(codeOf(() => renameLine(C, 'ES', 1, 'A'))).toBe('line_repeated');
    expect(names(renameLine(C, 'FR', 0, 'B'), 'FR')).toEqual(['B']);
  });

  it('each value is written on its own: zero or positive', () => {
    const [before] = of(C).overhead_lines;
    for (const id of VALUE_IDS) {
      const [after] = of(writeValue(C, 'ES', 0, id, 0.5)).overhead_lines;
      expect(VALUE_IDS.filter((other) => valueOf(after!, other) !== valueOf(before!, other))).toEqual([id]);
      expect(valueOf(after!, id)).toBe(0.5);
    }
    expect(codeOf(() => writeValue(C, 'ES', 0, 'fws_fwa', 0))).toBe('no_error');
    expect(codeOf(() => writeValue(C, 'ES', 0, 'fws_fwa', -1))).toBe('negative_value');
    expect(codeOf(() => writeValue(C, 'ES', 0, 'fws_fwa', Number.NaN))).toBe('invalid_value');
  });
});

describe('pantograph heads', () => {
  it('they are added at the end, with the width unwritten and flagged until then, and removed one by one', () => {
    const c = addHead(C, 'ES');
    expect(widths(c)).toEqual([1.6, 1.95, null]);
    expect(collectionProblems(c)).toEqual([{ code: 'value_unwritten', country: 'ES', cell: headCell(2, 'width') }]);
    expect(widths(removeHead(c, 'ES', 0))).toEqual([1.95, null]);
    expect(codeOf(() => removeHead(C, 'ES', 2))).toBe('head_missing');
  });

  it('a width is positive and not repeated, and keeps the c_w of its head', () => {
    const c = writeHeadWidth(C, 'ES', 0, 2);
    expect([widths(c), horns(c)]).toEqual([[2, 1.95], [0.2, null]]);
    expect(codeOf(() => writeHeadWidth(C, 'ES', 0, 1.6))).toBe('no_error');
    expect(codeOf(() => writeHeadWidth(C, 'ES', 0, 1.95))).toBe('width_repeated');
    expect(codeOf(() => writeHeadWidth(C, 'ES', 0, 0))).toBe('non_positive_value');
    expect(codeOf(() => writeHeadWidth(C, 'ES', 0, Number.POSITIVE_INFINITY))).toBe('invalid_value');
    expect(codeOf(() => writeHeadWidth(C, 'ES', 2, 1))).toBe('head_missing');
  });

  it('c_w is zero or positive, can be repeated and can be missing, which is not a problem', () => {
    expect(horns(writeHornWidth(C, 'ES', 1, 0.2))).toEqual([0.2, 0.2]);
    const without = writeHornWidth(C, 'ES', 0, null);
    expect(horns(without)).toEqual([null, null]);
    expect(collectionProblems(without)).toEqual([]);
    expect(codeOf(() => writeHornWidth(C, 'ES', 0, -0.1))).toBe('negative_value');
    expect(codeOf(() => writeHornWidth(C, 'ES', 2, 0.1))).toBe('head_missing');
  });
});

describe('electrical clearances', () => {
  it('a new one takes the first system the country does not have, until it has them all', () => {
    const c = addClearance(C, 'ES');
    expect(clearances(c)[2]).toEqual({ system: 'ac_15kv_16_7hz', v0: null, running: null });
    expect(collectionProblems(c).map((p) => p.cell)).toEqual([clearanceCell(2, 'v0'), clearanceCell(2, 'running')]);
    const all = addClearance(c, 'ES');
    expect(new Set(clearances(all).map((x) => x.system))).toEqual(new Set(ELECTRIFICATION_SYSTEMS));
    expect(availableSystems(clearances(all), -1)).toEqual([]);
    expect(codeOf(() => addClearance(all, 'ES'))).toBe('no_more_systems');
  });

  it('the system is chosen among its own and those that are missing, and keeps the values', () => {
    expect(availableSystems(clearances(C), 0)).toEqual(['ac_15kv_16_7hz', 'dc_3kv', 'dc_1_5kv']);
    expect(clearances(chooseSystem(C, 'ES', 0, 'dc_1_5kv'))[0]).toEqual({ system: 'dc_1_5kv', v0: 0.15, running: 0.05 });
    expect(codeOf(() => chooseSystem(C, 'ES', 0, 'ac_25kv_50hz'))).toBe('system_repeated');
  });

  it('M_elec is zero or positive, for each situation, and a system can be removed', () => {
    expect(clearances(writeClearance(C, 'ES', 1, 'running', 0.2))[1]).toEqual({ system: 'ac_25kv_50hz', v0: 0.27, running: 0.2 });
    expect(codeOf(() => writeClearance(C, 'ES', 1, 'v0', -0.1))).toBe('negative_value');
    expect(clearances(removeClearance(C, 'ES', 0)).map((x) => x.system)).toEqual(['ac_25kv_50hz']);
    expect(codeOf(() => removeClearance(C, 'ES', 2))).toBe('clearance_missing');
  });
});

describe('what new projects start with', () => {
  const line = (c: OverheadCollection, country = 'ES') => defaultLine(of(c, country))?.name;
  const system = (c: OverheadCollection, country = 'ES') => defaultClearance(of(c, country))?.system;

  it('the default collection starts with C-350, 25 kV 50 Hz, the head of 1,95 m and the wire at 5,3 m', () => {
    expect(system(DEFAULT)).toBe('ac_25kv_50hz');
    expect(line(DEFAULT)).toBe('C-350');
    expect(of(DEFAULT).default_contact_wire_height).toBe(5.3);
    expect(widestHead(of(DEFAULT))?.width).toBe(1.95);
  });

  it('it is the chosen one or, if none is, the first; nothing if there are none', () => {
    expect([line(C), system(C)]).toEqual(['B', 'ac_25kv_50hz']);
    expect([line(chooseDefaultLine(C, 'ES', 0)), system(chooseDefaultSystem(C, 'ES', 0))]).toEqual(['A', 'dc_3kv']);
    expect([line(C, 'FR'), system(C, 'FR'), widestHead(of(C, 'FR'))]).toEqual(['A', undefined, null]);
    expect(codeOf(() => chooseDefaultLine(C, 'ES', 2))).toBe('line_missing');
    expect(codeOf(() => chooseDefaultSystem(C, 'ES', 2))).toBe('clearance_missing');
  });

  it('it is still the default one after renaming it or changing its system, and none is after removing it', () => {
    expect(line(renameLine(C, 'ES', 1, 'Z'))).toBe('Z');
    expect(of(renameLine(C, 'ES', 0, 'Z')).default_overhead_line).toBe('B');
    expect(system(chooseSystem(C, 'ES', 1, 'dc_1_5kv'))).toBe('dc_1_5kv');
    expect(of(removeLine(C, 'ES', 1)).default_overhead_line).toBeNull();
    expect(of(removeClearance(C, 'ES', 1)).default_system).toBeNull();
    expect(of(removeLine(C, 'ES', 0)).default_overhead_line).toBe('B');
  });

  it('the height of the contact wire is positive or, without a value, unwritten, which is not a problem', () => {
    expect(of(writeDefaultWireHeight(C, 'ES', 5.5)).default_contact_wire_height).toBe(5.5);
    expect(of(writeDefaultWireHeight(C, 'ES', null)).default_contact_wire_height).toBeNull();
    expect(collectionProblems(writeDefaultWireHeight(C, 'ES', null))).toEqual(collectionProblems(C));
    expect(codeOf(() => writeDefaultWireHeight(C, 'ES', 0))).toBe('non_positive_value');
    expect(codeOf(() => writeDefaultWireHeight(C, 'ES', Number.NaN))).toBe('invalid_value');
    const wrong = { ...C, countries: C.countries.map((d) => ({ ...d, default_contact_wire_height: d.country === 'ES' ? -1 : null })) };
    expect(collectionProblems(wrong)).toContainEqual({ code: 'non_positive_value', country: 'ES', cell: WIRE_HEIGHT_CELL });
  });

  it('the widest head does not depend on the order, and one not written yet does not count', () => {
    expect(widestHead(of(addHead(writeHeadWidth(C, 'ES', 0, 2.1), 'ES')))?.width).toBe(2.1);
  });
});

describe('file of overhead contact line data', () => {
  const changed = (change: (j: any) => void) => {
    const j = JSON.parse(serializeOverheadCollection(C));
    change(j);
    return readOverheadCollection(JSON.stringify(j));
  };

  it('it is saved and read again the same, also empty or half written', () => {
    for (const c of [C, addClearance(addHead(addLine(C, 'FR', 0, 'X'), 'FR'), 'FR'), addCountry(C, 'IT'), { ...C, countries: [] }]) expect(readOverheadCollection(serializeOverheadCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('missing values, unknown keys and wrong types are rejected with their path', () => {
    const shape = (jsonPath: string) => ({ ok: false, errors: [{ code: 'invalid_shape', jsonPath }] });
    expect(changed((j) => delete j.countries[0].overhead_lines[0].fs.support.v0)).toMatchObject(shape('$.countries[0].overhead_lines[0].fs.support.v0'));
    expect(changed((j) => (j.countries[0].overhead_lines[1].vmax = 160))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.countries[0].overhead_lines[1].vmax' }] });
    expect(changed((j) => (j.countries[0].pantograph_heads[1].width = '1.6'))).toMatchObject(shape('$.countries[0].pantograph_heads[1].width'));
    expect(changed((j) => delete j.countries[1].pantograph_heads)).toMatchObject(shape('$.countries[1].pantograph_heads'));
    expect(changed((j) => delete j.countries[0].pantograph_heads[0].insulated_horn_width)).toMatchObject(shape('$.countries[0].pantograph_heads[0].insulated_horn_width'));
    expect(changed((j) => (j.countries[0].electrical_clearances[1].system = 'dc_750v'))).toMatchObject(shape('$.countries[0].electrical_clearances[1].system'));
    expect(changed((j) => delete j.countries[0].electrical_clearances[1].running)).toMatchObject(shape('$.countries[0].electrical_clearances[1].running'));
    expect(changed((j) => delete j.countries[0].default_contact_wire_height)).toMatchObject(shape('$.countries[0].default_contact_wire_height'));
    expect(changed((j) => delete j.countries[0].default_overhead_line)).toMatchObject(shape('$.countries[0].default_overhead_line'));
    expect(changed((j) => (j.countries[0].default_system = 'dc_750v'))).toMatchObject(shape('$.countries[0].default_system'));
    expect(readOverheadCollection('{"schema_version":3,"gauges":[]}')).toEqual({ ok: false, errors: [{ code: 'not_recognised' }] });
  });

  it('a country is a known code and goes once', () => {
    for (const country of ['Spain', 'es', 3]) expect(changed((j) => (j.countries[1].country = country))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.countries[1].country', expected: 'country' }] });
    expect(changed((j) => (j.countries[1].country = 'ES'))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.countries[1].country', expected: 'country_once' }] });
  });

  it('what a file can bring and editing does not allow is flagged on its cell', () => {
    const problems = (change: (j: any) => void) => {
      const r = changed((j) => change(j.countries[0]));
      return r.ok && collectionProblems(r.collection).map((p) => [p.code, p.cell]);
    };
    expect(problems((d) => (d.overhead_lines[1].name = 'A'))).toEqual([['line_repeated', lineCell(0, 'name')], ['line_repeated', lineCell(1, 'name')]]);
    expect(problems((d) => (d.overhead_lines[1].name = ' '))).toEqual([['line_without_name', lineCell(1, 'name')]]);
    expect(problems((d) => (d.overhead_lines[1].fws_fwa = -1))).toEqual([['negative_value', lineCell(1, 'fws_fwa')]]);
    expect(problems((d) => (d.pantograph_heads = [1.6, 0, 1.6].map((width) => ({ width, insulated_horn_width: width - 1 }))))).toEqual([
      ['width_repeated', headCell(0, 'width')], ['non_positive_value', headCell(1, 'width')], ['negative_value', headCell(1, 'horn')], ['width_repeated', headCell(2, 'width')],
    ]);
    expect(problems((d) => (d.electrical_clearances[1].system = 'dc_3kv'))).toEqual([['system_repeated', clearanceCell(0, 'system')], ['system_repeated', clearanceCell(1, 'system')]]);
  });

  it('the double extension is added when saving', () => {
    expect(withOverheadExtension('C:\\a\\adif')).toBe('C:\\a\\adif.overhead.json');
    expect(withOverheadExtension('C:\\a\\adif.json')).toBe('C:\\a\\adif.overhead.json');
  });
});

describe('texts of the overhead contact lines', () => {
  it('each problem and edit code has a text', () => {
    const codes = (file: string, type: string) => [...new RegExp(`export type ${type} =([^;]*);`).exec(readFileSync(new URL(`../src/core/overhead/${file}`, import.meta.url), 'utf8'))![1]!.matchAll(/'(\w+)'/g)].map((m) => m[1]!).sort();
    expect(Object.keys(TRANSLATIONS.en.overheadEdit).sort()).toEqual(codes('edit.ts', 'EditCode'));
    expect(Object.keys(TRANSLATIONS.en.overheadProblems).sort()).toEqual(codes('validation.ts', 'ProblemCode'));
    expect(Object.keys(TRANSLATIONS.en.overhead.systems).sort()).toEqual([...ELECTRIFICATION_SYSTEMS].sort());
  });
});
