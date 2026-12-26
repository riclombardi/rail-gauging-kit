// Edits of a collection of overhead contact lines (SPEC.md, section 6). Each one returns a new collection without touching the old one, so the undo
// history only stores collections. Errors are codes, which the interface translates.
import { isCountry } from './countries';
import type { OverheadCollection, OverheadLine, ValueId } from './model';

export type EditCode = 'line_missing' | 'line_without_name' | 'line_repeated' | 'unknown_country' | 'invalid_value' | 'negative_value';

export class OverheadEditError extends Error {
  constructor(
    readonly code: EditCode,
    readonly detail?: string,
  ) {
    super(detail === undefined ? code : `${code}: ${detail}`);
  }
}

function lineAt(c: OverheadCollection, i: number): OverheadLine {
  const line = c.overhead_lines[i];
  if (!line) throw new OverheadEditError('line_missing', String(i));
  return line;
}

function changeLine(c: OverheadCollection, i: number, change: (line: OverheadLine) => OverheadLine): OverheadCollection {
  const fresh = change(lineAt(c, i));
  return { ...c, overhead_lines: c.overhead_lines.map((line, k) => (k === i ? fresh : line)) };
}

const insertAt = (c: OverheadCollection, i: number, line: OverheadLine): OverheadCollection => ({ ...c, overhead_lines: [...c.overhead_lines.slice(0, i), line, ...c.overhead_lines.slice(i)] });

/** Is there another line with that name in the same country? The same name can exist in two countries. */
const busy = (c: OverheadCollection, country: string, name: string, except: number) => c.overhead_lines.some((line, k) => k !== except && line.country === country && line.name.trim() === name);

function freeName(c: OverheadCollection, country: string, base: string): string {
  if (!busy(c, country, base, -1)) return base;
  let n = 2;
  while (busy(c, country, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Inserts at position `i` a new line, without values: the person writes them, and the validation flags them until then. */
export function addLine(c: OverheadCollection, i: number, country: string, name: string): OverheadCollection {
  if (!isCountry(country)) throw new OverheadEditError('unknown_country', country);
  const empty = () => ({ vmax: null, v0: null });
  return insertAt(c, i, { country, name: freeName(c, country, name), fs: { midspan: empty(), support: empty() }, fws_fwa: null });
}

/** Adds, right after line `i`, a copy of it with another name. */
export function duplicateLine(c: OverheadCollection, i: number): OverheadCollection {
  const original = lineAt(c, i);
  return insertAt(c, i + 1, { ...structuredClone(original), name: freeName(c, original.country, original.name.trim()) });
}

export function removeLine(c: OverheadCollection, i: number): OverheadCollection {
  lineAt(c, i);
  return { ...c, overhead_lines: c.overhead_lines.filter((_, k) => k !== i) };
}

export function renameLine(c: OverheadCollection, i: number, name: string): OverheadCollection {
  const clean = name.trim();
  if (clean === '') throw new OverheadEditError('line_without_name');
  if (busy(c, lineAt(c, i).country, clean, i)) throw new OverheadEditError('line_repeated', clean);
  return changeLine(c, i, (line) => ({ ...line, name: clean }));
}

export function changeCountry(c: OverheadCollection, i: number, country: string): OverheadCollection {
  if (!isCountry(country)) throw new OverheadEditError('unknown_country', country);
  const name = lineAt(c, i).name.trim();
  if (busy(c, country, name, i)) throw new OverheadEditError('line_repeated', name);
  return changeLine(c, i, (line) => ({ ...line, country }));
}

/** Writes a value, in millimetres: zero or positive. */
export function writeValue(c: OverheadCollection, i: number, id: ValueId, value: number): OverheadCollection {
  if (!Number.isFinite(value)) throw new OverheadEditError('invalid_value');
  if (value < 0) throw new OverheadEditError('negative_value');
  return changeLine(c, i, (line) => {
    if (id === 'fws_fwa') return { ...line, fws_fwa: value };
    return { ...line, fs: { ...line.fs, [id.position]: { ...line.fs[id.position], [id.speed]: value } } };
  });
}
