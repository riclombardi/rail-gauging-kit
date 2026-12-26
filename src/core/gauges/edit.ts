// Edits of a gauge collection (SPEC.md, section 6). Each one returns a new collection without touching the old one, so the undo history only stores
// collections. Errors are codes, which the interface translates. Values may be left half done (repeated points...): `validation.ts` flags them.
import { zeroData, isReference } from './basicData';
import { isProjectionReference, initialProjections } from './projections';
import { isVerticalReference, initialVerticals } from './verticalProjections';
import { respectsOrder } from './order';
import { inRange, rangeOf } from './ranges';
import { COORDINATES, type GaugeCollection, type Coordinate, type Gauge, type GaugePoint, type GaugeType } from './model';

export type EditCode =
  | 'gauge_missing'
  | 'gauge_without_name'
  | 'gauge_repeated'
  | 'last_gauge'
  | 'point_missing'
  | 'minimum_points'
  | 'invalid_value'
  | 'out_of_range'
  | 'order_h'
  | 'order_b'
  | 'data_not_own'
  | 'projections_not_own'
  | 'verticals_not_own'
  | 'vertical_projection_not_applicable'
  | 'unknown_datum'
  | 'mandatory_datum'
  | 'non_positive_datum'
  | 'invalid_formula'
  | 'reference_invalid'
  | 'no_kh'
  | 'bracket_missing'
  | 'kh_limit_out_of_order'
  | 'kh_minimum_limits'
  | 'kh_limit_out_of_range'
  | 'projection_limit_out_of_range'
  | 'projection_limit_out_of_order'
  | 'projection_minimum_rows'
  | 'projections_bracket_invalid'
  | 'projections_without_heights'
  | 'type_invalid'
  | 'pantograph_missing'
  | 'pantograph_not_applicable';

export class GaugeEditError extends Error {
  constructor(
    readonly code: EditCode,
    readonly detail?: string,
  ) {
    super(detail === undefined ? code : `${code}: ${detail}`);
  }
}

/** A gauge needs at least two points to draw a segment. */
export const MIN_POINTS = 2;

function gaugeAt(c: GaugeCollection, i: number): Gauge {
  const g = c.gauges[i];
  if (!g) throw new GaugeEditError('gauge_missing', String(i));
  return g;
}

/** Applies an edit to gauge `i`. */
export function changeGauge(c: GaugeCollection, i: number, change: (g: Gauge) => Gauge): GaugeCollection {
  const fresh = change(gaugeAt(c, i));
  return { ...c, gauges: c.gauges.map((g, k) => (k === i ? fresh : g)) };
}

// --- Gauges ---

/** Is there another gauge of the same type with that name? Names are unique within each type: there can be an upper-parts `GEE10` and a lower-parts one. */
const busy = (c: GaugeCollection, name: string, type: GaugeType, except: number) => c.gauges.some((g, k) => k !== except && g.type === type && g.name.trim() === name);

/** Renames a gauge; the «same data as» and «same projections as» references to it, from the gauges of its type, start using the new name. */
export function renameGauge(c: GaugeCollection, i: number, name: string): GaugeCollection {
  const clean = name.trim();
  if (clean === '') throw new GaugeEditError('gauge_without_name');
  const { type } = gaugeAt(c, i);
  if (busy(c, clean, type, i)) throw new GaugeEditError('gauge_repeated', clean);
  const old = gaugeAt(c, i).name;
  const withReference = (g: Gauge): Gauge => {
    if (g.type !== type) return g;
    const { data, projections, vertical_projections: verticals } = g.rules;
    return {
      ...g,
      rules: {
        ...g.rules,
        data: isReference(data) && data.same_data_as === old ? { same_data_as: clean } : data,
        projections: isProjectionReference(projections) && projections.same_projections_as === old ? { same_projections_as: clean } : projections,
        ...(verticals ? { vertical_projections: isVerticalReference(verticals) && verticals.same_vertical_projections_as === old ? { same_vertical_projections_as: clean } : verticals } : {}),
      },
    };
  };
  return { ...c, gauges: c.gauges.map((g, k) => (k === i ? { ...g, name: clean } : withReference(g))) };
}

