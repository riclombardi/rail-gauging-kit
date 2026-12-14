// Edits of a track parameter collection (SPEC.md, section 6). Each one returns a new collection without touching the old one, so the undo history
// only stores collections, and never leaves an impossible shape: branches stay contiguous and in order, and each node of an interval criterion keeps
// having one subtree per segment of its parameter. Values can indeed be left half written. Errors are codes, which the interface translates. Adapted
// from the normative edits of alineaciones-planta.
import { TRACK_PARAMETER_CATALOG, criterionOf, criterionOrder } from './catalog';
import {
  fromOf,
  isLeaf,
  isIntervalNode,
  isListNode,
  type TrackParameterGroup,
  type Criterion,
  type IntervalCriterion,
  type ListCriterion,
  type KDirection,
  type SegmentLimit,
  type TreeNode,
  type ListTreeNode,
  type Parameter,
  type KPoint,
  type Branch,
  zeroSafety,
} from './model';
import type { Step } from './validation';

export type EditCode =
  | 'unknown_parameter'
  | 'invalid_path'
  | 'not_a_value'
  | 'invalid_value'
  | 'non_positive_value'
  | 'unknown_criterion'
  | 'already_depends'
  | 'not_dependent'
  | 'single_value_branch'
  | 'no_next_branch'
  | 'segment_missing'
  | 'single_segment'
  | 'up_to_invalid'
  | 'final_segment_open'
  | 'up_to_not_integer'
  | 'segment_too_short'
  | 'group_missing'
  | 'group_without_name'
  | 'group_repeated'
  | 'last_group';

export class EditError extends Error {
  constructor(
    readonly code: EditCode,
    readonly detail?: string,
  ) {
    super(detail === undefined ? code : `${code}: ${detail}`);
  }
}

/** Step of a new segment when the last segment, which is open, is split. */
const OPEN_SEGMENT_STEP = 50;

/**
 * Cut of the two segments a parameter starts with when it comes to depend on an interval criterion: from the minimum to 80 and from 80 onwards. It is
 * only a proposal to edit, not a normative value; if the minimum of the criterion is not below it, the cut is placed 50 above the minimum.
 */
const INITIAL_CUT = 80;

function initialSegments(minimum: number): SegmentLimit[] {
  const cut = INITIAL_CUT > minimum ? INITIAL_CUT : minimum + OPEN_SEGMENT_STEP;
  return [{ up_to: cut, included: true }, { up_to: null, included: true }];
}

const copy = <T>(x: T): T => structuredClone(x);

// --- Access by path ---

function child(n: TreeNode, step: Step): TreeNode {
  if ('branch' in step && isListNode(n) && n.criterion === step.criterion) {
    const branch = n.branches[step.branch];
    if (branch) return branch.tree;
  }
  if ('segment' in step && isIntervalNode(n) && n.criterion === step.criterion) {
    const segment = n.segments[step.segment];
    if (segment) return segment;
  }
  throw new EditError('invalid_path');
}

/** The node a path leads to from the root of the tree. */
export function nodeAt(tree: TreeNode, path: readonly Step[]): TreeNode {
  return path.reduce(child, tree);
}

/** An identical tree with the node the path leads to replaced by `change(node)`. */
function withNodeAt(tree: TreeNode, path: readonly Step[], change: (n: TreeNode) => TreeNode): TreeNode {
  if (path.length === 0) return change(tree);
  const [step, ...rest] = path as [Step, ...Step[]];
  const actual = child(tree, step);
  const fresh = withNodeAt(actual, rest, change);
  if ('branch' in step) {
    const n = tree as ListTreeNode;
    return { ...n, branches: n.branches.map((r, k) => (k === step.branch ? { ...r, tree: fresh } : r)) };
  }
  const n = tree as Extract<TreeNode, { segments: unknown }>;
  return { ...n, segments: n.segments.map((t, k) => (k === step.segment ? fresh : t)) };
}

