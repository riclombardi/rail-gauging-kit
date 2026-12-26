// File of a collection of overhead contact line data: JSON with `schema_version` and its countries. Like the other libraries, reading checks the shape,
// rejects unknown keys and gives each error with its path; the content problems are given by `validation.ts`, so that a half-finished collection can be
// opened.
import { openFormat, withExtension, Reader, type FileError } from '../jsonFile';
import { isCountry } from './countries';
import {
  CLEARANCE_SITUATIONS, ELECTRIFICATION_SYSTEMS, POSITIONS, SCHEMA_VERSION, SPEEDS,
  type CountryData, type ElectricalClearance, type ElectrificationSystem, type Metres, type OverheadCollection, type OverheadLine, type PantographHead, type Uplift,
} from './model';

export type OverheadReading = { ok: true; collection: OverheadCollection } | { ok: false; errors: FileError[] };

/** A number or null, which is a value not written yet. If it is neither, the error is noted down in the reader. */
const readValue = (l: Reader, x: unknown, jsonPath: string): Metres => (x === null ? null : l.num(x, jsonPath));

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

export function readLine(l: Reader, x: unknown, jsonPath: string): OverheadLine | null {
  const o = l.object(x, jsonPath, ['name', 'fs', 'fws_fwa']);
  if (!o) return null;
  const name = l.text(o.name, `${jsonPath}.name`);
  const fs = readUplift(l, o.fs, `${jsonPath}.fs`);
  const fws_fwa = readValue(l, o.fws_fwa, `${jsonPath}.fws_fwa`);
  return name !== null && fs ? { name, fs, fws_fwa } : null;
}

export function readHead(l: Reader, x: unknown, jsonPath: string): PantographHead | null {
  const o = l.object(x, jsonPath, ['width', 'insulated_horn_width']);
  return o && { width: readValue(l, o.width, `${jsonPath}.width`), insulated_horn_width: readValue(l, o.insulated_horn_width, `${jsonPath}.insulated_horn_width`) };
}

function readSystem(l: Reader, x: unknown, jsonPath: string): ElectrificationSystem | null {
  return ELECTRIFICATION_SYSTEMS.find((s) => s === x) ?? l.shape(jsonPath, ELECTRIFICATION_SYSTEMS.map((s) => `"${s}"`).join(', '));
}

export function readClearance(l: Reader, x: unknown, jsonPath: string): ElectricalClearance | null {
  const o = l.object(x, jsonPath, ['system', ...CLEARANCE_SITUATIONS]);
  if (!o) return null;
  const system = readSystem(l, o.system, `${jsonPath}.system`);
  const v0 = readValue(l, o.v0, `${jsonPath}.v0`);
  const running = readValue(l, o.running, `${jsonPath}.running`);
  return system && { system, v0, running };
}

function readCountry(l: Reader, x: unknown, jsonPath: string): CountryData | null {
  const o = l.object(x, jsonPath, ['country', 'overhead_lines', 'pantograph_heads', 'electrical_clearances', 'default_overhead_line', 'default_system', 'default_contact_wire_height']);
  if (!o) return null;
  const country = typeof o.country === 'string' && isCountry(o.country) ? o.country : l.shape(`${jsonPath}.country`, 'country');
  const lines = l.list(o.overhead_lines, `${jsonPath}.overhead_lines`, (e, r) => readLine(l, e, r));
  const heads = l.list(o.pantograph_heads, `${jsonPath}.pantograph_heads`, (e, r) => readHead(l, e, r));
  const clearances = l.list(o.electrical_clearances, `${jsonPath}.electrical_clearances`, (e, r) => readClearance(l, e, r));
  const line = o.default_overhead_line === null ? null : l.text(o.default_overhead_line, `${jsonPath}.default_overhead_line`);
  const system = o.default_system === null ? null : readSystem(l, o.default_system, `${jsonPath}.default_system`);
  const height = readValue(l, o.default_contact_wire_height, `${jsonPath}.default_contact_wire_height`);
  return country !== null && lines && heads && clearances ? {
    country, overhead_lines: lines, pantograph_heads: heads, electrical_clearances: clearances,
    default_overhead_line: line, default_system: system, default_contact_wire_height: height,
  } : null;
}

/** Each country goes once: the interface only shows one with each code. */
function requireDifferentCountries(l: Reader, countries: readonly CountryData[]): void {
  countries.forEach((d, i) => {
    if (countries.findIndex((other) => other.country === d.country) < i) l.shape(`$.countries[${i}].country`, 'country_once');
  });
}

export function readOverheadCollection(text: string): OverheadReading {
  const file = openFormat(text, SCHEMA_VERSION, 'countries');
  if (!file.ok) return file;
  const l = new Reader();
  const o = l.object(file.contents, '$', ['schema_version', 'countries']);
  const countries = o && l.list(o.countries, '$.countries', (e, r) => readCountry(l, e, r));
  if (countries) requireDifferentCountries(l, countries);
  return countries && l.errors.length === 0 ? { ok: true, collection: { schema_version: SCHEMA_VERSION, countries } } : { ok: false, errors: l.errors };
}

/** The file of a collection: readable JSON, with two-space indentation. */
export function serializeOverheadCollection(c: OverheadCollection): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** Double extension of the collections of overhead contact line data. */
export const OVERHEAD_EXTENSION = 'overhead.json';

/** Save path with the `.overhead.json` double extension (see `withExtension`). */
export function withOverheadExtension(filePath: string): string {
  return withExtension(filePath, OVERHEAD_EXTENSION);
}