/** The two points a gauge starts with, at 0: the person writes them, and `validation.ts` flags them until then. */
function initialPoints(): GaugePoint[] {
  return [{ b: 0, h: 0 }, { b: 0, h: 0 }];
}

/** `base` if it is not taken; otherwise `base 2`, `base 3`... */
export function firstFreeName(base: string, taken: (name: string) => boolean): string {
  if (!taken(base)) return base;
  let n = 2;
  while (taken(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** The first free name among the gauges of that type. */
export function freeName(c: GaugeCollection, base: string, type: GaugeType): string {
  return firstFreeName(base, (name) => busy(c, name, type, -1));
}

/**
 * New gauge of the given type, with two points at 0 and own basic data at 0, which the person writes (and which `validation.ts` flags until then).
 * The type is not changed afterwards: a gauge is upper parts or lower parts from the moment it is created.
 */
export function makeGauge(name: string, type: GaugeType): Gauge {
  return { name, type, points: initialPoints(), rules: { data: zeroData(type), projections: initialProjections(), ...initialVerticals(type) } };
}

/** Adds a new gauge of the given type at the end of the collection. */
export function addGauge(c: GaugeCollection, name: string, type: GaugeType): GaugeCollection {
  return { ...c, gauges: [...c.gauges, makeGauge(freeName(c, name, type), type)] };
}

/** Adds, right after gauge `i`, a copy of it with another name. */
export function duplicateGauge(c: GaugeCollection, i: number): GaugeCollection {
  const original = gaugeAt(c, i);
  const copy: Gauge = { ...structuredClone(original), name: freeName(c, original.name.trim(), original.type) };
  return { ...c, gauges: [...c.gauges.slice(0, i + 1), copy, ...c.gauges.slice(i + 1)] };
}

/** Removes gauge `i`. A collection always keeps at least one gauge. */
export function removeGauge(c: GaugeCollection, i: number): GaugeCollection {
  gaugeAt(c, i);
  if (c.gauges.length === 1) throw new GaugeEditError('last_gauge');
  return { ...c, gauges: c.gauges.filter((_, k) => k !== i) };
}

// --- Points ---

function pointAt(g: Gauge, k: number): void {
  if (!g.points[k]) throw new GaugeEditError('point_missing', String(k));
}

/**
 * A coordinate is a number within the range that corresponds to the type of the gauge (`ranges.ts`) and respects the order of the points of that type
 * with its neighbours (`order.ts`).
 */
function requireCoordinate(g: Gauge, k: number, coordinate: Coordinate, value: number): void {
  if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  if (!inRange(value, rangeOf(g.type, coordinate))) throw new GaugeEditError('out_of_range', coordinate);
  if (!respectsOrder(g.type, g.points, k, coordinate, value)) throw new GaugeEditError(coordinate === 'b' ? 'order_b' : 'order_h');
}

/** Writes a coordinate (`b` or `h`) of point `k` of gauge `i`, which must be in the range of its type and respect its order. */
export function writeCoordinate(c: GaugeCollection, i: number, k: number, coordinate: Coordinate, value: number): GaugeCollection {
  if (!COORDINATES.includes(coordinate)) throw new GaugeEditError('invalid_value', coordinate);
  return changeGauge(c, i, (g) => {
    pointAt(g, k);
    requireCoordinate(g, k, coordinate, value);
    return { ...g, points: g.points.map((p, j) => (j === k ? { ...p, [coordinate]: value } : p)) };
  });
}

/** Adds at the end a point with the coordinates of the last one, which the person writes afterwards. */
export function addPoint(c: GaugeCollection, i: number): GaugeCollection {
  return changeGauge(c, i, (g) => {
    const last = g.points.at(-1);
    return { ...g, points: [...g.points, { b: last?.b ?? 0, h: last?.h ?? 0 }] };
  });
}

/** Removes the last point; a gauge keeps at least two. */
export function removeLastPoint(c: GaugeCollection, i: number): GaugeCollection {
  return changeGauge(c, i, (g) => {
    if (g.points.length <= MIN_POINTS) throw new GaugeEditError('minimum_points');
    return { ...g, points: g.points.slice(0, -1) };
  });
}
