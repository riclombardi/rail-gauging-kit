// Edits of a collection of overhead contact line data (SPEC.md, section 6). Each one returns a new collection without touching the old one, so the undo
// history only stores collections. Except those of the countries themselves, they act on the data of one country. Errors are codes, which the interface
// translates.
import { isCountry } from './countries';
import {
  countryData, ELECTRIFICATION_SYSTEMS, upliftOf, type ClearanceSituation, type CountryData, type ElectricalClearance, type ElectrificationSystem, type OverheadCollection, type OverheadLine, type PantographHead, type ValueId,
} from './model';

export type EditCode =
  | 'country_missing'
  | 'country_repeated'
  | 'unknown_country'
  | 'line_missing'
  | 'line_without_name'
  | 'line_repeated'
  | 'head_missing'
  | 'width_repeated'
  | 'clearance_missing'
  | 'system_repeated'
  | 'no_more_systems'
  | 'invalid_value'
  | 'negative_value'
  | 'non_positive_value';

export class OverheadEditError extends Error {
  constructor(
    readonly code: EditCode,
    readonly detail?: string,
  ) {
    super(detail === undefined ? code : `${code}: ${detail}`);
  }
}

// --- Lists ---

const insertedAt = <T>(list: readonly T[], i: number, x: T): T[] => [...list.slice(0, i), x, ...list.slice(i)];
const replacedAt = <T>(list: readonly T[], i: number, x: T): T[] => list.map((old, k) => (k === i ? x : old));
const without = <T>(list: readonly T[], i: number): T[] => list.filter((_, k) => k !== i);

function elementAt<T>(list: readonly T[], i: number, code: EditCode): T {
  if (i < 0 || i >= list.length) throw new OverheadEditError(code, String(i));
  return list[i]!;
}

// --- Countries ---

/** Applies a change to the data of a country. */
function changeCountry(c: OverheadCollection, country: string, change: (d: CountryData) => CountryData): OverheadCollection {
  const data = countryData(c, country);
  if (!data) throw new OverheadEditError('country_missing', country);
  const fresh = change(data);
  return { ...c, countries: c.countries.map((d) => (d === data ? fresh : d)) };
}

/** Adds a country at the end, without data. */
export function addCountry(c: OverheadCollection, country: string): OverheadCollection {
  if (!isCountry(country)) throw new OverheadEditError('unknown_country', country);
  if (countryData(c, country)) throw new OverheadEditError('country_repeated', country);
  return { ...c, countries: [...c.countries, { country, overhead_lines: [], pantograph_heads: [], electrical_clearances: [], default_overhead_line: null, default_system: null, default_contact_wire_height: null }] };
}

/** Removes a country with all its data. */
export function removeCountry(c: OverheadCollection, country: string): OverheadCollection {
  if (!countryData(c, country)) throw new OverheadEditError('country_missing', country);
  return { ...c, countries: c.countries.filter((d) => d.country !== country) };
}

// --- Types of overhead contact line ---

const changeLines = (c: OverheadCollection, country: string, change: (lines: OverheadLine[]) => OverheadLine[]) =>
  changeCountry(c, country, (d) => ({ ...d, overhead_lines: change(d.overhead_lines) }));

const changeLine = (c: OverheadCollection, country: string, i: number, change: (line: OverheadLine) => OverheadLine) =>
  changeLines(c, country, (lines) => replacedAt(lines, i, change(elementAt(lines, i, 'line_missing'))));

const busy = (lines: readonly OverheadLine[], name: string, except: number) => lines.some((line, k) => k !== except && line.name.trim() === name);