function parameterOf(c: TrackParameterGroup, id: string): Parameter {
  const p = c.parameters.find((x) => x.id === id);
  if (!p) throw new EditError('unknown_parameter', id);
  return p;
}

function withParameter(c: TrackParameterGroup, id: string, change: (p: Parameter) => Parameter): TrackParameterGroup {
  parameterOf(c, id);
  return { ...c, parameters: c.parameters.map((p) => (p.id === id ? change(p) : p)) };
}

function fixedCriterion(id: string): { criterion: Criterion; order: number } {
  const criterion = criterionOf(id);
  if (!criterion) throw new EditError('unknown_criterion', id);
  return { criterion, order: criterionOrder(id) };
}

/** Applies `change` to every node of the tree, from the leaves towards the root. */
function transform(n: TreeNode, change: (n: TreeNode) => TreeNode): TreeNode {
  if (isLeaf(n)) return change(n);
  if (isListNode(n)) return change({ ...n, branches: n.branches.map((r) => ({ ...r, tree: transform(r.tree, change) })) });
  return change({ ...n, segments: n.segments.map((t) => transform(t, change)) });
}

/** Does the criterion appear in any node of the tree? */
export function dependsOn(tree: TreeNode, criterion: string): boolean {
  if (isLeaf(tree)) return false;
  if (tree.criterion === criterion) return true;
  return isListNode(tree) ? tree.branches.some((r) => dependsOn(r.tree, criterion)) : tree.segments.some((t) => dependsOn(t, criterion));
}

// --- Values ---

/** Writes the value of the leaf the path leads to. */
/** The values of the tables are positive numbers: fails with a code if it is not. */
function requirePositive(value: number): void {
  if (!Number.isFinite(value)) throw new EditError('invalid_value');
  if (value <= 0) throw new EditError('non_positive_value');
}

export function writeValue(c: TrackParameterGroup, id: string, path: readonly Step[], value: number): TrackParameterGroup {
  requirePositive(value);
  return withParameter(c, id, (p) => ({
    ...p,
    tree: withNodeAt(p.tree, path, (n) => {
      if (!isLeaf(n)) throw new EditError('not_a_value');
      return { value };
    }),
  }));
}

// --- Dependencies ---

/** Criterion node with one branch per value (or one subtree per segment), all with a copy of `n`. */
function wrap(n: TreeNode, criterion: Criterion, segments: readonly SegmentLimit[]): TreeNode {
  if (criterion.type === 'list') return { criterion: criterion.id, branches: criterion.values.map((v) => ({ values: [v], tree: copy(n) })) };
  return { criterion: criterion.id, segments: segments.map(() => copy(n)) };
}

/**
 * Makes the parameter depend on the criterion, with the same value in all its cells: in a list criterion, one branch per value; in an interval one,
 * the segments the parameter already had or, if it had none, two segments (from the minimum to 80 and from 80 onwards). The new node is placed where
 * it belongs according to the order of the criteria catalogue.
 */
export function activateDependency(c: TrackParameterGroup, id: string, criterionId: string): TrackParameterGroup {
  const { criterion, order } = fixedCriterion(criterionId);
  return withParameter(c, id, (p) => {
    if (dependsOn(p.tree, criterionId)) throw new EditError('already_depends', criterionId);
    const existing = p.branchings.find((t) => t.criterion === criterionId);
    const segments = existing?.segments ?? (criterion.type === 'intervals' ? initialSegments(criterion.minimum) : []);
    const insert = (n: TreeNode): TreeNode => {
      if (isLeaf(n) || criterionOrder(n.criterion) > order) return wrap(n, criterion, segments);
      if (isListNode(n)) return { ...n, branches: n.branches.map((r) => ({ ...r, tree: insert(r.tree) })) };
      return { ...n, segments: n.segments.map(insert) };
    };
    const branchings = criterion.type === 'intervals' && !existing ? [...p.branchings, { criterion: criterionId, segments }] : p.branchings;
    return { ...p, branchings, tree: insert(p.tree) };
  });
}

