// Problems of the rules associated with a gauge (SPEC.md, section 6): its basic data, the «same data as» references and the k_h table. They are codes
// with their location, and the interface translates them. Those that have a cell in the editor (a datum, a limit, the value of a bracket) are flagged
// on it, and the rest go in the problems list.
import { compileFormula } from '../formula';
import { projectionHeightDomain, khDomain, resolveData, resolveProjections, resolveVerticals, type KhDomain } from './kinematics';
import { BASIC_DATA_CATALOG, isOptionalDatum, isReference, hasKh, usesKh, HEIGHT_VARIABLE, VARIABLE_KH } from './basicData';
import { CURVES, type GaugeCollection, type OwnProjections, type KhTable, type ProjectionTable } from './model';
import { isVerticalReference, verticalProjectionsOf, hasVerticalProjections, VERTICAL_VARIABLES } from './verticalProjections';
import { isProjectionReference, hasHeightBrackets, usesKhInProjection, usesKhInProjections, radiusTables, PROJECTION_VARIABLES } from './projections';
import type { Problem } from './validation';

/** The problems of the rules of gauge `i`. */
export function rulesProblems(c: GaugeCollection, i: number): Problem[] {
  const g = c.gauges[i];
  if (!g) return [];
  const { data, kh } = g.rules;
  const problems: Problem[] = [];

  // Own basic data: positive numbers, and s0 also a formula in kh. Those of a reference are checked in the gauge it points to.
  if (!isReference(data)) {
    for (const { id } of BASIC_DATA_CATALOG) {
      const value = data[id];
      if (value === undefined && isOptionalDatum(g.type, id)) continue; // an optional datum may be absent
      const where = { gauge: i, datum: id };
      if (typeof value === 'string') {
        if (!compileFormula(value, [VARIABLE_KH]).ok) problems.push({ code: 'invalid_formula', where });
      } else if (typeof value !== 'number' || !Number.isFinite(value)) problems.push({ code: 'invalid_datum', where });
      else if (value <= 0) problems.push({ code: 'non_positive_datum', where });
    }
  }

  // The k_h table exists if and only if the s0 of the data, own or those of the gauge it refers to, carries kh.
  const resolved = resolveData(c, i);
  if (!resolved.ok) {
    problems.push({ code: `reference_${resolved.error === 'missing' ? 'missing' : 'not_own'}`, where: { gauge: i }, detail: resolved.gauge });
  } else {
    const usesS0 = usesKh(resolved.data.s0);
    if (usesS0 && !kh) problems.push({ code: 's0_without_kh', where: { gauge: i, datum: 's0' } });
    const effective = resolveProjections(c, i);
    if (!usesS0 && !(effective.ok && usesKhInProjections(effective.table)) && kh) problems.push({ code: 'kh_unused', where: { gauge: i } });
  }

  if (kh && !hasKh(g.type)) problems.push({ code: 'kh_not_applicable', where: { gauge: i } });
  if (kh) problems.push(...khProblems(i, kh, khDomain(g)));
  problems.push(...projectionProblems(c, i, !!kh, resolved.ok ? resolved.data.Rmin : null));
  problems.push(...verticalProblems(c, i));
  return problems;
}

function khProblems(i: number, kh: KhTable, domain: KhDomain | null): Problem[] {
  if (kh.limits.length === 0) return [{ code: 'kh_without_limits', where: { gauge: i } }];
  if (kh.values.length !== kh.limits.length + 1) return [{ code: 'kh_number_of_values', where: { gauge: i }, detail: `${kh.values.length}/${kh.limits.length + 1}` }];
  const problems: Problem[] = [];
  kh.limits.forEach((limit, k) => {
    const where = { gauge: i, limit: k };
    if (!Number.isFinite(limit)) problems.push({ code: 'kh_limit_invalid', where });
    else if (domain && (limit <= domain.min || limit >= domain.max)) problems.push({ code: 'kh_limit_out_of_range', where });
    else if (k > 0 && limit <= kh.limits[k - 1]!) problems.push({ code: 'kh_limit_not_increasing', where });
  });
  kh.values.forEach((value, k) => {
    const where = { gauge: i, bracket: k };
    if (typeof value === 'string' ? !compileFormula(value, [HEIGHT_VARIABLE]).ok : !Number.isFinite(value)) problems.push({ code: 'kh_value_invalid', where });
  });
  return problems;
}

/**
 * The problems of the projections table of gauge `i`. If it is a reference, those of the table (limits, formulas) belong to the gauge it points to,
 * and here we only check that it resolves and that formulas with kh have a k_h table (`hasKh`). `minimumRadius` is the R_min of the basic data (null
 * if they do not resolve): the limits between brackets must be greater than it.
 */
function projectionProblems(c: GaugeCollection, i: number, hasKh: boolean, minimumRadius: number | null): Problem[] {
  const own = c.gauges[i]!.rules.projections;
  const resolved = resolveProjections(c, i);
  if (!resolved.ok) return [{ code: `projections_reference_${resolved.error === 'missing' ? 'missing' : 'not_own'}`, where: { gauge: i }, detail: resolved.gauge }];
  if (isProjectionReference(own)) return withoutKhInProjections(i, resolved.table, hasKh);
  const heights = hasHeightBrackets(resolved.table) ? heightProblems(c, i, resolved.table) : [];
  const radii = radiusTables(resolved.table).flatMap((table, heightBracket) => tableProblems(i, table, minimumRadius, hasHeightBrackets(resolved.table) ? heightBracket : undefined));
  return [...heights, ...radii, ...withoutKhInProjections(i, resolved.table, hasKh)];
}

