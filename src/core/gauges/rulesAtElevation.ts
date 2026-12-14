// The rules of a gauge at a height (SPEC.md, section 6). The kinematic calculation looks at each point at its height h_CR, and at each height the
// rules simplify: k_h and s0 are a number, and the formulas of the projections, which depended on k_h and h_CR, become a function of a single
// parameter, the radius (R for the lateral ones and Rv for the vertical ones). Here k_h and h_CR are substituted into the formulas once per height,
// and whoever calculates thousands of sections does not repeat it. The heights are not fixed per gauge: the caller supplies them (the vertices of a
// reference gauge, the points of a vehicle...). It receives a resolved gauge, not the collection. Pure functions.
import type { Value } from '../formula';
import { specializeFormula, evaluateValue } from '../formula';
import { bracketOf, khValue, s0Value } from './kinematics';
import { HEIGHT_VARIABLE, VARIABLE_KH } from './basicData';
import { type Curve, type VerticalProjection, type OwnProjections, type ProjectionTable, type VerticalProjectionTable } from './model';
import type { ResolvedGauge } from './resolved';
import { radiusTableAt, RADIUS_VARIABLE, PROJECTION_VARIABLES } from './projections';
import { VERTICAL_RADIUS_VARIABLE, VERTICAL_VARIABLES } from './verticalProjections';

export interface RulesAtElevation {
  /** The height h_CR at which they are resolved, in metres. */
  readonly elevation: number;
  /** k_h at that height; null if the gauge has no k_h table. */
  readonly kh: number | null;
  /** s0 at that height: the written number or, if it is a formula in kh, with the k_h of that height (NaN if it is needed and there is no table). */
  readonly s0: number;
  /** The radius table of the lateral projections at that height, with k_h already substituted: its formulas only carry `R`. */
  readonly projections: ProjectionTable;
  /** The formulas of the vertical projections with h_CR already substituted: they only carry `Rv`. They are missing if the gauge has no vertical projections. */
  readonly vertical_projections?: VerticalProjectionTable;
  /** The lateral projection by the curve (inside or outside) at a horizontal radius R, in absolute value. */
  lateral(curve: Curve, radius: number): number;
  /** The vertical projection at a vertical radius Rv, in absolute value; NaN if the gauge does not have that projection. */
  vertical(which: VerticalProjection, verticalRadius: number): number;
}

/**
 * The radius table that applies at that height (the height bracket of the height, if the projections have them), with k_h replaced by its value (if
 * the gauge has no k_h table, the formulas are left as they are). Without a table for that height, an empty one: all NaN.
 */
function lateralsAtElevation(projections: OwnProjections, elevation: number, kh: number | null): ProjectionTable {
  const table = radiusTableAt(projections, elevation) ?? { limits: [], rows: [] };
  if (kh === null) return table;
  const en = (value: Value): Value => specializeFormula(value, PROJECTION_VARIABLES, { [VARIABLE_KH]: kh });
  return { limits: table.limits, rows: table.rows.map((row) => ({ inside: en(row.inside), outside: en(row.outside) })) };
}

/** The vertical formulas with h_CR replaced by the height. */
function verticalsAtElevation(table: VerticalProjectionTable, elevation: number): VerticalProjectionTable {
  const result: VerticalProjectionTable = {};
  for (const which of ['lower', 'upper'] as const) {
    const value = table[which];
    if (value !== undefined) result[which] = specializeFormula(value, VERTICAL_VARIABLES, { [HEIGHT_VARIABLE]: elevation });
  }
  return result;
}

/** The rules of the gauge at a height. */
export function rulesAtElevation(gauge: ResolvedGauge, elevation: number): RulesAtElevation {
  const kh = gauge.kh ? khValue(gauge.kh, elevation) : null;
  const laterals = lateralsAtElevation(gauge.projections, elevation, kh);
  const verticals = gauge.vertical_projections ? verticalsAtElevation(gauge.vertical_projections, elevation) : undefined;
  return {
    elevation,
    kh,
    s0: s0Value(gauge.data, gauge.kh, elevation),
    projections: laterals,
    ...(verticals ? { vertical_projections: verticals } : {}),
    lateral: (curve, radius) => {
      const row = laterals.rows[bracketOf(laterals.limits, radius)];
      return row ? evaluateValue(row[curve], { [RADIUS_VARIABLE]: radius }) : Number.NaN;
    },
    vertical: (which, verticalRadius) => {
      const value = verticals?.[which];
      return value === undefined ? Number.NaN : evaluateValue(value, { [VERTICAL_RADIUS_VARIABLE]: verticalRadius });
    },
  };
}

/** The rules of the gauge at each of the heights, in the same order. */
export function rulesAtElevations(gauge: ResolvedGauge, elevations: readonly number[]): RulesAtElevation[] {
  return elevations.map((elevation) => rulesAtElevation(gauge, elevation));
}

