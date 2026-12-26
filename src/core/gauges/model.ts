// Model of a collection of reference gauges (SPEC.md, section 6). A collection is a file with one or several gauges ("G1", "GA", "GB"...). Each gauge
// is the right half of a contour symmetric about the track axis: a list of points (b, h), where `b` is the lateral distance to the axis and `h` the
// height above the running table, both in metres. The contour is drawn by joining the points in list order, from bottom to top, and is closed with a
// last point on the track axis (b = 0) at the height of the PT point, which is not stored: it is deduced (`axisPoint`, in `rules.ts`).
//
// The name of a point (P or PT) is not stored either: the application gives it every time the gauge changes, with the rules of `rules.ts`.

import schemaVersions from '../schemaVersions.json';
import type { Value } from '../formula';

export const SCHEMA_VERSION = schemaVersions.gauges;

export interface GaugePoint {
  /** Lateral distance to the track axis, in metres. */
  b: number;
  /** Height above the running table, in metres. */
  h: number;
}

/** The two coordinates of a point. */
export const COORDINATES = ['b', 'h'] as const;
export type Coordinate = (typeof COORDINATES)[number];

/** Gauge types, fixed: the upper parts and the lower parts. The pantograph gauges are not one more type: they have no contour (`PantographGauge`). */
export const GAUGE_TYPES = ['upper_parts', 'lower_parts'] as const;
export type GaugeType = (typeof GAUGE_TYPES)[number];

// Rules associated with a gauge: the tables of values used by the kinematic calculation (EN 15273, «values to be considered for kinematic gauge
// calculations»). Every gauge has them: its basic data are own or «reference to» those of another gauge, and the k_h table exists if and only if the
// s0 of that data, or some projection, carries k_h.

/** The basic data of the rules, fixed: their identifier is also their key in the JSON. */
export const DATA_IDS = ['L', 'D0', 'I0', 'hc0', 's0', 'eta0r', 'Dmax', 'Imax', 'Ic', 'lnom', 'lmax', 'Rmin', 'Rvmin'] as const;
export type DatumId = (typeof DATA_IDS)[number];

/**
 * The basic data. All are numbers, except `s0`, which can also be a formula (in canonical form) whose only possible variable is `kh` (k_h). `Ic` is
 * optional in the lower-parts gauges (GEI1 has it and GI1 does not): it is missing if not given (`isOptionalDatum`).
 */
export type BasicData = { [K in Exclude<DatumId, 'Ic'>]: K extends 's0' ? Value : number } & { Ic?: number };

/**
 * Instead of repeating the basic data, a reference to another gauge of the collection, by name. The gauge it refers to must have own data, not
 * another reference: so there are no chains or cycles.
 */
export interface DataReference {
  same_data_as: string;
}

/**
 * The k_h table: its values depend on the height h_CR, which is divided into brackets. `limits` are the ends of the brackets, increasing, and each
 * belongs to the upper bracket; `values` has one more than `limits`: that of the bracket below the first limit, and then that of each one up to the
 * one above the last. Each value is a number or a formula (in canonical form) whose only possible variable is `hCR` (h_CR).
 */
export interface KhTable {
  limits: number[];
  values: Value[];
}

/** The two sides of a curve of the track, for which the projections table gives each formula. */
export const CURVES = ['inside', 'outside'] as const;
export type Curve = (typeof CURVES)[number];

/** A row of the projections table: the formula of the projection on the inside curve and on the outside one. */
export type ProjectionRow = { [C in Curve]: Value };

/**
 * The table of lateral projections by the curve (S_R,i and S_R,a): its formulas depend on the radius R, which is divided into brackets like the
 * height in the k_h table. `limits` are the ends of the brackets, increasing, and each belongs to the upper bracket (`R ≥ limit`); `rows` has one
 * more than limits, from the smallest-radius bracket to the largest (which goes up to infinity). Each value is a number or a formula (in canonical
 * form) whose only possible variables are `R` and `kh`. The projection due to track gauge widening is not stored: its formula is fixed.
 */
