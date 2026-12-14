// Problems of a track parameter collection. A collection without problems can be queried without surprises: each parameter gives a value for any
// scenario within the declared ranges. Problems are codes with their location, and the interface translates them.
import { TRACK_PARAMETER_CATALOG, criterionOf, definitionOf, criterionOrder } from './catalog';
import {
  type TrackParameterCollection,
  fromOf,
  K_DIRECTIONS,
  K_POINTS,
  isLeaf,
  isIntervalNode,
  type TrackParameterGroup,
  type ListCriterion,
  type TreeNode,
  type IntervalTreeNode,
  type ListTreeNode,
  type Parameter,
  type Branching,
} from './model';

/** Where a problem is: the parameter and the path inside its tree (branch or segment of each criterion). */
export type Step = { criterion: string; branch: number } | { criterion: string; segment: number };

export interface Location {
  parameter?: string;
  path: readonly Step[];
}

export type ProblemCode =
  | 'no_groups'
  | 'group_without_name'
  | 'group_repeated'
  | 'parameter_repeated'
  | 'parameter_out_of_catalog'
  | 'missing_parameter'
  | 'unknown_criterion'
  | 'criterion_out_of_order'
  | 'criterion_of_other_type'
  | 'empty_branch'
  | 'non_contiguous_branch'
  | 'unknown_value'
  | 'value_in_several_branches'
  | 'value_without_branch'
  | 'branching_repeated'
  | 'branching_unused'
  | 'branching_missing'
  | 'no_segments'
  | 'segment_not_increasing'
  | 'segment_not_integer'
  | 'open_segment_not_last'
  | 'last_segment_closed'
  | 'number_of_segments'
  | 'invalid_value'
  | 'non_positive_value'
  | 'safety_non_positive';

export interface Problem {
  code: ProblemCode;
  where: Location;
  /** The identifier, value or number concerned, if any. */
  detail?: string;
}

const IN_COLLECTION: Location = { path: [] };