function firstChild(n: TreeNode): TreeNode {
  if (isListNode(n)) return n.branches[0]!.tree;
  return (n as Extract<TreeNode, { segments: unknown }>).segments[0]!;
}

/** Removes the dependency on the criterion keeping, in each of its nodes, the first subtree. */
export function removeDependency(c: TrackParameterGroup, id: string, criterionId: string): TrackParameterGroup {
  fixedCriterion(criterionId);
  return withParameter(c, id, (p) => {
    if (!dependsOn(p.tree, criterionId)) throw new EditError('not_dependent', criterionId);
    const tree = transform(p.tree, (n) => (!isLeaf(n) && n.criterion === criterionId ? firstChild(n) : n));
    return { ...p, tree, branchings: p.branchings.filter((t) => t.criterion !== criterionId) };
  });
}

// --- Simplification ---

/**
 * Removes the dependencies that no longer distinguish anything, so that the dependency buttons stay consistent with the cells: a list node with a
 * single branch (which covers all its values) is replaced by its subtree, and an interval criterion with a single segment (which, being the last, is
 * open from the minimum) is removed together with its segments.
 */
function simplify(p: Parameter): Parameter {
  const withoutDistinguishing = new Set(p.branchings.filter((t) => t.segments.length === 1).map((t) => t.criterion));
  const tree = transform(p.tree, (n) => {
    if (isListNode(n) && n.branches.length === 1) return n.branches[0]!.tree;
    if (isIntervalNode(n) && withoutDistinguishing.has(n.criterion)) return n.segments[0]!;
    return n;
  });
  return { ...p, tree, branchings: p.branchings.filter((t) => !withoutDistinguishing.has(t.criterion)) };
}

// --- Cells of list criteria ---

function listNodeAt(p: Parameter, path: readonly Step[]): ListTreeNode {
  const n = nodeAt(p.tree, path);
  if (!isListNode(n)) throw new EditError('invalid_path');
  return n;
}

/** Branches ordered by the position of their first value in the criterion, as seen from left to right. */
function ordered(branches: readonly Branch[], criterion: ListCriterion): Branch[] {
  const position = new Map(criterion.values.map((v, i) => [v, i]));
  const de = (r: Branch) => position.get(r.values[0] ?? '') ?? Infinity;
  return [...branches].sort((a, b) => de(a) - de(b));
}

/** Splits a merged cell: branch `k` of the node of the path becomes one branch per value, with the same value. */
export function separateBranch(c: TrackParameterGroup, id: string, nodePath: readonly Step[], k: number): TrackParameterGroup {
  return withParameter(c, id, (p) => {
    const node = listNodeAt(p, nodePath);
    const branch = node.branches[k];
    if (!branch) throw new EditError('invalid_path');
    if (branch.values.length < 2) throw new EditError('single_value_branch');
    const separate = branch.values.map((v) => ({ values: [v], tree: copy(branch.tree) }));
    const criterion = fixedCriterion(node.criterion).criterion as ListCriterion;
    const branches = ordered([...node.branches.filter((_, i) => i !== k), ...separate], criterion);
    return { ...p, tree: withNodeAt(p.tree, nodePath, () => ({ ...node, branches })) };
  });
}

/**
 * Unlinks the inside and the outside of the cell the path leads to: until now they shared a value, and each comes to have its own, with a copy of the
 * value of the cell. It only changes the part of the tree hanging from its track type (or the whole tree if the parameter does not depend on the
 * track type): the side node is placed above the speed, which is its place in the catalogue. Fails if the cell already distinguishes between inside
 * and outside.
 */
