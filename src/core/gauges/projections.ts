// The lateral projections table of a gauge (SPEC.md, section 6): the variables its formulas accept, its initial table and whether any carries k_h.
// Pure functions; the calculation is in `kinematics.ts`.
import { compileFormula, type Value } from '../formula';
import { VARIABLE_KH } from './basicData';
import { CURVES, type ProjectionReference, type OwnProjections, type ProjectionTable, type ProjectionTableByHeight } from './model';

/** The radius variable of the projection formulas: R. */
export const RADIUS_VARIABLE = 'R';

/** The only variables accepted by the projection formulas: the radius and k_h. */
export const PROJECTION_VARIABLES: readonly string[] = [RADIUS_VARIABLE, VARIABLE_KH];

/** Is it «same projections as another gauge» and not an own table? */
export function isProjectionReference(projections: OwnProjections | ProjectionReference): projections is ProjectionReference {
  return 'same_projections_as' in projections;
}

/** The table of a new gauge: two brackets with everything at 0. The limit, at 0, is flagged until it is written. */
export function initialProjections(): ProjectionTable {
  return { limits: [0], rows: [{ inside: 0, outside: 0 }, { inside: 0, outside: 0 }] };
}

/** Does the value carry the term kh? Only a formula that can be read, with kh, carries it. */
export function usesKhInProjection(value: Value): boolean {
  if (typeof value !== 'string') return false;
  const compiled = compileFormula(value, PROJECTION_VARIABLES);
  return compiled.ok && compiled.variables.includes(VARIABLE_KH);
}

/** Does the table have height brackets (h_CR)? */
export function hasHeightBrackets(projections: OwnProjections): projections is ProjectionTableByHeight {
  return 'hcr_limits' in projections;
}

/** The radius tables of some projections: a single one, or one per height bracket, from the lowest height to the highest. */
export function radiusTables(projections: OwnProjections): ProjectionTable[] {
  return hasHeightBrackets(projections) ? projections.tables : [projections];
}

/** Index of the height bracket to which h_CR belongs: each limit belongs to the lower bracket (`h_CR ≤ limit`). */
export function heightBracketOf(limits: readonly number[], hCR: number): number {
  return limits.filter((limit) => hCR > limit).length;
}

/** The radius table that applies at height h_CR: the only one, or that of its height bracket. It may not exist if the table is malformed. */
export function radiusTableAt(projections: OwnProjections, hCR: number): ProjectionTable | undefined {
  return hasHeightBrackets(projections) ? projections.tables[heightBracketOf(projections.hcr_limits, hCR)] : projections;
}

/** Does any formula of the table carry kh? Then the gauge needs its k_h table. */
export function usesKhInProjections(projections: OwnProjections): boolean {
  return radiusTables(projections).some((table) => table.rows.some((row) => CURVES.some((curve) => usesKhInProjection(row[curve]))));
}