function repeated(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

/** What the review of a tree needs: the branchings of the parameter. */
interface Context {
  branchings: ReadonlyMap<string, Branching>;
  /** Interval criteria that appear in the tree, to detect unused branchings. */
  used: Set<string>;
}

function inStep(where: Location, step: Step): Location {
  return { ...where, path: [...where.path, step] };
}

/** The segments of a branching are integers, contiguous and increasing from the minimum, and the last one is open. */
function branchingProblems(t: Branching, where: Location): Problem[] {
  const criterion = criterionOf(t.criterion);
  if (!criterion) return [{ code: 'unknown_criterion', where, detail: t.criterion }];
  if (criterion.type !== 'intervals') return [{ code: 'criterion_of_other_type', where, detail: t.criterion }];
  if (t.segments.length === 0) return [{ code: 'no_segments', where, detail: t.criterion }];
  const last = t.segments.length - 1;
  const closed: Problem[] = t.segments[last]!.up_to === null ? [] : [{ code: 'last_segment_closed', where: inStep(where, { criterion: t.criterion, segment: last }) }];
  return [...closed, ...t.segments.flatMap((limit, k): Problem[] => {
    const inSegment = inStep(where, { criterion: t.criterion, segment: k });
    if (limit.up_to === null) return k === t.segments.length - 1 ? [] : [{ code: 'open_segment_not_last', where: inSegment }];
    if (Number.isFinite(limit.up_to) && !Number.isInteger(limit.up_to)) return [{ code: 'segment_not_integer', where: inSegment, detail: String(limit.up_to) }];
    const increasing = Number.isFinite(limit.up_to) && limit.up_to > fromOf(t.segments, k, criterion.minimum);
    return increasing ? [] : [{ code: 'segment_not_increasing', where: inSegment, detail: String(limit.up_to) }];
  })];
}

/** A value of the tables is valid if it is a positive number. */
export const isValidValue = (value: number): boolean => Number.isFinite(value) && value > 0;

/**
 * Problems that the editor flags on the cell itself (with a red background) and does not repeat in the list: values that are not positive and badly
 * placed speed segments. The rest has no cell, and goes in the list.
 */
export const CELL_PROBLEMS: ReadonlySet<ProblemCode> = new Set<ProblemCode>([
  'invalid_value',
  'non_positive_value',
  'safety_non_positive',
  'segment_not_increasing',
  'segment_not_integer',
  'open_segment_not_last',
]);

/** A value of the tables is a positive number. */
function valueProblems(value: number, where: Location, detail?: string): Problem[] {
  const having = detail === undefined ? {} : { detail };
  if (!Number.isFinite(value)) return [{ code: 'invalid_value', where, ...having }];
  return isValidValue(value) ? [] : [{ code: detail === undefined ? 'non_positive_value' : 'safety_non_positive', where, ...having }];
}

/** The safety factors K and k' are positive numbers; the detail says which one (`K.lateral.pt`, `pantograph_k`). */
function safetyProblems(s: TrackParameterGroup['safety']): Problem[] {
  const k = K_DIRECTIONS.flatMap((d) => K_POINTS.flatMap((p) => valueProblems(s.K[d][p], IN_COLLECTION, `K.${d}.${p}`)));
  return [...k, ...valueProblems(s.pantograph_k, IN_COLLECTION, 'pantograph_k')];
}

function nodeProblems(n: TreeNode, where: Location, minimumOrder: number, ctx: Context): Problem[] {
  if (isLeaf(n)) return valueProblems(n.value, where);
  const criterion = criterionOf(n.criterion);
  if (!criterion) return [{ code: 'unknown_criterion', where, detail: n.criterion }];
  const order = criterionOrder(n.criterion);
  // In each path, the criteria appear only once and in catalogue order.
  if (order < minimumOrder) return [{ code: 'criterion_out_of_order', where, detail: n.criterion }];
  if ((criterion.type === 'intervals') !== isIntervalNode(n)) return [{ code: 'criterion_of_other_type', where, detail: n.criterion }];
  return isIntervalNode(n)
    ? segmentProblems(n, where, order + 1, ctx)
    : branchProblems(n as ListTreeNode, criterion as ListCriterion, where, order + 1, ctx);
}

/**
 * The branches of a list criterion share out its values: each value in a single branch and none without a branch. Each branch covers contiguous
 * values of the criterion and in its order, because in the editor it is a merged cell.
 */
function branchProblems(n: ListTreeNode, criterion: ListCriterion, where: Location, next: number, ctx: Context): Problem[] {
  const problems: Problem[] = [];
  const position = new Map(criterion.values.map((v, i) => [v, i]));
  const seen = new Set<string>();
  n.branches.forEach((branch, k) => {
    const inBranch = inStep(where, { criterion: n.criterion, branch: k });
    if (branch.values.length === 0) problems.push({ code: 'empty_branch', where: inBranch });
    for (const v of branch.values) {
      if (!position.has(v)) problems.push({ code: 'unknown_value', where: inBranch, detail: v });
      else if (seen.has(v)) problems.push({ code: 'value_in_several_branches', where: inBranch, detail: v });
      seen.add(v);
    }
    const positions = branch.values.map((v) => position.get(v)).filter((p) => p !== undefined);
    if (positions.some((p, i) => i > 0 && p !== positions[i - 1]! + 1)) problems.push({ code: 'non_contiguous_branch', where: inBranch });
    problems.push(...nodeProblems(branch.tree, inBranch, next, ctx));
  });
  for (const v of criterion.values) {
    if (!seen.has(v)) problems.push({ code: 'value_without_branch', where, detail: v });
  }
  return problems;
}

/** One subtree per segment of the branching the parameter declares for this criterion. */
function segmentProblems(n: IntervalTreeNode, where: Location, next: number, ctx: Context): Problem[] {
  ctx.used.add(n.criterion);
  const branching = ctx.branchings.get(n.criterion);
  if (!branching) return [{ code: 'branching_missing', where, detail: n.criterion }];
  if (n.segments.length !== branching.segments.length) {
    return [{ code: 'number_of_segments', where, detail: `${n.segments.length}/${branching.segments.length}` }];
  }
  return n.segments.flatMap((tree, k) => nodeProblems(tree, inStep(where, { criterion: n.criterion, segment: k }), next, ctx));
}

function parameterProblems(p: Parameter): Problem[] {
  const where: Location = { parameter: p.id, path: [] };
  const ctx: Context = { branchings: new Map(), used: new Set() };
  const problems: Problem[] = [];
  for (const t of p.branchings) {
    if (ctx.branchings.has(t.criterion)) {
      problems.push({ code: 'branching_repeated', where, detail: t.criterion });
      continue;
    }
    (ctx.branchings as Map<string, Branching>).set(t.criterion, t);
    problems.push(...branchingProblems(t, where));
  }
  problems.push(...nodeProblems(p.tree, where, 0, ctx));
  for (const criterion of ctx.branchings.keys()) {
    if (!ctx.used.has(criterion)) problems.push({ code: 'branching_unused', where, detail: criterion });
  }
  return problems;
}

export function groupProblems(c: TrackParameterGroup): Problem[] {
  const problems: Problem[] = [];
  for (const id of repeated(c.parameters.map((p) => p.id))) problems.push({ code: 'parameter_repeated', where: IN_COLLECTION, detail: id });
  for (const p of c.parameters) if (!definitionOf(p.id)) problems.push({ code: 'parameter_out_of_catalog', where: IN_COLLECTION, detail: p.id });
  for (const d of TRACK_PARAMETER_CATALOG) if (!c.parameters.some((p) => p.id === d.id)) problems.push({ code: 'missing_parameter', where: IN_COLLECTION, detail: d.id });
  for (const p of c.parameters) problems.push(...parameterProblems(p));
  problems.push(...safetyProblems(c.safety));
  return problems;
}

/**
 * Problems of the collection itself: no groups, or groups without a name or with the same name (the name identifies them). Those of each group are
 * given by `groupProblems`.
 */
export function collectionProblems(c: TrackParameterCollection): Problem[] {
  if (c.groups.length === 0) return [{ code: 'no_groups', where: IN_COLLECTION }];
  const names = c.groups.map((g) => g.name.trim());
  return [
    ...names.flatMap((n, i): Problem[] => (n === '' ? [{ code: 'group_without_name', where: IN_COLLECTION, detail: String(i + 1) }] : [])),
    ...repeated(names.filter((n) => n !== '')).map((n): Problem => ({ code: 'group_repeated', where: IN_COLLECTION, detail: n })),
  ];
}
