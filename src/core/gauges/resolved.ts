// A resolved gauge (SPEC.md, section 6): a gauge with all its rules in place, without references to other gauges or to the collection. The basic
// data, the lateral projections and the vertical projections of a gauge can be a reference to those of another; here they are followed once, and
// whoever calculates receives a self-contained object: `gauge.data.Dmax`, and not a collection, an index and the handling of three kinds of broken
// references. Only `resolveGauge` needs the collection. It shares the objects with the collection, which are never modified (edits return new
// objects), so resolving copies nothing.
import { resolveData, resolveProjections, resolveVerticals } from './kinematics';
import { isComplete } from './pantographValidation';
import type { GaugeCollection, BasicData, GaugePoint, PantographGauge, OwnProjections, KhTable, VerticalProjectionTable, GaugeType } from './model';

/** The pantograph gauge of an upper-parts gauge, or why it cannot be calculated with one. */
export type ResolvedPantograph = { ok: true; gauge: PantographGauge } | { ok: false; reason: 'not_admitted' | 'unassigned' | 'pantograph_missing' | 'pantograph_invalid' };

export interface ResolvedGauge {
  readonly name: string;
  readonly type: GaugeType;
  /** The stored half of the contour, in table order. */
  readonly points: readonly GaugePoint[];
  /** The basic data, own or those of the gauge it referred to. */
  readonly data: BasicData;
  /** The k_h table, which is always the gauge's own; missing if neither `s0` nor its projections carry k_h. */
  readonly kh?: KhTable;
  /** The lateral projections, own or those of the gauge it referred to. */
  readonly projections: OwnProjections;
  /** The vertical projections, own or those of the gauge it referred to. */
  readonly vertical_projections?: VerticalProjectionTable;
  /** Only in the upper parts. */
  readonly pantograph?: ResolvedPantograph;
}

function resolvePantograph(c: GaugeCollection, name: string | null | undefined): ResolvedPantograph {
  if (name === null) return { ok: false, reason: 'not_admitted' };
  if (name === undefined) return { ok: false, reason: 'unassigned' };
  const gauge = c.pantographs.find((p) => p.name === name);
  if (!gauge) return { ok: false, reason: 'pantograph_missing' };
  return isComplete(gauge) ? { ok: true, gauge } : { ok: false, reason: 'pantograph_invalid' };
}

/** Gauge `i` of the collection with its rules resolved; null if it does not exist or some of its references does not resolve. */
export function resolveGauge(c: GaugeCollection, i: number): ResolvedGauge | null {
  const g = c.gauges[i];
  if (!g) return null;
  const data = resolveData(c, i);
  const projections = resolveProjections(c, i);
  if (!data.ok || !projections.ok) return null;
  const verticals = g.rules.vertical_projections === undefined ? null : resolveVerticals(c, i);
  if (verticals && !verticals.ok) return null;
  return {
    name: g.name,
    type: g.type,
    points: g.points,
    data: data.data,
    ...(g.rules.kh ? { kh: g.rules.kh } : {}),
    projections: projections.table,
    ...(verticals?.ok ? { vertical_projections: verticals.table } : {}),
    ...(g.type === 'upper_parts' ? { pantograph: resolvePantograph(c, g.pantograph) } : {}),
  };
}
