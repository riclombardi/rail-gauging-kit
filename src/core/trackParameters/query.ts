// Query of a track parameter collection. `prepareQuery` turns each tree into a function once: list criteria become a direct-access index and
// interval criteria a search in their segments. The usual thing is to resolve all the parameters once per scenario (`resolveScenario`) and have the
// calculation use the result, without querying the collection again.
import {
  fromOf,
  isLeaf,
  isIntervalNode,
  type TrackParameterGroup,
  type TreeNode,
  type SegmentLimit,
  type IntervalTreeNode,
  type ListTreeNode,
} from './model';
import { criterionOf } from './catalog';
import type { Step } from './validation';

/** Value of each criterion in the scenario: the identifier of the value in list criteria, a number in interval criteria. */
export type Scenario = Readonly<Record<string, string | number>>;

export type QueryError =
  | { code: 'unknown_parameter'; parameter: string }
  | { code: 'missing_criterion'; criterion: string }
  | { code: 'unexpected_value'; criterion: string; value: string | number }
  | { code: 'out_of_range'; criterion: string; value: number };

/** The value and the path of the tree it comes from, so as to be able to show where it comes from. */
export type Resolution = { ok: true; value: number; path: readonly Step[] } | { ok: false; error: QueryError };

export interface ResolvedScenario {
  values: Readonly<Record<string, number>>;
  errors: Readonly<Record<string, QueryError>>;
}

export interface TrackParameterQuery {
  readonly parameters: readonly string[];
  resolver(parameter: string, scenario: Scenario): Resolution;
  resolveScenario(scenario: Scenario): ResolvedScenario;
}

type Resolver = (scenario: Scenario, path: Step[]) => Resolution;

/** What is needed to prepare the tree of a parameter: the branchings of the parameter. */
interface Context {
  branchings: ReadonlyMap<string, readonly SegmentLimit[]>;
}

function prepare(n: TreeNode, ctx: Context): Resolver {
  if (isLeaf(n)) {
    const value = n.value;
    return (_, path) => ({ ok: true, value, path });
  }
  return isIntervalNode(n) ? prepareSegments(n, ctx) : prepareBranches(n as ListTreeNode, ctx);
}

function prepareBranches(n: ListTreeNode, ctx: Context): Resolver {
  const index = new Map<string, { branch: number; resolver: Resolver }>();
  n.branches.forEach((branch, k) => {
    const resolver = prepare(branch.tree, ctx);
    for (const v of branch.values) index.set(v, { branch: k, resolver });
  });
  const criterion = n.criterion;
  return (scenario, path) => {
    const value = scenario[criterion];
    if (value === undefined) return { ok: false, error: { code: 'missing_criterion', criterion } };
    const target = typeof value === 'string' ? index.get(value) : undefined;
    if (!target) return { ok: false, error: { code: 'unexpected_value', criterion, value } };
    path.push({ criterion, branch: target.branch });
    return target.resolver(scenario, path);
  };
}

/**
 * Segment of the parameter in which the value falls: the first whose end reaches it (if it coincides with the end, only if it includes it). -1 if it
 * is below the minimum or above the last closed segment.
 */
function segmentOf(limits: readonly SegmentLimit[], minimum: number, value: number): number {
  if (value < fromOf(limits, 0, minimum)) return -1;
  return limits.findIndex((t) => t.up_to === null || value < t.up_to || (value === t.up_to && t.included));
}

function prepareSegments(n: IntervalTreeNode, ctx: Context): Resolver {
  const definition = criterionOf(n.criterion);
  const minimum = definition?.type === 'intervals' ? definition.minimum : 0;
  const limits = ctx.branchings.get(n.criterion) ?? [];
  const resolvers = n.segments.map((t) => prepare(t, ctx));
  const criterion = n.criterion;
  return (scenario, path) => {
    const value = scenario[criterion];
    if (value === undefined) return { ok: false, error: { code: 'missing_criterion', criterion } };
    if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, error: { code: 'unexpected_value', criterion, value } };
    const k = segmentOf(limits, minimum, value);
    const resolver = resolvers[k];
    if (!resolver) return { ok: false, error: { code: 'out_of_range', criterion, value } };
    path.push({ criterion, segment: k });
    return resolver(scenario, path);
  };
}

/** Prepares the query of a collection. It must have no problems (see `groupProblems`). */
export function prepareQuery(collection: TrackParameterGroup): TrackParameterQuery {
  const resolvers = new Map(
    collection.parameters.map((p) => {
      const branchings = new Map(p.branchings.map((t) => [t.criterion, t.segments]));
      return [p.id, prepare(p.tree, { branchings })];
    }),
  );
  const parameters = collection.parameters.map((p) => p.id);

  function resolver(parameter: string, scenario: Scenario): Resolution {
    const r = resolvers.get(parameter);
    return r ? r(scenario, []) : { ok: false, error: { code: 'unknown_parameter', parameter } };
  }

  return {
    parameters,
    resolver,
    resolveScenario(scenario) {
      const values: Record<string, number> = {};
      const errors: Record<string, QueryError> = {};
      for (const p of parameters) {
        const r = resolver(p, scenario);
        if (r.ok) values[p] = r.value;
        else errors[p] = r.error;
      }
      return { values, errors };
    },
  };
}
