// Edits of the lateral projections table of a gauge (SPEC.md, section 6). Like those of the k_h table, they return a new collection without touching
// the old one and fail with a code from `GaugeEditError`. Values may be left half written (the validation flags them), except what cannot even
// be written: a formula that cannot be read or a limit that is not in place. If a formula starts to carry k_h, or stops carrying it, the k_h table
// appears or disappears (`normalizeKh`).
import { compileFormula, type Value } from '../formula';
import { projectionHeightDomain, resolveData, resolveProjections } from './kinematics';
import { changeGauge, GaugeEditError } from './edit';
import { normalizeKh } from './rulesEdit';
import { type GaugeCollection, type Curve, type Gauge, type OwnProjections, type ProjectionTable } from './model';
import { hasKh } from './basicData';
import { isProjectionReference, initialProjections, hasHeightBrackets, usesKhInProjection, PROJECTION_VARIABLES } from './projections';

/** Changes the own table of gauge `i`; if it is a reference, it is not touched (`projections_not_own`). */
function withProjections(c: GaugeCollection, i: number, change: (table: OwnProjections, g: Gauge) => OwnProjections): GaugeCollection {
  return normalizeKh(
    changeGauge(c, i, (g) => {
      if (isProjectionReference(g.rules.projections)) throw new GaugeEditError('projections_not_own');
      return { ...g, rules: { ...g.rules, projections: change(g.rules.projections, g) } };
    }),
  );
}

/**
 * Changes a radius table of gauge `i`: the only one, if it has no height brackets (`heightBracket` is not given), or that of height bracket `heightBracket` (0 is the
 * lowest height). A `heightBracket` that does not match the shape of the table is an error (`projections_bracket_invalid`), and a height bracket that does not
 * exist is `bracket_missing`.
 */
function withRadii(c: GaugeCollection, i: number, heightBracket: number | undefined, change: (table: ProjectionTable, g: Gauge) => ProjectionTable): GaugeCollection {
  return withProjections(c, i, (own, g) => {
    if (!hasHeightBrackets(own)) {
      if (heightBracket !== undefined) throw new GaugeEditError('projections_bracket_invalid');
      return change(own, g);
    }
    if (heightBracket === undefined) throw new GaugeEditError('projections_bracket_invalid');
    if (!own.tables[heightBracket]) throw new GaugeEditError('bracket_missing', String(heightBracket));
    return { ...own, tables: own.tables.map((t, b) => (b === heightBracket ? change(t, g) : t)) };
  });
}

/** The gauge starts to have its own projections table. If it was a reference, it starts as a copy of the table it pointed to. If it was already own, nothing changes. */
export function useOwnProjections(c: GaugeCollection, i: number): GaugeCollection {
  if (!isProjectionReference(c.gauges[i]?.rules.projections ?? initialProjections())) return c;
  const resolved = resolveProjections(c, i);
  const table = resolved.ok ? structuredClone(resolved.table) : initialProjections();
  return normalizeKh(changeGauge(c, i, (g) => ({ ...g, rules: { ...g.rules, projections: table } })));
}

/** The gauges whose projections table gauge `i` can refer to: the others of its type with their own table, and none if another one refers to it. */
export function gaugesWithReferableProjections(c: GaugeCollection, i: number): string[] {
  const origin = c.gauges[i];
  const referencedBy = c.gauges.some((g) => g.type === origin?.type && isProjectionReference(g.rules.projections) && g.rules.projections.same_projections_as === origin?.name);
  return referencedBy ? [] : c.gauges.filter((g, k) => k !== i && g.type === origin?.type && !isProjectionReference(g.rules.projections)).map((g) => g.name);
}

/** The gauge refers to the projections table of another, which must have its own table (`gaugesWithReferableProjections`). */
export function useProjectionsOf(c: GaugeCollection, i: number, gauge: string): GaugeCollection {
  if (!gaugesWithReferableProjections(c, i).includes(gauge)) throw new GaugeEditError('reference_invalid', gauge);
  return normalizeKh(changeGauge(c, i, (g) => ({ ...g, rules: { ...g.rules, projections: { same_projections_as: gauge } } })));
}

/**
 * Writes the formula of the projection by curve `curve` in radius bracket `row` (0 is the smallest radius): a number or a formula in R and kh, which
 * is stored in canonical form. The pantograph has no k_h table, so it cannot carry kh.
 */
export function writeProjection(c: GaugeCollection, i: number, row: number, curve: Curve, value: Value, heightBracket?: number): GaugeCollection {
  let saved: Value = value;
  if (typeof value === 'string') {
    const compiled = compileFormula(value, PROJECTION_VARIABLES);
    if (!compiled.ok) throw new GaugeEditError('invalid_formula', compiled.error.code);
    saved = compiled.canonical;
  } else if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  return withRadii(c, i, heightBracket, (table, g) => {
    if (!table.rows[row]) throw new GaugeEditError('bracket_missing', String(row));
    if (usesKhInProjection(saved) && !hasKh(g.type)) throw new GaugeEditError('kh_not_applicable');
    return { ...table, rows: table.rows.map((f, j) => (j === row ? { ...f, [curve]: saved } : f)) };
  });
}

