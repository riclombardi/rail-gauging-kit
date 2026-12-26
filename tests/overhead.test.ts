import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../src/core/overhead/countries';
import { addLine, changeCountry, duplicateLine, OverheadEditError, removeLine, renameLine, writeValue } from '../src/core/overhead/edit';
import { readOverheadCollection, serializeOverheadCollection, withOverheadExtension } from '../src/core/overhead/file';
import { VALUE_IDS, valueOf, type OverheadCollection } from '../src/core/overhead/model';
import { collectionProblems } from '../src/core/overhead/validation';
import { TRANSLATIONS } from '../src/web/i18n/i18n';

const TEXT = readFileSync(new URL('../DefaultData/default.overhead.json', import.meta.url), 'utf8');
const reading = readOverheadCollection(TEXT);
if (!reading.ok) throw new Error(JSON.stringify(reading.errors));
const DEFAULT = reading.collection;

/** Two lines of Spain and one of France. */
const line = (country: string, name: string, base: number) => ({ country, name, fs: { midspan: { vmax: base, v0: base + 1 }, support: { vmax: base + 2, v0: base + 3 } }, fws_fwa: base + 4 });
const C: OverheadCollection = { schema_version: DEFAULT.schema_version, overhead_lines: [line('ES', 'A', 10), line('ES', 'B', 20), line('FR', 'A', 30)] };

const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof OverheadEditError) return e.code;
    throw e;
  }
  return 'no_error';
};
const names = (c: OverheadCollection) => c.overhead_lines.map((l) => `${l.country} ${l.name}`);

describe('default collection of overhead contact lines', () => {
  it('has the six types of Spain, with f_s at midspan and support (V_max, V = 0) and f_ws + f_wa', () => {
    expect(DEFAULT.overhead_lines.map((l) => [l.country, l.name, ...VALUE_IDS.map((id) => valueOf(l, id))])).toEqual([
      ['ES', 'CA-160', 195, 78, 96, 39, 70],
      ['ES', 'CAU-220', 152, 46, 76, 23, 70],
      ['ES', 'CA-220', 148, 45, 100, 30, 70],
      ['ES', 'SICAT 1.0', 154, 40, 140, 36, 70],
      ['ES', 'C-350', 162, 41, 133, 35, 70],
      ['ES', 'Rígida', 15, 15, 15, 15, 70],
    ]);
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
});

describe('edits of the overhead contact lines', () => {
  it('a new line goes where it is asked, with a free name in its country and without values, which are flagged', () => {
    const c = addLine(C, 1, 'ES', 'A');
    expect(names(c)).toEqual(['ES A', 'ES A 2', 'ES B', 'FR A']);
    expect(collectionProblems(c)).toEqual(VALUE_IDS.map((cell) => ({ code: 'value_unwritten', line: 1, cell })));
    expect(names(addLine(C, 3, 'PT', 'A')).at(-1)).toBe('PT A');
    expect(codeOf(() => addLine(C, 0, 'XX', 'A'))).toBe('unknown_country');
    expect(C.overhead_lines).toHaveLength(3);
  });

  it('a copy goes right after the original, with its values', () => {
    const c = duplicateLine(C, 0);
    expect(names(c)).toEqual(['ES A', 'ES A 2', 'ES B', 'FR A']);
    expect(c.overhead_lines[1]!.fs).toEqual(C.overhead_lines[0]!.fs);
    expect(c.overhead_lines[1]!.fs).not.toBe(C.overhead_lines[0]!.fs);
  });

  it('all can be removed', () => {
    expect(names(removeLine(C, 1))).toEqual(['ES A', 'FR A']);
    expect(removeLine(removeLine(removeLine(C, 0), 0), 0).overhead_lines).toEqual([]);
    expect(codeOf(() => removeLine(C, 3))).toBe('line_missing');
  });

  it('a name is not empty nor repeated within its country, also when changing the country', () => {
    expect(names(renameLine(C, 1, ' C '))).toEqual(['ES A', 'ES C', 'FR A']);
    expect(codeOf(() => renameLine(C, 1, ' '))).toBe('line_without_name');
    expect(codeOf(() => renameLine(C, 1, 'A'))).toBe('line_repeated');
    expect(names(renameLine(C, 2, 'B'))).toEqual(['ES A', 'ES B', 'FR B']);
    expect(names(changeCountry(C, 1, 'FR'))).toEqual(['ES A', 'FR B', 'FR A']);
    expect(codeOf(() => changeCountry(C, 0, 'FR'))).toBe('line_repeated');
    expect(codeOf(() => changeCountry(C, 0, 'es'))).toBe('unknown_country');
  });

  it('each value is written on its own: zero or positive', () => {
    for (const id of VALUE_IDS) {
      const c = writeValue(C, 0, id, 0.5);
      expect(VALUE_IDS.filter((other) => valueOf(c.overhead_lines[0]!, other) !== valueOf(C.overhead_lines[0]!, other))).toEqual([id]);
      expect(valueOf(c.overhead_lines[0]!, id)).toBe(0.5);
    }
    expect(codeOf(() => writeValue(C, 0, 'fws_fwa', 0))).toBe('no_error');
    expect(codeOf(() => writeValue(C, 0, 'fws_fwa', -1))).toBe('negative_value');
    expect(codeOf(() => writeValue(C, 0, 'fws_fwa', Number.NaN))).toBe('invalid_value');
  });
});

describe('file of overhead contact lines', () => {
  const changed = (change: (j: any) => void) => {
    const j = JSON.parse(serializeOverheadCollection(C));
    change(j);
    return readOverheadCollection(JSON.stringify(j));
  };

  it('it is saved and read again the same, also empty or half written', () => {
    for (const c of [C, addLine(C, 0, 'IT', 'X'), { ...C, overhead_lines: [] }]) expect(readOverheadCollection(serializeOverheadCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('missing values, unknown keys and wrong types are rejected with their path', () => {
    expect(changed((j) => delete j.overhead_lines[0].fs.support.v0)).toMatchObject({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.overhead_lines[0].fs.support.v0' }] });
    expect(changed((j) => (j.overhead_lines[1].vmax = 160))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.overhead_lines[1].vmax' }] });
    expect(changed((j) => (j.overhead_lines[1].fws_fwa = '70'))).toMatchObject({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.overhead_lines[1].fws_fwa' }] });
    expect(readOverheadCollection('{"schema_version":3,"gauges":[]}')).toEqual({ ok: false, errors: [{ code: 'not_recognised' }] });
  });

  it('what a file can bring and editing does not allow is flagged on its cell', () => {
    const problems = (change: (j: any) => void) => {
      const r = changed(change);
      return r.ok && collectionProblems(r.collection);
    };
    expect(problems((j) => (j.overhead_lines[1].name = 'A'))).toEqual([{ code: 'line_repeated', line: 0, cell: 'name' }, { code: 'line_repeated', line: 1, cell: 'name' }]);
    expect(problems((j) => (j.overhead_lines[1].name = ' '))).toEqual([{ code: 'line_without_name', line: 1, cell: 'name' }]);
    expect(problems((j) => (j.overhead_lines[1].country = 'Spain'))).toEqual([{ code: 'unknown_country', line: 1, cell: 'country' }]);
    expect(problems((j) => (j.overhead_lines[1].fws_fwa = -1))).toEqual([{ code: 'negative_value', line: 1, cell: 'fws_fwa' }]);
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
  });
});
