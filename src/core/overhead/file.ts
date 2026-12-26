// File of a collection of overhead contact lines: JSON with `schema_version` and its lines. Like the other libraries, reading checks the shape, rejects
// unknown keys and gives each error with its path; the content problems are given by `validation.ts`, so that a half-finished collection can be opened.
import { openFormat, withExtension, Reader, type FileError } from '../jsonFile';
import { isCountry } from './countries';
import { POSITIONS, SCHEMA_VERSION, SPEEDS, type Millimetres, type OverheadCollection, type OverheadLine, type Uplift } from './model';

export type OverheadReading = { ok: true; collection: OverheadCollection } | { ok: false; errors: FileError[] };

/** A number or null, which is a value not written yet. If it is neither, the error is noted down in the reader. */
const readValue = (l: Reader, x: unknown, jsonPath: string): Millimetres => (x === null ? null : l.num(x, jsonPath));

function readAtPosition(l: Reader, x: unknown, jsonPath: string): Uplift['midspan'] | null {
  const o = l.object(x, jsonPath, SPEEDS);
  return o && { vmax: readValue(l, o.vmax, `${jsonPath}.vmax`), v0: readValue(l, o.v0, `${jsonPath}.v0`) };
}

function readUplift(l: Reader, x: unknown, jsonPath: string): Uplift | null {
  const o = l.object(x, jsonPath, POSITIONS);
  const midspan = o && readAtPosition(l, o.midspan, `${jsonPath}.midspan`);
  const support = o && readAtPosition(l, o.support, `${jsonPath}.support`);
  return midspan && support ? { midspan, support } : null;
}

function readLine(l: Reader, x: unknown, jsonPath: string): OverheadLine | null {
  const o = l.object(x, jsonPath, ['country', 'name', 'fs', 'fws_fwa']);
  if (!o) return null;
  const country = typeof o.country === 'string' && isCountry(o.country) ? o.country : l.shape(`${jsonPath}.country`, 'country');
  const name = l.text(o.name, `${jsonPath}.name`);
  const fs = readUplift(l, o.fs, `${jsonPath}.fs`);
  const fws_fwa = readValue(l, o.fws_fwa, `${jsonPath}.fws_fwa`);
  return country !== null && name !== null && fs ? { country, name, fs, fws_fwa } : null;
}

export function readOverheadCollection(text: string): OverheadReading {
  const file = openFormat(text, SCHEMA_VERSION, 'overhead_lines');
  if (!file.ok) return file;
  const l = new Reader();
  const o = l.object(file.contents, '$', ['schema_version', 'overhead_lines']);
  const lines = o && l.list(o.overhead_lines, '$.overhead_lines', (e, r) => readLine(l, e, r));
  return lines && l.errors.length === 0 ? { ok: true, collection: { schema_version: SCHEMA_VERSION, overhead_lines: lines } } : { ok: false, errors: l.errors };
}

/** The file of a collection: readable JSON, with two-space indentation. */
export function serializeOverheadCollection(c: OverheadCollection): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** Double extension of the collections of overhead contact lines. */
export const OVERHEAD_EXTENSION = 'overhead.json';

/** Save path with the `.overhead.json` double extension (see `withExtension`). */
export function withOverheadExtension(filePath: string): string {
  return withExtension(filePath, OVERHEAD_EXTENSION);
}
