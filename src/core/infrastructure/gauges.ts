// Choice of the reference gauges of a project (SPEC.md, section 6). The upper-parts one can be chosen among all; the lower-parts one, only among
// those with the same nominal track gauge (`lnom`), and if the upper-parts one changes and the lower-parts one stops being compatible, it moves to
// the first one that is, so incompatibility cannot arise by editing. It works with already resolved gauges (`ResolvedGauge`), without the collection
// or its references. Pure functions.
import type { ResolvedGauge } from '../gauges/resolved';
import type { InfrastructureProject } from './model';

/** Nominal widths are compared with this tolerance, in metres. */
const WIDTH_TOLERANCE = 1e-9;

type Type = 'upper_parts' | 'lower_parts';

/** The gauge of that type and name, if it exists. */
export function findGauge(gauges: readonly ResolvedGauge[], type: Type, name: string): ResolvedGauge | undefined {
  return gauges.find((g) => g.type === type && g.name === name);
}

/** The upper-parts gauges, all of them, in collection order. */
export function upperPartsGauges(gauges: readonly ResolvedGauge[]): string[] {
  return gauges.filter((g) => g.type === 'upper_parts').map((g) => g.name);
}

/** Do the two gauges have the same nominal track gauge? false if either does not exist. */
export function areCompatible(gauges: readonly ResolvedGauge[], upper: string, lower: string): boolean {
  const a = findGauge(gauges, 'upper_parts', upper);
  const b = findGauge(gauges, 'lower_parts', lower);
  return a !== undefined && b !== undefined && Math.abs(a.data.lnom - b.data.lnom) <= WIDTH_TOLERANCE;
}

/** The lower-parts gauges with the same nominal track gauge as the given upper-parts one, in collection order. */
export function compatibleLowerPartsGauges(gauges: readonly ResolvedGauge[], upper: string): string[] {
  return gauges.filter((g) => g.type === 'lower_parts' && areCompatible(gauges, upper, g.name)).map((g) => g.name);
}

/**
 * The project with consistent gauges: if the upper-parts one does not exist, the first in the collection, and if the lower-parts one is not
 * compatible with it, the first compatible one (or none, `''`, if there is none). If they already were, nothing changes.
 */
export function correctGauges(p: InfrastructureProject, gauges: readonly ResolvedGauge[]): InfrastructureProject {
  const upper = findGauge(gauges, 'upper_parts', p.upper_parts_gauge) ? p.upper_parts_gauge : (upperPartsGauges(gauges)[0] ?? '');
  const lower = areCompatible(gauges, upper, p.lower_parts_gauge) ? p.lower_parts_gauge : (compatibleLowerPartsGauges(gauges, upper)[0] ?? '');
  return upper === p.upper_parts_gauge && lower === p.lower_parts_gauge ? p : { ...p, upper_parts_gauge: upper, lower_parts_gauge: lower };
}
