// What is computed with the rules of a gauge (SPEC.md, section 6): which basic data a reference points to, the value of k_h at a height and that of
// s0. Pure functions.
import { evaluateValue } from '../formula';
import { isReference, HEIGHT_VARIABLE, VARIABLE_KH } from './basicData';
import type { GaugeCollection, Curve, BasicData, Gauge, VerticalProjection, OwnProjections, KhTable, ProjectionTable, VerticalProjectionTable } from './model';
import { PARTS_SEPARATION_HEIGHT, H_RANGES } from './ranges';
import { axisPoint } from './rules';
import { isProjectionReference, radiusTableAt, RADIUS_VARIABLE } from './projections';
import { isVerticalReference, VERTICAL_RADIUS_VARIABLE } from './verticalProjections';

/** Why some data that are a reference cannot be resolved. */
export type ReferenceResolutionError = 'missing' | 'not_owned';

export type ResolvedData = { ok: true; data: BasicData } | { ok: false; error: ReferenceResolutionError; gauge: string };

/**
 * The basic data of gauge `i`: its own or, if it is a reference, those of the gauge it refers to, which must exist and have own data (a reference
 * cannot point to another one: so there are no cycles).
 */
export function resolveData(c: GaugeCollection, i: number): ResolvedData {
  const data = c.gauges[i]?.rules.data;
  if (!data) return { ok: false, error: 'missing', gauge: '' };
  if (!isReference(data)) return { ok: true, data };
  const target = c.gauges.find((g) => g.type === c.gauges[i]!.type && g.name === data.same_data_as);
  if (!target) return { ok: false, error: 'missing', gauge: data.same_data_as };
  return isReference(target.rules.data) ? { ok: false, error: 'not_owned', gauge: target.name } : { ok: true, data: target.rules.data };
}

export type ResolvedProjections = { ok: true; table: OwnProjections } | { ok: false; error: ReferenceResolutionError; gauge: string };

/** The projections table of gauge `i`: its own or, if it is a reference, that of the gauge it refers to, which must exist and have its own table. */
export function resolveProjections(c: GaugeCollection, i: number): ResolvedProjections {
  const projections = c.gauges[i]?.rules.projections;
  if (!projections) return { ok: false, error: 'missing', gauge: '' };
  if (!isProjectionReference(projections)) return { ok: true, table: projections };
  const target = c.gauges.find((g) => g.type === c.gauges[i]!.type && g.name === projections.same_projections_as);
  if (!target) return { ok: false, error: 'missing', gauge: projections.same_projections_as };
  return isProjectionReference(target.rules.projections) ? { ok: false, error: 'not_owned', gauge: target.name } : { ok: true, table: target.rules.projections };
}

export type ResolvedVerticals = { ok: true; table: VerticalProjectionTable } | { ok: false; error: ReferenceResolutionError; gauge: string };

/**
 * The formulas of the vertical projections of gauge `i`: its own or, if it is a reference, those of the gauge of its type it refers to, which must
 * exist and have its own. Fails as `missing` if the type has no vertical projections.
 */
export function resolveVerticals(c: GaugeCollection, i: number): ResolvedVerticals {
  const origin = c.gauges[i];
  const verticals = origin?.rules.vertical_projections;
  if (!origin || !verticals) return { ok: false, error: 'missing', gauge: '' };
  if (!isVerticalReference(verticals)) return { ok: true, table: verticals };
  const target = c.gauges.find((g) => g.type === origin.type && g.name === verticals.same_vertical_projections_as);
  if (!target?.rules.vertical_projections) return { ok: false, error: 'missing', gauge: verticals.same_vertical_projections_as };
  const own = target.rules.vertical_projections;
  return isVerticalReference(own) ? { ok: false, error: 'not_owned', gauge: target.name } : { ok: true, table: own };
}

/** The domain of a k_h table: the heights h_CR it covers. */
export interface KhDomain {
  min: number;
  max: number;
}

/**
 * The domain of the k_h table of a gauge, fixed and not changed by the user: in the upper parts, from 0,4 m (the height that separates the lower
 * parts from the upper ones) to the PT height, the maximum height of the gauge; in the lower parts, from 0 to 0,4 m. null if the type has no k_h
 * table (the pantograph) or the upper-parts gauge has no PT.
 */
export function khDomain(g: Gauge): KhDomain | null {
  return KH_DOMAINS[g.type](g);
}

