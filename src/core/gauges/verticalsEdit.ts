// Edits of the vertical projections of a gauge (SPEC.md, section 6). Like those of the lateral projections, they return a new collection without
// touching the old one and fail with a code from `GaugeEditError`. A formula may be left unwritten (the validation flags it), but one that
// cannot be read cannot be written.
import { compileFormula, type Value } from '../formula';
import { resolveVerticals } from './kinematics';
import { changeGauge, GaugeEditError } from './edit';
import type { GaugeCollection, Gauge, VerticalProjection, VerticalProjectionTable } from './model';
import { isVerticalReference, verticalProjectionsOf, hasVerticalProjections, initialVerticals, VERTICAL_VARIABLES } from './verticalProjections';

/** Changes the own formulas of gauge `i`: fails if the type has no vertical projections or if they are a reference. */
function withVerticals(c: GaugeCollection, i: number, change: (table: VerticalProjectionTable, g: Gauge) => VerticalProjectionTable): GaugeCollection {
  return changeGauge(c, i, (g) => {
    const verticals = g.rules.vertical_projections;
    if (!verticals) throw new GaugeEditError('vertical_projection_not_applicable');
    if (isVerticalReference(verticals)) throw new GaugeEditError('verticals_not_own');
    return { ...g, rules: { ...g.rules, vertical_projections: change(verticals, g) } };
  });
}

/**
 * Writes the formula of a vertical projection: a number or a formula in `Rv` and `hCR`, which is stored in canonical form. Only the projections that
 * the type of the gauge has can be written (the lower parts do not have the upper one).
 */
export function writeVerticalProjection(c: GaugeCollection, i: number, which: VerticalProjection, value: Value): GaugeCollection {
  let saved: Value = value;
  if (typeof value === 'string') {
    const compiled = compileFormula(value, VERTICAL_VARIABLES);
    if (!compiled.ok) throw new GaugeEditError('invalid_formula', compiled.error.code);
    saved = compiled.canonical;
  } else if (!Number.isFinite(value)) throw new GaugeEditError('invalid_value');
  return withVerticals(c, i, (table, g) => {
    if (!verticalProjectionsOf(g.type).includes(which)) throw new GaugeEditError('vertical_projection_not_applicable', which);
    return { ...table, [which]: saved };
  });
}

/** The gauge starts to have its own formulas: if they were a reference, they start as a copy of those they pointed to. If they were already own, nothing changes. */
export function useOwnVerticals(c: GaugeCollection, i: number): GaugeCollection {
  const gauge = c.gauges[i];
  const verticals = gauge?.rules.vertical_projections;
  if (!gauge || !verticals || !isVerticalReference(verticals)) return c;
  const resolved = resolveVerticals(c, i);
  const table = resolved.ok ? structuredClone(resolved.table) : (initialVerticals(gauge.type).vertical_projections as VerticalProjectionTable);
  return changeGauge(c, i, (g) => ({ ...g, rules: { ...g.rules, vertical_projections: table } }));
}

/** The gauges whose formulas gauge `i` can refer to: the others of its type with their own formulas, and none if another one refers to it. */
export function gaugesWithReferableVerticals(c: GaugeCollection, i: number): string[] {
  const origin = c.gauges[i];
  if (!origin || !hasVerticalProjections(origin.type)) return [];
  const referencedBy = c.gauges.some((g) => g.type === origin.type && g.rules.vertical_projections && isVerticalReference(g.rules.vertical_projections) && g.rules.vertical_projections.same_vertical_projections_as === origin.name);
  if (referencedBy) return [];
  return c.gauges.filter((g, k) => k !== i && g.type === origin.type && g.rules.vertical_projections && !isVerticalReference(g.rules.vertical_projections)).map((g) => g.name);
}

/** The gauge refers to the formulas of another, which must have its own (`gaugesWithReferableVerticals`). */
export function useVerticalsOf(c: GaugeCollection, i: number, gauge: string): GaugeCollection {
  if (!gaugesWithReferableVerticals(c, i).includes(gauge)) throw new GaugeEditError('reference_invalid', gauge);
  return changeGauge(c, i, (g) => ({ ...g, rules: { ...g.rules, vertical_projections: { same_vertical_projections_as: gauge } } }));
}
