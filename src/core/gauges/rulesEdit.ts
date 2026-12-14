// Edits of the rules associated with a gauge (SPEC.md, section 6): its basic data, which are own or a reference to those of another gauge, and the
// k_h table. Like the rest of the edits, they return a new collection without touching the old one and fail with a code from `GaugeEditError`.
// Values may be left half written (the validation flags them), except what cannot even be written: a datum that is not a positive number, a formula
// that cannot be read or limits that are not in place.
//
// The k_h table is neither switched on nor removed by hand: it exists if and only if the `s0` of the data of a gauge, or some formula of its
// projections, carries k_h, and the edits that can change that create or remove it (`normalizeKh`).
import { compileFormula, type Value } from '../formula';
import { khDomain, resolveData, resolveProjections } from './kinematics';
import { zeroData, isOptionalDatum, isReference, hasKh, usesKh, HEIGHT_VARIABLE, VARIABLE_KH } from './basicData';
import { changeGauge, GaugeEditError } from './edit';
import { DATA_IDS, type GaugeCollection, type BasicData, type Gauge, type DatumId, type GaugeRules, type KhTable } from './model';
import { PARTS_SEPARATION_HEIGHT } from './ranges';
import { usesKhInProjections } from './projections';

function khOf(g: Gauge): KhTable {
  const kh = g.rules.kh;
  if (!kh) throw new GaugeEditError('no_kh');
  return kh;
}

/** A gauge with other rules. */
function withRules(c: GaugeCollection, i: number, change: (g: Gauge) => GaugeRules): GaugeCollection {
  return changeGauge(c, i, (g) => ({ ...g, rules: change(g) }));
}

// --- The k_h table follows s0 ---

/** The k_h table a gauge starts with whose s0 or projection carries k_h: one limit at the bottom end of the domain and the values at 0, which the person writes. */
function initialKh(g: Gauge): KhTable {
  return { limits: [khDomain(g)?.min ?? PARTS_SEPARATION_HEIGHT], values: [0, 0] };
}

/**
 * Puts the k_h tables of the collection in line with the formulas: a gauge whose s0 (own or that of the one it refers to) or some of whose
 * projections carries k_h has a table, and otherwise it does not. A reference that does not resolve does not touch the table.
 */
export function normalizeKh(c: GaugeCollection): GaugeCollection {
  return {
    ...c,
    gauges: c.gauges.map((g, i) => {
      const resolved = resolveData(c, i);
      if (!resolved.ok) return g;
      const projections = resolveProjections(c, i);
      const uses = usesKh(resolved.data.s0) || (projections.ok && usesKhInProjections(projections.table));
      if (uses && !g.rules.kh && hasKh(g.type)) return { ...g, rules: { ...g.rules, kh: initialKh(g) } };
      if (!uses && g.rules.kh) {
        const { kh: _, ...rules } = g.rules;
        return { ...g, rules };
      }
      return g;
    }),
  };
}

// --- Basic data ---

/** The gauge starts to have own basic data. If they were a reference, they start as a copy of the data they pointed to. If they were already own, nothing changes. */
export function useOwnData(c: GaugeCollection, i: number): GaugeCollection {
  const gauge = c.gauges[i];
  if (!gauge || !isReference(gauge.rules.data)) return c;
  const resolved = resolveData(c, i);
  const data = resolved.ok ? structuredClone(resolved.data) : zeroData(gauge.type);
  return normalizeKh(withRules(c, i, (g) => ({ ...g.rules, data })));
}

/**
 * The gauges to which gauge `i` can refer: the others of its type that have own data (references are between gauges of the same type, because a name
 * is only unique within its type). None if another gauge refers to it, because then there would be a chain.
 */
export function referableGauges(c: GaugeCollection, i: number): string[] {
  const origin = c.gauges[i];
  const referencedBy = c.gauges.some((g) => g.type === origin?.type && isReference(g.rules.data) && g.rules.data.same_data_as === origin?.name);
  return referencedBy ? [] : c.gauges.filter((g, k) => k !== i && g.type === origin?.type && !isReference(g.rules.data)).map((g) => g.name);
}

/** The gauge refers to the basic data of another, which must have own data (`referableGauges`). */
export function useDataOf(c: GaugeCollection, i: number, gauge: string): GaugeCollection {
  if (!referableGauges(c, i).includes(gauge)) throw new GaugeEditError('reference_invalid', gauge);
  return normalizeKh(withRules(c, i, (g) => ({ ...g.rules, data: { same_data_as: gauge } })));
}