function freeName(lines: readonly OverheadLine[], base: string): string {
  if (!busy(lines, base, -1)) return base;
  let n = 2;
  while (busy(lines, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Inserts at position `i` a new line, without values: the person writes them, and the validation flags them until then. */
export function addLine(c: OverheadCollection, country: string, i: number, name: string): OverheadCollection {
  const empty = () => ({ vmax: null, v0: null });
  return changeLines(c, country, (lines) => insertedAt(lines, i, { name: freeName(lines, name), fs: { midspan: empty(), support: empty() }, fws_fwa: null }));
}

/** Adds, right after line `i`, a copy of it with another name. */
export function duplicateLine(c: OverheadCollection, country: string, i: number): OverheadCollection {
  return changeLines(c, country, (lines) => {
    const original = elementAt(lines, i, 'line_missing');
    return insertedAt(lines, i + 1, { ...structuredClone(original), name: freeName(lines, original.name.trim()) });
  });
}

/** Removes a line. If it was the default one, none is chosen. */
export function removeLine(c: OverheadCollection, country: string, i: number): OverheadCollection {
  return changeCountry(c, country, (d) => {
    const { name } = elementAt(d.overhead_lines, i, 'line_missing');
    return { ...d, overhead_lines: without(d.overhead_lines, i), default_overhead_line: d.default_overhead_line === name ? null : d.default_overhead_line };
  });
}

/** Renames a line; if it is the default one, it still is. */
export function renameLine(c: OverheadCollection, country: string, i: number, name: string): OverheadCollection {
  const clean = name.trim();
  if (clean === '') throw new OverheadEditError('line_without_name');
  return changeCountry(c, country, (d) => {
    const old = elementAt(d.overhead_lines, i, 'line_missing');
    if (busy(d.overhead_lines, clean, i)) throw new OverheadEditError('line_repeated', clean);
    return { ...d, overhead_lines: replacedAt(d.overhead_lines, i, { ...old, name: clean }), default_overhead_line: d.default_overhead_line === old.name ? clean : d.default_overhead_line };
  });
}

/** New projects start with this line. */
export function chooseDefaultLine(c: OverheadCollection, country: string, i: number): OverheadCollection {
  return changeCountry(c, country, (d) => ({ ...d, default_overhead_line: elementAt(d.overhead_lines, i, 'line_missing').name }));
}

function requireNotNegative(value: number): void {
  if (!Number.isFinite(value)) throw new OverheadEditError('invalid_value');
  if (value < 0) throw new OverheadEditError('negative_value');
}

/** Writes a value of a line, in metres: zero or positive. */
export function writeValue(c: OverheadCollection, country: string, i: number, id: ValueId, value: number): OverheadCollection {
  requireNotNegative(value);
  return changeLine(c, country, i, (line) => {
    if (id === 'fws_fwa') return { ...line, fws_fwa: value };
    const [position, speed] = upliftOf(id);
    return { ...line, fs: { ...line.fs, [position]: { ...line.fs[position], [speed]: value } } };
  });
}

// --- Contact wire ---

/** Writes the height of the contact wire the sections start with, in metres: positive, or null to leave it unwritten. */
export function writeDefaultWireHeight(c: OverheadCollection, country: string, value: number | null): OverheadCollection {
  if (value !== null && !Number.isFinite(value)) throw new OverheadEditError('invalid_value');
  if (value !== null && value <= 0) throw new OverheadEditError('non_positive_value');
  return changeCountry(c, country, (d) => ({ ...d, default_contact_wire_height: value }));
}

// --- Pantograph heads ---

const changeHeads = (c: OverheadCollection, country: string, change: (heads: PantographHead[]) => PantographHead[]) =>
  changeCountry(c, country, (d) => ({ ...d, pantograph_heads: change(d.pantograph_heads) }));

/** Adds at the end a pantograph head, whose width the person writes afterwards. */
export function addHead(c: OverheadCollection, country: string): OverheadCollection {
  return changeHeads(c, country, (heads) => [...heads, { width: null, insulated_horn_width: null }]);
}

export function removeHead(c: OverheadCollection, country: string, i: number): OverheadCollection {
  return changeHeads(c, country, (heads) => {
    elementAt(heads, i, 'head_missing');
    return without(heads, i);
  });
}

/** Writes the width of a head, in metres: positive and not repeated. */
export function writeHeadWidth(c: OverheadCollection, country: string, i: number, value: number): OverheadCollection {
  if (!Number.isFinite(value)) throw new OverheadEditError('invalid_value');
  if (value <= 0) throw new OverheadEditError('non_positive_value');
  return changeHeads(c, country, (heads) => {
    const head = elementAt(heads, i, 'head_missing');
    if (heads.some((other, k) => k !== i && other.width === value)) throw new OverheadEditError('width_repeated');
    return replacedAt(heads, i, { ...head, width: value });
  });
}

/** Writes c_w, the width of the insulated horns of a head, in metres: zero or positive, or null if it is not known. */
export function writeHornWidth(c: OverheadCollection, country: string, i: number, value: number | null): OverheadCollection {
  if (value !== null) requireNotNegative(value);
  return changeHeads(c, country, (heads) => replacedAt(heads, i, { ...elementAt(heads, i, 'head_missing'), insulated_horn_width: value }));
}

// --- Electrical clearances ---

const changeClearances = (c: OverheadCollection, country: string, change: (clearances: ElectricalClearance[]) => ElectricalClearance[]) =>
  changeCountry(c, country, (d) => ({ ...d, electrical_clearances: change(d.electrical_clearances) }));

const changeClearance = (c: OverheadCollection, country: string, i: number, change: (x: ElectricalClearance) => ElectricalClearance) =>
  changeClearances(c, country, (list) => replacedAt(list, i, change(elementAt(list, i, 'clearance_missing'))));

/** The systems that clearance `i` can have: its own and those the country does not have yet. With -1, only the latter. */
export function availableSystems(clearances: readonly ElectricalClearance[], i: number): ElectrificationSystem[] {
  return ELECTRIFICATION_SYSTEMS.filter((system) => !clearances.some((x, k) => k !== i && x.system === system));
}

/** Adds at the end the first system the country does not have, without values. */
export function addClearance(c: OverheadCollection, country: string): OverheadCollection {
  return changeClearances(c, country, (list) => {
    const [system] = availableSystems(list, -1);
    if (!system) throw new OverheadEditError('no_more_systems');
    return [...list, { system, v0: null, running: null }];
  });
}

/** Removes a system. If it was the default one, none is chosen. */
export function removeClearance(c: OverheadCollection, country: string, i: number): OverheadCollection {
  return changeCountry(c, country, (d) => {
    const { system } = elementAt(d.electrical_clearances, i, 'clearance_missing');
    return { ...d, electrical_clearances: without(d.electrical_clearances, i), default_system: d.default_system === system ? null : d.default_system };
  });
}

/** Changes the system of a row; if it is the default one, it still is. */
export function chooseSystem(c: OverheadCollection, country: string, i: number, system: ElectrificationSystem): OverheadCollection {
  return changeCountry(c, country, (d) => {
    if (!availableSystems(d.electrical_clearances, i).includes(system)) throw new OverheadEditError('system_repeated');
    const old = elementAt(d.electrical_clearances, i, 'clearance_missing');
    return { ...d, electrical_clearances: replacedAt(d.electrical_clearances, i, { ...old, system }), default_system: d.default_system === old.system ? system : d.default_system };
  });
}

/** New projects start with this system. */
export function chooseDefaultSystem(c: OverheadCollection, country: string, i: number): OverheadCollection {
  return changeCountry(c, country, (d) => ({ ...d, default_system: elementAt(d.electrical_clearances, i, 'clearance_missing').system }));
}

/** Writes M_elec with the vehicle stopped or running, in metres: zero or positive. */
export function writeClearance(c: OverheadCollection, country: string, i: number, situation: ClearanceSituation, value: number): OverheadCollection {
  requireNotNegative(value);
  return changeClearance(c, country, i, (x) => ({ ...x, [situation]: value }));
}
