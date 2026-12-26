// File of a gauge collection: JSON with `schema_version` and its gauges. Like the track parameters one, reading checks the shape (types and keys),
// rejects unknown keys and gives each error with its path; content problems are given separately by `validation.ts`, so that a half-finished
// collection can be opened.
import { openFormat, withExtension, Reader, type FileError } from '../jsonFile';
import { BASIC_DATA_CATALOG, isOptionalDatum } from './basicData';
import { CURVES, DATA_IDS, PANTOGRAPH_DATA_IDS, VERTICAL_PROJECTIONS, GAUGE_TYPES, SCHEMA_VERSION, type GaugeCollection, type BasicData, type Gauge, type GaugePoint, type PantographData, type PantographGauge, type ProjectionRow, type VerticalReference, type GaugeRules, type ProjectionTable, type VerticalProjectionTable, type KhTable, type GaugeType } from './model';
import type { Value } from '../formula';

export type GaugeCollectionReading = { ok: true; collection: GaugeCollection } | { ok: false; errors: FileError[] };

function readPoint(l: Reader, x: unknown, jsonPath: string): GaugePoint | null {
  const o = l.object(x, jsonPath, ['b', 'h']);
  if (!o) return null;
  const b = l.num(o.b, `${jsonPath}.b`);
  const h = l.num(o.h, `${jsonPath}.h`);
  return b !== null && h !== null ? { b, h } : null;
}

/** A number, or a formula as text (only where it is allowed): the shape, not whether the formula can be read, which the validation checks. */
function readFormulaValue(l: Reader, x: unknown, jsonPath: string): Value | null {
  return typeof x === 'string' ? x : l.num(x, jsonPath);
}

function readData(l: Reader, x: unknown, jsonPath: string, type: GaugeType): GaugeRules['data'] | null {
  if (typeof x === 'object' && x !== null && 'same_data_as' in x) {
    const o = l.object(x, jsonPath, ['same_data_as']);
    const gauge = o && l.text(o.same_data_as, `${jsonPath}.same_data_as`);
    return gauge !== null && gauge !== undefined ? { same_data_as: gauge } : null;
  }
  const o = l.object(x, jsonPath, DATA_IDS);
  if (!o) return null;
  // An optional datum (Ic in the lower parts) may be missing; the others must be given.
  const parsedItems = BASIC_DATA_CATALOG.filter(({ id }) => !(isOptionalDatum(type, id) && o[id] === undefined)).map(({ id }) => [id, id === 's0' ? readFormulaValue(l, o[id], `${jsonPath}.${id}`) : l.num(o[id], `${jsonPath}.${id}`)] as const);
  return parsedItems.every(([, v]) => v !== null) ? (Object.fromEntries(parsedItems) as unknown as BasicData) : null;
}

function readKh(l: Reader, x: unknown, jsonPath: string): KhTable | null {
  const o = l.object(x, jsonPath, ['limits', 'values']);
  if (!o) return null;
  const limits = l.list(o.limits, `${jsonPath}.limits`, (e, r) => l.num(e, r));
  const values = l.list(o.values, `${jsonPath}.values`, (e, r) => readFormulaValue(l, e, r));
  return limits && values ? { limits, values } : null;
}

function readProjectionRow(l: Reader, x: unknown, jsonPath: string): ProjectionRow | null {
  const o = l.object(x, jsonPath, CURVES);
  if (!o) return null;
  const inside = readFormulaValue(l, o.inside, `${jsonPath}.inside`);
  const outside = readFormulaValue(l, o.outside, `${jsonPath}.outside`);
  return inside !== null && outside !== null ? { inside, outside } : null;
}

/** A radius table: its limits and one row per bracket. */
function readRadiusTable(l: Reader, x: unknown, jsonPath: string): ProjectionTable | null {
  const o = l.object(x, jsonPath, ['limits', 'rows']);
  if (!o) return null;
  const limits = l.list(o.limits, `${jsonPath}.limits`, (e, r) => l.num(e, r));
  const rows = l.list(o.rows, `${jsonPath}.rows`, (e, r) => readProjectionRow(l, e, r));
  return limits && rows ? { limits, rows } : null;
}

/** The lateral projections: a reference, a radius table or, with height brackets, the height limits and one radius table per bracket. */
function readProjections(l: Reader, x: unknown, jsonPath: string): GaugeRules['projections'] | null {
  if (typeof x === 'object' && x !== null && 'same_projections_as' in x) {
    const r = l.object(x, jsonPath, ['same_projections_as']);
    const gauge = r && l.text(r.same_projections_as, `${jsonPath}.same_projections_as`);
    return gauge !== null && gauge !== undefined ? { same_projections_as: gauge } : null;
  }
  if (typeof x === 'object' && x !== null && 'hcr_limits' in x) {
    const o = l.object(x, jsonPath, ['hcr_limits', 'tables']);
    if (!o) return null;
    const limits = l.list(o.hcr_limits, `${jsonPath}.hcr_limits`, (e, r) => l.num(e, r));
    const tables = l.list(o.tables, `${jsonPath}.tables`, (e, r) => readRadiusTable(l, e, r));
    return limits && tables ? { hcr_limits: limits, tables } : null;
  }
  return readRadiusTable(l, x, jsonPath);
}

