// Problems of a gauge collection. A gauge without problems can be drawn and used in calculations. Problems are codes with their location, and the
// interface translates them.
import { MIN_POINTS } from './edit';
import { breaksOrder } from './order';
import { inRange, rangeOf } from './ranges';
import { COORDINATES, type GaugeCollection, type Coordinate, type Curve, type Gauge, type DatumId, type PantographDatumId, type VerticalProjection } from './model';
import { pantographProblems } from './pantographValidation';
import { rulesProblems } from './rulesValidation';

export type ProblemCode =
  | 'no_gauges'
  | 'gauge_without_name'
  | 'gauge_repeated'
  | 'few_points'
  | 'invalid_value'
  | 'out_of_range'
  | 'order_h'
  | 'order_b'
  | 'point_repeated'
  | 'reference_missing'
  | 'reference_not_own'
  | 'kh_unused'
  | 'invalid_datum'
  | 'non_positive_datum'
  | 'invalid_formula'
  | 's0_without_kh'
  | 'kh_without_limits'
  | 'kh_number_of_values'
  | 'kh_limit_invalid'
  | 'kh_limit_not_increasing'
  | 'kh_value_invalid'
  | 'kh_limit_out_of_range'
  | 'projections_heights_without_limits'
  | 'projections_heights_number_of_tables'
  | 'projections_height_limit_invalid'
  | 'projections_height_limit_not_increasing'
  | 'projections_height_limit_out_of_range'
  | 'projections_without_limits'
  | 'projections_number_of_rows'
  | 'projections_limit_invalid'
  | 'projections_limit_not_increasing'
  | 'projections_limit_out_of_range'
  | 'projection_invalid'
  | 'projection_without_kh'
  | 'projections_reference_missing'
  | 'projections_reference_not_own'
  | 'verticals_missing'
  | 'verticals_reference_missing'
  | 'verticals_reference_not_own'
  | 'vertical_projection_invalid'
  | 'vertical_projection_unwritten'
  | 'vertical_projection_not_applicable'
  | 'pantograph_missing'
  | 'pantograph_not_applicable'
  | 'pantograph_heights_order'
  | 'pantograph_projection_invalid'
  | 'pantograph_projection_unwritten';

export interface Location {
  /** Position of the gauge in the collection; missing if the problem is of the whole collection or of a pantograph gauge. */
  gauge?: number;
  /** Position of the pantograph gauge in the collection, if the problem is of one. */
  pantograph?: number;
  /** The datum of the pantograph gauge, if the problem is of one. */
  pantographDatum?: PantographDatumId;
  /** Position of the point in the gauge. */
  point?: number;
  coordinate?: Coordinate;
  /** The basic datum of the rules, if the problem is of one. */
  datum?: DatumId;
  /** The limit between brackets of the k_h table, if the problem is of one. */
  limit?: number;
  /** The bracket of the k_h table, if the problem is of one. */
  bracket?: number;
  /** The height bracket of the projections table (0 is the lowest height) to which the problem belongs; missing if the table has no height brackets. */
  heightBracket?: number;
  /** The limit between height (h_CR) brackets of the projections table, if the problem is of one. */
  heightLimit?: number;
  /** The limit between radius brackets of the projections table, if the problem is of one. */
  radiusLimit?: number;
  /** The vertical projection, if the problem is of one. */
  vertical?: VerticalProjection;
  /** The cell of the projections table, if the problem is of one: its row (the radius bracket) and the curve. */
  projection?: { row: number; curve: Curve };
}

export interface Problem {
  code: ProblemCode;
  where: Location;
  /** The name of the gauge, the value or the number concerned, if any. */
  detail?: string;
}

/** Problems that the editor flags on the cell or row of the points table itself, and does not repeat in the list. */
export const POINT_PROBLEMS: ReadonlySet<ProblemCode> = new Set<ProblemCode>(['invalid_value', 'out_of_range', 'order_h', 'order_b', 'point_repeated']);

function pointProblems(g: Gauge, i: number): Problem[] {
  const problems: Problem[] = [];
  g.points.forEach((p, k) => {
    const previous = g.points[k - 1];
    for (const coordinate of COORDINATES) {
      const value = p[coordinate];
      if (!Number.isFinite(value)) problems.push({ code: 'invalid_value', where: { gauge: i, point: k, coordinate } });
      else if (!inRange(value, rangeOf(g.type, coordinate))) problems.push({ code: 'out_of_range', where: { gauge: i, point: k, coordinate } });
      else if (previous && breaksOrder(g.type, coordinate, previous[coordinate], value)) problems.push({ code: coordinate === 'b' ? 'order_b' : 'order_h', where: { gauge: i, point: k, coordinate } });
    }
    if (previous && previous.b === p.b && previous.h === p.h) problems.push({ code: 'point_repeated', where: { gauge: i, point: k } });
  });
  return problems;
}

/** Problems of the rules that the editor flags on the cell of the data, k_h or projections table itself, or of those of a pantograph gauge. */
export const RULES_PROBLEMS: ReadonlySet<ProblemCode> = new Set<ProblemCode>([
  'invalid_datum',
  'non_positive_datum',
  'invalid_formula',
  's0_without_kh',
  'kh_limit_invalid',
  'kh_limit_not_increasing',
  'kh_limit_out_of_range',
  'kh_value_invalid',
  'projections_height_limit_invalid',
  'projections_height_limit_not_increasing',
  'projections_height_limit_out_of_range',
  'projections_limit_invalid',
  'projections_limit_not_increasing',
  'projections_limit_out_of_range',
  'projection_invalid',
  'projection_without_kh',
  'vertical_projection_invalid',
  'vertical_projection_unwritten',
  'pantograph_heights_order',
  'pantograph_projection_invalid',
  'pantograph_projection_unwritten',
]);

/** Problems of a gauge, which is at position `i` of its collection. */
export function gaugeProblems(g: Gauge, i: number): Problem[] {
  const few: Problem[] = g.points.length < MIN_POINTS ? [{ code: 'few_points', where: { gauge: i }, detail: g.name }] : [];
  return [...few, ...pointProblems(g, i)];
}

/** Problems of the collection itself (no gauges, empty or repeated names) those of each gauge and those of the pantograph gauges. */
export function collectionProblems(c: GaugeCollection): Problem[] {
  if (c.gauges.length === 0) return [{ code: 'no_gauges', where: {} }];
  const names = c.gauges.map((g) => g.name.trim());
  // A name is repeated if two gauges of the same type carry it: there can be an upper-parts `GEE10` and a lower-parts one.
  const keys = c.gauges.map((g, i) => `${g.type}\u0000${names[i]}`);
  const repeated = [...new Set(names.filter((n, i) => n !== '' && keys.indexOf(keys[i]!) !== i))];
  return [
    ...names.flatMap((n, i): Problem[] => (n === '' ? [{ code: 'gauge_without_name', where: { gauge: i }, detail: String(i + 1) }] : [])),
    ...repeated.map((n): Problem => ({ code: 'gauge_repeated', where: {}, detail: n })),
    ...c.gauges.flatMap(gaugeProblems),
    ...c.gauges.flatMap((_, i) => rulesProblems(c, i)),
    ...pantographProblems(c),
  ];
}
