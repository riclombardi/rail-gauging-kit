// Problems of the pantograph gauges of a collection and of the gauges that refer to them (SPEC.md, section 6). They are codes with their location, and
// the interface translates them.
import { compileFormula } from '../formula';
import type { GaugeCollection, PantographGauge } from './model';
import { PANTOGRAPH_DATA_CATALOG, PANTOGRAPH_PROJECTION_VARIABLES } from './pantograph';
import type { Problem } from './validation';

function dataProblems({ data }: PantographGauge, k: number): Problem[] {
  const problems = PANTOGRAPH_DATA_CATALOG.flatMap(({ id, signed }): Problem[] => {
    const where = { pantograph: k, pantographDatum: id };
    if (!Number.isFinite(data[id])) return [{ code: 'invalid_datum', where }];
    return data[id] <= 0 && !signed ? [{ code: 'non_positive_datum', where }] : [];
  });
  // The width is interpolated between the two heights, so the upper one must be above the lower one.
  if (data.hu > 0 && data.ho > 0 && data.ho <= data.hu) problems.push({ code: 'pantograph_heights_order', where: { pantograph: k, pantographDatum: 'ho' } });
  return problems;
}

function projectionProblems({ projection }: PantographGauge, k: number): Problem[] {
  const where = { pantograph: k };
  if (typeof projection === 'string' ? !compileFormula(projection, PANTOGRAPH_PROJECTION_VARIABLES).ok : !Number.isFinite(projection)) return [{ code: 'pantograph_projection_invalid', where }];
  return projection === 0 ? [{ code: 'pantograph_projection_unwritten', where }] : [];
}

/** Can it be calculated with: do its data and its projection have no problems? */
export function isComplete(p: PantographGauge): boolean {
  return dataProblems(p, 0).length === 0 && projectionProblems(p, 0).length === 0;
}

/** The problems of the pantograph gauges themselves: empty or repeated names, data and projection. */
function pantographGaugeProblems(c: GaugeCollection): Problem[] {
  const names = c.pantographs.map((p) => p.name.trim());
  const repeated = [...new Set(names.filter((n, k) => n !== '' && names.indexOf(n) !== k))];
  return [
    ...names.flatMap((n, k): Problem[] => (n === '' ? [{ code: 'gauge_without_name', where: { pantograph: k }, detail: String(k + 1) }] : [])),
    ...repeated.map((n): Problem => ({ code: 'gauge_repeated', where: {}, detail: n })),
    ...c.pantographs.flatMap((p, k) => [...dataProblems(p, k), ...projectionProblems(p, k)]),
  ];
}

/** The problems of the reference of each gauge: only the upper parts have it, and it must exist. Not having one, or not admitting it, is not a problem. */
function assignmentProblems(c: GaugeCollection): Problem[] {
  return c.gauges.flatMap((g, i): Problem[] => {
    if (g.pantograph === undefined) return [];
    if (g.type !== 'upper_parts') return [{ code: 'pantograph_not_applicable', where: { gauge: i } }];
    return g.pantograph === null || c.pantographs.some((p) => p.name === g.pantograph) ? [] : [{ code: 'pantograph_missing', where: { gauge: i }, detail: g.pantograph }];
  });
}

export function pantographProblems(c: GaugeCollection): Problem[] {
  return [...pantographGaugeProblems(c), ...assignmentProblems(c)];
}