/** The vertical projections: own (one formula per projection it has) or a reference. The validation checks that those of the type are present. */
function readVerticals(l: Reader, x: unknown, jsonPath: string): VerticalProjectionTable | VerticalReference | null {
  if (typeof x === 'object' && x !== null && 'same_vertical_projections_as' in x) {
    const r = l.object(x, jsonPath, ['same_vertical_projections_as']);
    const gauge = r && l.text(r.same_vertical_projections_as, `${jsonPath}.same_vertical_projections_as`);
    return gauge !== null && gauge !== undefined ? { same_vertical_projections_as: gauge } : null;
  }
  const o = l.object(x, jsonPath, VERTICAL_PROJECTIONS);
  if (!o) return null;
  const parsedItems = VERTICAL_PROJECTIONS.filter((s) => o[s] !== undefined).map((s) => [s, readFormulaValue(l, o[s], `${jsonPath}.${s}`)] as const);
  return parsedItems.every(([, v]) => v !== null) ? (Object.fromEntries(parsedItems) as VerticalProjectionTable) : null;
}

function readRules(l: Reader, x: unknown, jsonPath: string, type: GaugeType): GaugeRules | null {
  const o = l.object(x, jsonPath, ['data', 'kh', 'projections', 'vertical_projections']);
  if (!o) return null;
  const data = readData(l, o.data, `${jsonPath}.data`, type);
  const kh = o.kh === undefined ? undefined : readKh(l, o.kh, `${jsonPath}.kh`);
  const projections = readProjections(l, o.projections, `${jsonPath}.projections`);
  const verticals = o.vertical_projections === undefined ? undefined : readVerticals(l, o.vertical_projections, `${jsonPath}.vertical_projections`);
  return data && kh !== null && projections && verticals !== null ? { data, ...(kh ? { kh } : {}), projections, ...(verticals ? { vertical_projections: verticals } : {}) } : null;
}

function readGauge(l: Reader, x: unknown, jsonPath: string): Gauge | null {
  const o = l.object(x, jsonPath, ['name', 'type', 'pantograph', 'points', 'rules']);
  if (!o) return null;
  const name = l.text(o.name, `${jsonPath}.name`);
  const type = GAUGE_TYPES.find((t): t is GaugeType => t === o.type);
  if (!type) l.shape(`${jsonPath}.type`, GAUGE_TYPES.map((t) => `"${t}"`).join(', '));
  const pantograph = o.pantograph === undefined || o.pantograph === null ? o.pantograph : l.text(o.pantograph, `${jsonPath}.pantograph`);
  const points = l.list(o.points, `${jsonPath}.points`, (e, r) => readPoint(l, e, r));
  const rules = readRules(l, o.rules, `${jsonPath}.rules`, type ?? 'upper_parts');
  return name !== null && type && points && rules ? { name, type, ...(pantograph === undefined ? {} : { pantograph }), points, rules } : null;
}

function readPantographData(l: Reader, x: unknown, jsonPath: string): PantographData | null {
  const o = l.object(x, jsonPath, PANTOGRAPH_DATA_IDS);
  if (!o) return null;
  const parsedItems = PANTOGRAPH_DATA_IDS.map((id) => [id, l.num(o[id], `${jsonPath}.${id}`)] as const);
  return parsedItems.every(([, v]) => v !== null) ? (Object.fromEntries(parsedItems) as PantographData) : null;
}

function readPantograph(l: Reader, x: unknown, jsonPath: string): PantographGauge | null {
  const o = l.object(x, jsonPath, ['name', 'data', 'projection']);
  if (!o) return null;
  const name = l.text(o.name, `${jsonPath}.name`);
  const data = readPantographData(l, o.data, `${jsonPath}.data`);
  const projection = readFormulaValue(l, o.projection, `${jsonPath}.projection`);
  return name !== null && data && projection !== null ? { name, data, projection } : null;
}

export function readGaugeCollection(text: string): GaugeCollectionReading {
  const file = openFormat(text, SCHEMA_VERSION, 'gauges');
  if (!file.ok) return file;
  const l = new Reader();
  const o = l.object(file.contents, '$', ['schema_version', 'gauges', 'pantographs']);
  const gauges = o && l.list(o.gauges, '$.gauges', (e, r) => readGauge(l, e, r));
  const pantographs = o && l.list(o.pantographs, '$.pantographs', (e, r) => readPantograph(l, e, r));
  return gauges && pantographs && l.errors.length === 0 ? { ok: true, collection: { schema_version: SCHEMA_VERSION, gauges, pantographs } } : { ok: false, errors: l.errors };
}

/** The file of a collection: readable JSON, with two-space indentation. */
export function serializeGaugeCollection(c: GaugeCollection): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** Double extension of gauge collection files. */
export const GAUGE_EXTENSION = 'gauge.json';

/** Save path with the `.gauge.json` double extension (see `withExtension`). */
export function withGaugeExtension(filePath: string): string {
  return withExtension(filePath, GAUGE_EXTENSION);
}