export interface ProjectionTable {
  limits: number[];
  rows: ProjectionRow[];
}

/**
 * The projections table with height brackets (an option of the gauges whose projections depend on h_CR, like BE1): first the h_CR bracket is chosen
 * and, inside it, the radius one. `hcr_limits` are the ends of the height brackets, increasing, and **each belongs to the lower bracket** (`h_CR ≤
 * limit`), as in the standard; `tables` has one more than limits, from the lowest-height bracket to the highest, and each is a radius table with its
 * own limits and rows.
 */
export interface ProjectionTableByHeight {
  hcr_limits: number[];
  tables: ProjectionTable[];
}

/** The projections of a gauge when they are not a reference: a radius table or, with height brackets, one per bracket. */
export type OwnProjections = ProjectionTable | ProjectionTableByHeight;

/**
 * Instead of repeating its projections table, a reference to that of another gauge of the collection, by name. As with the basic data, the gauge it
 * refers to must have its own table, not another reference.
 */
export interface ProjectionReference {
  same_projections_as: string;
}

/** The vertical projections: downwards (S_v,u) and upwards (S_v,o). */
export const VERTICAL_PROJECTIONS = ['lower', 'upper'] as const;
export type VerticalProjection = (typeof VERTICAL_PROJECTIONS)[number];

/**
 * The formulas of the vertical projections of a gauge, each a number or a formula (in canonical form) whose only possible variables are `Rv` (the
 * vertical radius) and `hCR` (the height of the point). Which projections each type of gauge has is given by `verticalProjectionsOf`: the upper
 * parts, both; the lower parts, only the lower one.
 */
export type VerticalProjectionTable = { [S in VerticalProjection]?: Value };

/** Instead of repeating its formulas, a reference to those of another gauge of the same type, by name, which must have its own. */
export interface VerticalReference {
  same_vertical_projections_as: string;
}

export interface GaugeRules {
  data: BasicData | DataReference;
  /** The k_h table: it only exists if the s0 of the data, or some projection, carries k_h. */
  kh?: KhTable;
  /** The lateral projections table: own (with or without height brackets), or a reference to that of another gauge. */
  projections: OwnProjections | ProjectionReference;
  /** The formulas of the vertical projections, own or a reference. A gauge without them is flagged by the validation. */
  vertical_projections?: VerticalProjectionTable | VerticalReference;
}

/** A gauge: its name, which identifies it in the collection, its type, its points, in the order in which they are joined to draw it, and its rules, which it always has. */
export interface Gauge {
  name: string;
  type: GaugeType;
  /** The name of its pantograph gauge, only in the upper parts; null if the gauge does not admit a pantograph, and missing if none is assigned yet. */
  pantograph?: string | null;
  points: GaugePoint[];
  rules: GaugeRules;
}

// Pantograph gauges (EN 15273-4, clause 8). Their reference profile is given by the data themselves (the offsets e_po and e_pu from the half width b_w
// of the pantograph head, at the heights h'_o and h'_u), so they have no points. b_w belongs to the pantograph and not to the gauge.

/** The data of a pantograph gauge, fixed and in the order of the standard: their identifier is also their key in the JSON. */
export const PANTOGRAPH_DATA_IDS = ['Abto', 'Abtu', 'epo', 'epu', 's0', 'hc0', 'Rmin', 'D0', 'I0', 'Dmax', 'Imax', 'ho', 'hu'] as const;
export type PantographDatumId = (typeof PANTOGRAPH_DATA_IDS)[number];
export type PantographData = Record<PantographDatumId, number>;

/** A pantograph gauge: its name, which identifies it among those of the collection, its data and its lateral projection. */
export interface PantographGauge {
  name: string;
  data: PantographData;
  /** The lateral projection by the curve S'_R, the same on both sides: a number or a formula (in canonical form) whose only possible variable is `R`. */
  projection: Value;
}

/** The file: one or several gauges, each with a different name, and the pantograph gauges that the upper-parts ones refer to. */
export interface GaugeCollection {
  schema_version: number;
  gauges: Gauge[];
  pantographs: PantographGauge[];
}