/** A basic datum is a positive number; `s0` can also be a formula in kh, which is stored in canonical form. */
function datumValue(id: DatumId, value: Value): Value {
  if (typeof value === 'string') {
    if (id !== 's0') throw new GaugeEditError('invalid_value', id);
    const compiled = compileFormula(value, [VARIABLE_KH]);
    if (!compiled.ok) throw new GaugeEditError('invalid_formula', compiled.error.code);
    return compiled.canonical;
  }
  if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  if (value <= 0) throw new GaugeEditError('non_positive_datum', id);
  return value;
}

/** The data of the gauge without an optional one (`Ic` in the lower parts); the others are mandatory. */
function withoutDatum(g: Gauge, id: DatumId): BasicData {
  if (!isOptionalDatum(g.type, id)) throw new GaugeEditError('mandatory_datum', id);
  const { [id]: _, ...rest } = g.rules.data as BasicData;
  return rest as BasicData;
}

/**
 * Writes an own basic datum of gauge `i`; `null` removes an optional datum. Only `s0` accepts a formula (in kh); the others are numbers. If `s0`
 * starts to carry kh, the gauge (and those that refer to it) have a k_h table, and if it stops carrying it, they lose it. The pantograph has no k_h
 * table, so its `s0` cannot carry kh.
 */
export function writeDatum(c: GaugeCollection, i: number, id: DatumId, value: Value | null): GaugeCollection {
  if (!DATA_IDS.includes(id)) throw new GaugeEditError('unknown_datum', id);
  const fresh = withRules(c, i, (g) => {
    if (isReference(g.rules.data)) throw new GaugeEditError('data_not_own');
    if (value === null) return { ...g.rules, data: withoutDatum(g, id) };
    if (id === 's0' && usesKh(datumValue(id, value)) && !hasKh(g.type)) throw new GaugeEditError('kh_not_applicable');
    return { ...g.rules, data: { ...g.rules.data, [id]: datumValue(id, value) } as BasicData };
  });
  return normalizeKh(fresh);
}

// --- k_h table ---

function withKh(c: GaugeCollection, i: number, change: (kh: KhTable, g: Gauge) => KhTable): GaugeCollection {
  return withRules(c, i, (g) => ({ ...g.rules, kh: change(khOf(g), g) }));
}

/**
 * Writes limit `k` between brackets: it must fall inside the domain of the table, between its ends (which are not changed: 0,4 m and the PT height,
 * without reaching them), and be greater than the previous one and smaller than the next one.
 */
export function writeKhLimit(c: GaugeCollection, i: number, k: number, value: number): GaugeCollection {
  if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  return withKh(c, i, (kh, g) => {
    if (!hasKh(g.type)) throw new GaugeEditError('kh_not_applicable');
    const domain = khDomain(g);
    if (domain && (value <= domain.min || value >= domain.max)) throw new GaugeEditError('kh_limit_out_of_range', 'kh');
    if (kh.limits[k] === undefined) throw new GaugeEditError('bracket_missing', String(k));
    const previous = kh.limits[k - 1];
    const next = kh.limits[k + 1];
    if ((previous !== undefined && value <= previous) || (next !== undefined && value >= next)) throw new GaugeEditError('kh_limit_out_of_order');
    return { ...kh, limits: kh.limits.map((l, j) => (j === k ? value : l)) };
  });
}

/** Writes the value of bracket `k`: a number or a formula in hCR, which is stored in canonical form. */
export function writeKhValue(c: GaugeCollection, i: number, k: number, value: Value): GaugeCollection {
  let saved: Value = value;
  if (typeof value === 'string') {
    const compiled = compileFormula(value, [HEIGHT_VARIABLE]);
    if (!compiled.ok) throw new GaugeEditError('invalid_formula', compiled.error.code);
    saved = compiled.canonical;
  } else if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  return withKh(c, i, (kh) => {
    if (kh.values[k] === undefined) throw new GaugeEditError('bracket_missing', String(k));
    return { ...kh, values: kh.values.map((v, j) => (j === k ? saved : v)) };
  });
}

/** Adds a bracket at the top, with the same limit and the same value as the last one, which the person changes afterwards. */
export function addKhBracket(c: GaugeCollection, i: number): GaugeCollection {
  return withKh(c, i, (kh) => ({ limits: [...kh.limits, kh.limits.at(-1) ?? 0], values: [...kh.values, kh.values.at(-1) ?? 0] }));
}

/** Removes the topmost bracket; at least two always remain, with a limit between them. */
export function removeKhBracket(c: GaugeCollection, i: number): GaugeCollection {
  return withKh(c, i, (kh) => {
    if (kh.limits.length <= 1) throw new GaugeEditError('kh_minimum_limits');
    return { limits: kh.limits.slice(0, -1), values: kh.values.slice(0, -1) };
  });
}
