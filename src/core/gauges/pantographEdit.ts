// Edits of the pantograph gauges of a collection and of which one each upper-parts gauge uses (SPEC.md, section 6). Like the other edits, they return a
// new collection without touching the old one and fail with a code from `GaugeEditError`.
import { compileFormula, type Value } from '../formula';
import { changeGauge, firstFreeName, GaugeEditError } from './edit';
import { PANTOGRAPH_DATA_IDS, type GaugeCollection, type PantographDatumId, type PantographGauge } from './model';
import { isSignedDatum, makePantograph, PANTOGRAPH_PROJECTION_VARIABLES } from './pantograph';

function pantographAt(c: GaugeCollection, k: number): PantographGauge {
  const p = c.pantographs[k];
  if (!p) throw new GaugeEditError('gauge_missing', String(k));
  return p;
}

function changePantographGauge(c: GaugeCollection, k: number, change: (p: PantographGauge) => PantographGauge): GaugeCollection {
  const fresh = change(pantographAt(c, k));
  return { ...c, pantographs: c.pantographs.map((p, j) => (j === k ? fresh : p)) };
}

const freePantographName = (c: GaugeCollection, base: string) => firstFreeName(base, (name) => c.pantographs.some((p) => p.name.trim() === name));

/** Adds a new pantograph gauge at the end, with everything at 0. */
export function addPantograph(c: GaugeCollection, name: string): GaugeCollection {
  return { ...c, pantographs: [...c.pantographs, makePantograph(freePantographName(c, name))] };
}

/** Adds, right after pantograph gauge `k`, a copy of it with another name. */
export function duplicatePantograph(c: GaugeCollection, k: number): GaugeCollection {
  const original = pantographAt(c, k);
  const copy: PantographGauge = { ...structuredClone(original), name: freePantographName(c, original.name.trim()) };
  return { ...c, pantographs: [...c.pantographs.slice(0, k + 1), copy, ...c.pantographs.slice(k + 1)] };
}

/** Removes pantograph gauge `k`. The gauges that used it keep its name, and the validation flags them. */
export function removePantograph(c: GaugeCollection, k: number): GaugeCollection {
  pantographAt(c, k);
  return { ...c, pantographs: c.pantographs.filter((_, j) => j !== k) };
}

/** Renames a pantograph gauge; the upper-parts gauges that use it start using the new name. */
export function renamePantograph(c: GaugeCollection, k: number, name: string): GaugeCollection {
  const clean = name.trim();
  if (clean === '') throw new GaugeEditError('gauge_without_name');
  if (c.pantographs.some((p, j) => j !== k && p.name.trim() === clean)) throw new GaugeEditError('gauge_repeated', clean);
  const old = pantographAt(c, k).name;
  const renamed = changePantographGauge(c, k, (p) => ({ ...p, name: clean }));
  return { ...renamed, gauges: c.gauges.map((g) => (g.pantograph === old ? { ...g, pantograph: clean } : g)) };
}

/** Writes a datum: a positive number, except the allowances A_bto and A_btu, which can have any sign. */
export function writePantographDatum(c: GaugeCollection, k: number, id: PantographDatumId, value: number): GaugeCollection {
  if (!PANTOGRAPH_DATA_IDS.includes(id)) throw new GaugeEditError('unknown_datum', id);
  if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  if (value <= 0 && !isSignedDatum(id)) throw new GaugeEditError('non_positive_datum', id);
  return changePantographGauge(c, k, (p) => ({ ...p, data: { ...p.data, [id]: value } }));
}

/** Writes the lateral projection S'_R: a number or a formula in `R`, which is stored in canonical form. */
export function writePantographProjection(c: GaugeCollection, k: number, value: Value): GaugeCollection {
  let saved: Value = value;
  if (typeof value === 'string') {
    const compiled = compileFormula(value, PANTOGRAPH_PROJECTION_VARIABLES);
    if (!compiled.ok) throw new GaugeEditError('invalid_formula', compiled.error.code);
    saved = compiled.canonical;
  } else if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  return changePantographGauge(c, k, (p) => ({ ...p, projection: saved }));
}

/** Assigns to the upper-parts gauge `i` one of the pantograph gauges of the collection, by name, that it does not admit a pantograph (`null`) or none (`undefined`). */
export function choosePantograph(c: GaugeCollection, i: number, name: string | null | undefined): GaugeCollection {
  return changeGauge(c, i, (g) => {
    if (g.type !== 'upper_parts') throw new GaugeEditError('pantograph_not_applicable');
    if (typeof name === 'string' && !c.pantographs.some((p) => p.name === name)) throw new GaugeEditError('pantograph_missing', name);
    const { pantograph: _, points, rules, ...identity } = g;
    return { ...identity, ...(name === undefined ? {} : { pantograph: name }), points, rules };
  });
}