export function separateSide(c: TrackParameterGroup, id: string, path: readonly Step[]): TrackParameterGroup {
  const { criterion, order } = fixedCriterion('side');
  const prefix = path.filter((step) => criterionOrder(step.criterion) < order);
  return withParameter(c, id, (p) => {
    const subtree = nodeAt(p.tree, prefix);
    if (!isLeaf(subtree) && subtree.criterion === criterion.id) throw new EditError('already_depends', criterion.id);
    return { ...p, tree: withNodeAt(p.tree, prefix, (n) => wrap(n, criterion, [])) };
  });
}

/**
 * Merges a cell with the one to its right in the same criterion. The value of the left one is kept. If the criterion then stops distinguishing
 * anything, the dependency disappears (`simplify`).
 */
export function mergeBranchWithNext(c: TrackParameterGroup, id: string, nodePath: readonly Step[], k: number): TrackParameterGroup {
  return withParameter(c, id, (p) => {
    const node = listNodeAt(p, nodePath);
    const branch = node.branches[k];
    if (!branch) throw new EditError('invalid_path');
    const criterion = fixedCriterion(node.criterion).criterion as ListCriterion;
    const last = criterion.values.findIndex((v) => v === branch.values.at(-1));
    const nextValue = criterion.values[last + 1];
    const j = node.branches.findIndex((r) => r.values[0] === nextValue);
    if (nextValue === undefined || j === -1) throw new EditError('no_next_branch');
    const joined: Branch = { values: [...branch.values, ...node.branches[j]!.values], tree: branch.tree };
    const branches = ordered([...node.branches.filter((_, i) => i !== k && i !== j), joined], criterion);
    return simplify({ ...p, tree: withNodeAt(p.tree, nodePath, () => ({ ...node, branches })) });
  });
}

/** Does branch `k` of the node have a branch to its right to merge with? */
export function canMergeWithNext(node: ListTreeNode, k: number): boolean {
  const criterion = criterionOf(node.criterion);
  const branch = node.branches[k];
  if (!branch || criterion?.type !== 'list') return false;
  const last = criterion.values.findIndex((v) => v === branch.values.at(-1));
  const next = criterion.values[last + 1];
  return next !== undefined && node.branches.some((r) => r.values[0] === next);
}

// --- Segments of an interval criterion ---

function segmentsOf(p: Parameter, criterionId: string): SegmentLimit[] {
  const t = p.branchings.find((x) => x.criterion === criterionId);
  if (!t) throw new EditError('not_dependent', criterionId);
  return t.segments;
}

/** The parameter with other segments for the criterion and `nodeChange` applied to the list of subtrees of each of its nodes. */
function withSegments(p: Parameter, criterionId: string, segments: SegmentLimit[], nodeChange: (subtrees: TreeNode[]) => TreeNode[]): Parameter {
  const tree = transform(p.tree, (n) => (isIntervalNode(n) && n.criterion === criterionId ? { ...n, segments: nodeChange(n.segments) } : n));
  return { ...p, tree, branchings: p.branchings.map((t) => (t.criterion === criterionId ? { ...t, segments } : t)) };
}

function minimumOf(criterionId: string): number {
  return (fixedCriterion(criterionId).criterion as IntervalCriterion).minimum;
}

/** Point where a segment is split: its midpoint rounded to an integer; if it is the last, open one, 50 above its start. */
function splitPoint(from: number, upTo: number | null): number {
  if (upTo === null) return from + OPEN_SEGMENT_STEP;
  const point = Math.round((from + upTo) / 2);
  if (point <= from || point >= upTo) throw new EditError('segment_too_short');
  return point;
}

/** Splits segment `k` in two with the same value. The new end belongs to the first of the two. */
export function splitSegment(c: TrackParameterGroup, id: string, criterionId: string, k: number): TrackParameterGroup {
  const minimum = minimumOf(criterionId);
  return withParameter(c, id, (p) => {
    const segments = segmentsOf(p, criterionId);
    const segment = segments[k];
    if (!segment) throw new EditError('segment_missing');
    const cut = { up_to: splitPoint(fromOf(segments, k, minimum), segment.up_to), included: true };
    const newOnes = [...segments.slice(0, k), cut, ...segments.slice(k)];
    return withSegments(p, criterionId, newOnes, (s) => [...s.slice(0, k + 1), copy(s[k]!), ...s.slice(k + 1)]);
  });
}