/**
 * Writes limit `k` between radius brackets: greater than R_min (that of the basic data of the gauge), which is the bottom end of the table, greater
 * than the previous limit and smaller than the next one.
 */
export function writeProjectionLimit(c: GaugeCollection, i: number, k: number, value: number, heightBracket?: number): GaugeCollection {
  if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  const data = resolveData(c, i);
  const minimum = data.ok && Number.isFinite(data.data.Rmin) ? data.data.Rmin : 0;
  return withRadii(c, i, heightBracket, (table) => {
    if (table.limits[k] === undefined) throw new GaugeEditError('bracket_missing', String(k));
    if (value <= minimum) throw new GaugeEditError('projection_limit_out_of_range');
    const previous = table.limits[k - 1];
    const next = table.limits[k + 1];
    if ((previous !== undefined && value <= previous) || (next !== undefined && value >= next)) throw new GaugeEditError('projection_limit_out_of_order');
    return { ...table, limits: table.limits.map((l, j) => (j === k ? value : l)) };
  });
}

/**
 * Adds a radius bracket at the top (in height bracket `heightBracket`, if there are any), with the same limit and the same formulas as the last one, which
 * the person changes afterwards.
 */
export function addProjectionRow(c: GaugeCollection, i: number, heightBracket?: number): GaugeCollection {
  return withRadii(c, i, heightBracket, (table) => ({ limits: [...table.limits, table.limits.at(-1) ?? 0], rows: [...table.rows, { ...table.rows.at(-1)! }] }));
}

/** Removes the topmost radius bracket (in height bracket `heightBracket`, if there are any); at least two always remain, with a limit between them. */
export function removeProjectionRow(c: GaugeCollection, i: number, heightBracket?: number): GaugeCollection {
  return withRadii(c, i, heightBracket, (table) => {
    if (table.limits.length <= 1) throw new GaugeEditError('projection_minimum_rows');
    return { limits: table.limits.slice(0, -1), rows: table.rows.slice(0, -1) };
  });
}

// --- Height brackets (h_CR) ---

/**
 * Turns on the height brackets: the table that was there becomes that of the two brackets, with a limit between them at the bottom end of the h_CR
 * domain, which is flagged until it is written. If it already had them, nothing changes.
 */
export function activateHeightBrackets(c: GaugeCollection, i: number): GaugeCollection {
  return withProjections(c, i, (own, g) => {
    if (hasHeightBrackets(own)) return own;
    return { hcr_limits: [projectionHeightDomain(g)?.min ?? 0], tables: [structuredClone(own), structuredClone(own)] };
  });
}

/** Turns off the height brackets: the radius table of the top bracket, the first one of the standard, is kept. If it did not have them, nothing changes. */
export function deactivateHeightBrackets(c: GaugeCollection, i: number): GaugeCollection {
  return withProjections(c, i, (own) => (hasHeightBrackets(own) ? structuredClone(own.tables.at(-1)!) : own));
}

function withHeights(c: GaugeCollection, i: number, change: (limits: number[], tables: ProjectionTable[], g: Gauge) => { hcr_limits: number[]; tables: ProjectionTable[] }): GaugeCollection {
  return withProjections(c, i, (own, g) => {
    if (!hasHeightBrackets(own)) throw new GaugeEditError('projections_without_heights');
    return change(own.hcr_limits, own.tables, g);
  });
}

/**
 * Writes limit `k` between height brackets: like those of the k_h table, it must fall inside the h_CR domain (without reaching its ends, which are
 * not changed), be greater than the previous one and smaller than the next one.
 */
export function writeHeightLimit(c: GaugeCollection, i: number, k: number, value: number): GaugeCollection {
  if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  return withHeights(c, i, (limits, tables, g) => {
    const domain = projectionHeightDomain(g);
    if (domain && (value <= domain.min || value >= domain.max)) throw new GaugeEditError('kh_limit_out_of_range', 'kh');
    if (limits[k] === undefined) throw new GaugeEditError('bracket_missing', String(k));
    const previous = limits[k - 1];
    const next = limits[k + 1];
    if ((previous !== undefined && value <= previous) || (next !== undefined && value >= next)) throw new GaugeEditError('kh_limit_out_of_order');
    return { hcr_limits: limits.map((l, j) => (j === k ? value : l)), tables };
  });
}

/** Adds a height bracket at the top, with the same limit and a copy of the radius table of the last one, which the person changes afterwards. */
export function addHeightBracket(c: GaugeCollection, i: number): GaugeCollection {
  return withHeights(c, i, (limits, tables) => ({ hcr_limits: [...limits, limits.at(-1) ?? 0], tables: [...tables, structuredClone(tables.at(-1)!)] }));
}

/** Removes the topmost height bracket; at least two always remain, with a limit between them (to remove them all, the option is turned off). */
export function removeHeightBracket(c: GaugeCollection, i: number): GaugeCollection {
  return withHeights(c, i, (limits, tables) => {
    if (limits.length <= 1) throw new GaugeEditError('kh_minimum_limits');
    return { hcr_limits: limits.slice(0, -1), tables: tables.slice(0, -1) };
  });
}