/**
 * The problems of the height brackets of an own table: their limits (like those of the k_h table, inside the h_CR domain, increasing) and that there
 * is one radius table per bracket.
 */
function heightProblems(c: GaugeCollection, i: number, table: { hcr_limits: number[]; tables: ProjectionTable[] }): Problem[] {
  if (table.hcr_limits.length === 0) return [{ code: 'projections_heights_without_limits', where: { gauge: i } }];
  if (table.tables.length !== table.hcr_limits.length + 1) return [{ code: 'projections_heights_number_of_tables', where: { gauge: i }, detail: `${table.tables.length}/${table.hcr_limits.length + 1}` }];
  const domain = projectionHeightDomain(c.gauges[i]!);
  const problems: Problem[] = [];
  table.hcr_limits.forEach((limit, k) => {
    const where = { gauge: i, heightLimit: k };
    if (!Number.isFinite(limit)) problems.push({ code: 'projections_height_limit_invalid', where });
    else if (domain && (limit <= domain.min || limit >= domain.max)) problems.push({ code: 'projections_height_limit_out_of_range', where });
    else if (k > 0 && limit <= table.hcr_limits[k - 1]!) problems.push({ code: 'projections_height_limit_not_increasing', where });
  });
  return problems;
}

/** The formulas of the table that carry kh, in a gauge without a k_h table. */
function withoutKhInProjections(i: number, projections: OwnProjections, hasKh: boolean): Problem[] {
  if (hasKh) return [];
  const byHeight = hasHeightBrackets(projections);
  return radiusTables(projections).flatMap((table, heightBracket) =>
    table.rows.flatMap((row, j) => CURVES.filter((curve) => usesKhInProjection(row[curve])).map((curve): Problem => ({ code: 'projection_without_kh', where: { gauge: i, ...(byHeight ? { heightBracket } : {}), projection: { row: j, curve } } }))));
}

/** The problems of the limits and formulas of an own radius table; `heightBracket` is its height bracket, if the table has them. */
function tableProblems(i: number, table: ProjectionTable, minimumRadius: number | null, heightBracket: number | undefined): Problem[] {
  const en = heightBracket === undefined ? {} : { heightBracket };
  if (table.limits.length === 0) return [{ code: 'projections_without_limits', where: { gauge: i, ...en } }];
  if (table.rows.length !== table.limits.length + 1) return [{ code: 'projections_number_of_rows', where: { gauge: i, ...en }, detail: `${table.rows.length}/${table.limits.length + 1}` }];
  const problems: Problem[] = [];
  table.limits.forEach((limit, k) => {
    const where = { gauge: i, ...en, radiusLimit: k };
    if (!Number.isFinite(limit)) problems.push({ code: 'projections_limit_invalid', where });
    else if (limit <= (minimumRadius !== null && Number.isFinite(minimumRadius) ? minimumRadius : 0)) problems.push({ code: 'projections_limit_out_of_range', where });
    else if (k > 0 && limit <= table.limits[k - 1]!) problems.push({ code: 'projections_limit_not_increasing', where });
  });
  table.rows.forEach((row, j) => {
    for (const curve of CURVES) {
      const value = row[curve];
      const where = { gauge: i, ...en, projection: { row: j, curve } };
      if (typeof value === 'string' ? !compileFormula(value, PROJECTION_VARIABLES).ok : !Number.isFinite(value)) problems.push({ code: 'projection_invalid', where });
    }
  });
  return problems;
}

/**
 * The problems of the vertical projections of gauge `i`: that it has them if its type has them (and not if it does not), that a reference resolves,
 * and in own formulas that each projection of the type is written and can be read with `Rv` and `hCR` as the only variables.
 */
function verticalProblems(c: GaugeCollection, i: number): Problem[] {
  const g = c.gauges[i]!;
  const verticals = g.rules.vertical_projections;
  if (!hasVerticalProjections(g.type)) return verticals ? [{ code: 'verticals_not_applicable', where: { gauge: i } }] : [];
  if (!verticals) return [{ code: 'verticals_missing', where: { gauge: i } }];
  if (isVerticalReference(verticals)) {
    const resolved = resolveVerticals(c, i);
    return resolved.ok ? [] : [{ code: `verticals_reference_${resolved.error === 'missing' ? 'missing' : 'not_own'}`, where: { gauge: i }, detail: resolved.gauge }];
  }
  const applicable = verticalProjectionsOf(g.type);
  const problems: Problem[] = [];
  for (const which of applicable) {
    const value = verticals[which];
    const where = { gauge: i, vertical: which };
    if (value === undefined || (typeof value === 'string' ? !compileFormula(value, VERTICAL_VARIABLES).ok : !Number.isFinite(value))) problems.push({ code: 'vertical_projection_invalid', where });
    else if (value === 0) problems.push({ code: 'vertical_projection_unwritten', where });
  }
  for (const which of Object.keys(verticals) as (keyof typeof verticals)[]) {
    if (!applicable.includes(which)) problems.push({ code: 'vertical_projection_not_applicable', where: { gauge: i, vertical: which } });
  }
  return problems;
}