/**
 * Merges segment `k` with the previous one. The merged segment ends where `k` ended and keeps the value of the previous one. If a single segment
 * remains, the dependency disappears (`simplify`).
 */
export function mergeSegmentWithPrevious(c: TrackParameterGroup, id: string, criterionId: string, k: number): TrackParameterGroup {
  return withParameter(c, id, (p) => {
    const segments = segmentsOf(p, criterionId);
    if (!segments[k]) throw new EditError('segment_missing');
    if (k === 0) throw new EditError('single_segment');
    const newOnes = segments.filter((_, i) => i !== k - 1);
    return simplify(withSegments(p, criterionId, newOnes, (s) => s.filter((_, i) => i !== k)));
  });
}

/**
 * Changes the end of segment `k`; the start of the next one follows on its own. It must be an integer above the start of the segment and, if the next
 * one has an end, below it. The last segment is always open and its end is not changed.
 */
export function changeUpTo(c: TrackParameterGroup, id: string, criterionId: string, k: number, upTo: number): TrackParameterGroup {
  const minimum = minimumOf(criterionId);
  return withParameter(c, id, (p) => {
    const segments = segmentsOf(p, criterionId);
    if (!segments[k]) throw new EditError('segment_missing');
    if (k === segments.length - 1) throw new EditError('final_segment_open');
    const from = fromOf(segments, k, minimum);
    const next = segments[k + 1]?.up_to;
    if (Number.isFinite(upTo) && !Number.isInteger(upTo)) throw new EditError('up_to_not_integer');
    if (!Number.isFinite(upTo) || upTo <= from) throw new EditError('up_to_invalid', `>${from}`);
    if (next !== undefined && next !== null && upTo >= next) throw new EditError('up_to_invalid', `<${next}`);
    return withSegments(p, criterionId, segments.map((t, i) => (i === k ? { ...t, up_to: upTo } : t)), (s) => s);
  });
}

/** Decides which segment the value that coincides with the end belongs to: this one if `included`, the next one if not. */
export function changeIncluded(c: TrackParameterGroup, id: string, criterionId: string, k: number, included: boolean): TrackParameterGroup {
  return withParameter(c, id, (p) => {
    const segments = segmentsOf(p, criterionId);
    if (!segments[k]) throw new EditError('segment_missing');
    return withSegments(p, criterionId, segments.map((t, i) => (i === k ? { ...t, included } : t)), (s) => s);
  });
}

// --- Collection ---

export function changeDescription(c: TrackParameterGroup, description: string): TrackParameterGroup {
  return { ...c, description };
}

/** New group with all the parameters of the catalogue, without dependencies and at 0. */
export function newGroup(name: string): TrackParameterGroup {
  const parameters = TRACK_PARAMETER_CATALOG.map((d): Parameter => ({ id: d.id, branchings: [], tree: { value: 0 } }));
  return { name, description: '', parameters, safety: zeroSafety() };
}

// --- Safety factors ---

/** Writes K for a direction and a point of the contour. */
export function writeK(c: TrackParameterGroup, direction: KDirection, point: KPoint, value: number): TrackParameterGroup {
  requirePositive(value);
  const { K } = c.safety;
  return { ...c, safety: { ...c.safety, K: { ...K, [direction]: { ...K[direction], [point]: value } } } };
}

/** Writes k', the safety factor of the pantograph gauge. */
export function writePantographK(c: TrackParameterGroup, value: number): TrackParameterGroup {
  requirePositive(value);
  return { ...c, safety: { ...c.safety, pantograph_k: value } };
}