/** The domain by type: the upper parts, from 0,4 m to the PT height; the lower ones, from 0 to 0,4 m; the pantograph has no table. */
const KH_DOMAINS: Record<Gauge['type'], (g: Gauge) => KhDomain | null> = {
  upper_parts: (g) => {
    const axis = axisPoint(g.points, g.type);
    return axis ? { min: PARTS_SEPARATION_HEIGHT, max: axis.h } : null;
  },
  lower_parts: () => ({ min: 0, max: PARTS_SEPARATION_HEIGHT }),
  pantograph: () => null,
};

/**
 * The ends between which the limits of the height brackets of the lateral projections must fall: the domain of the k_h table (upper and lower parts)
 * or, for the pantograph, which has none, the range of its heights. In the upper parts, the bottom end goes down to the lowest point of the gauge if
 * it is below 0,4 m (BE1 reaches 0,1 m). null if it is not known (upper parts without PT).
 */
export function projectionHeightDomain(g: Gauge): KhDomain | null {
  if (g.type === 'pantograph') return { min: H_RANGES.pantograph.min, max: H_RANGES.pantograph.max };
  const domain = khDomain(g);
  if (!domain || g.type !== 'upper_parts') return domain;
  return { min: Math.min(domain.min, ...g.points.map((p) => p.h).filter(Number.isFinite)), max: domain.max };
}

/** Index of the bracket of the table to which a height belongs: each limit belongs to the upper bracket. */
export function bracketOf(limits: readonly number[], hCR: number): number {
  return limits.filter((limit) => hCR >= limit).length;
}

/** k_h at height h_CR, according to the table. NaN if the formula of the bracket is not valid. */
export function khValue(kh: KhTable, hCR: number): number {
  const value = kh.values[bracketOf(kh.limits, hCR)];
  return value === undefined ? Number.NaN : evaluateValue(value, { [HEIGHT_VARIABLE]: hCR });
}

/** s0 at height h_CR: the written number or, if it is a formula, evaluated with the k_h of the table at that height. NaN if k_h is needed and there is no table. */
export function s0Value(data: BasicData, kh: KhTable | undefined, hCR: number): number {
  if (typeof data.s0 === 'number') return data.s0;
  return kh ? evaluateValue(data.s0, { [VARIABLE_KH]: khValue(kh, hCR) }) : Number.NaN;
}

/**
 * The lateral projection by the curve (S_R,i or S_R,a) at a radius R: the formula of the radius bracket to which R belongs (inside the height bracket
 * of h_CR, if the table has them), with R and with the k_h of the table at height h_CR. NaN if the formula is not valid or k_h is needed and there is
 * no table.
 */
export function projectionValue(table: OwnProjections, kh: KhTable | undefined, curve: Curve, radius: number, hCR: number): number {
  const ofRadii = radiusTableAt(table, hCR);
  return ofRadii ? projectionValueWithKh(ofRadii, kh ? khValue(kh, hCR) : Number.NaN, curve, radius) : Number.NaN;
}

/** The same with k_h already computed at the relevant height (NaN if there is no table), so as not to look it up again for every radius. */
export function projectionValueWithKh(table: ProjectionTable, givenKhValue: number, curve: Curve, radius: number): number {
  const row = table.rows[bracketOf(table.limits, radius)];
  if (!row) return Number.NaN;
  return evaluateValue(row[curve], { [RADIUS_VARIABLE]: radius, [VARIABLE_KH]: givenKhValue });
}

/**
 * The projection due to track gauge widening, S_l = [l − l_nom]₍>0₎ / 2: the positive part of the difference between the track gauge l and the
 * nominal one, shared out on each side. Its formula is the same for all gauges and is not stored in the rules.
 */
export function trackGaugeWideningProjection(l: number, lnom: number): number {
  return Math.max(l - lnom, 0) / 2;
}

/**
 * The vertical projection (downwards, S_v,u, or upwards, S_v,o) at a vertical radius Rv and at the height h_CR of the point: the formula of the gauge
 * with those two variables. The lower one usually carries the minimum with h_CR (`min(hCR;50/Rv)`) so that the point does not go below zero. NaN if
 * the gauge does not have that projection or the formula is not valid.
 */
export function verticalProjectionValue(table: VerticalProjectionTable, which: VerticalProjection, verticalRadius: number, hCR: number): number {
  const value = table[which];
  return value === undefined ? Number.NaN : evaluateValue(value, { [VERTICAL_RADIUS_VARIABLE]: verticalRadius, [HEIGHT_VARIABLE]: hCR });
}
