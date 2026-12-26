// Model of a track parameter collection (SPEC.md, section 6). A collection is a file with one or several groups of values ("standard",
// "experimental"...), independent of each other. The criteria the parameters depend on (track type, side and speed) and the parameters themselves are
// fixed (catalog.ts) and are not stored: each group stores, for each parameter, a tree that uses only the criteria it depends on, always in the
// order of the criteria catalogue. A criterion that does not appear in the tree of a parameter does not affect it: it holds for all its values.
//
// The segments of an interval criterion are unique to each parameter: the parameter declares its cuts (its branching) and, in the tree, a node of
// that criterion has one subtree per segment. So the editor shows one row per segment, common to the whole parameter; where the criterion does not
// appear, the value covers all the segments.

import schemaVersions from '../schemaVersions.json';

export const SCHEMA_VERSION = schemaVersions.track_parameters;

/** Criterion with a closed list of values, in the order in which they are seen in the table: track type, side. */
export interface ListCriterion {
  id: string;
  type: 'list';
  values: readonly string[];
}

/** Numeric criterion divided into contiguous segments: the speed. The first segment starts at `minimum`. */
export interface IntervalCriterion {
  id: string;
  type: 'intervals';
  unit: string;
  minimum: number;
}

export type Criterion = ListCriterion | IntervalCriterion;

/**
 * End of a segment, an integer. The segment starts where the previous one ends (at the criterion minimum for the first) and extends up to `upTo`,
 * which belongs to this segment if `included` and to the next one if not. The last segment is always open (`upTo` null): it covers everything that
 * remains above. A parameter that depends on an interval criterion has at least two segments.
 */
export interface SegmentLimit {
  up_to: number | null;
  included: boolean;
}

/** The segments of an interval criterion in a parameter. */
export interface Branching {
  criterion: string;
  segments: SegmentLimit[];
}

/** End of the tree: the value of the parameter. */
export interface Leaf {
  value: number;
}

/**
 * A branch of a list criterion: the values it covers, contiguous and in the order of the criterion (in the editor, a merged cell), and the tree that
 * holds for all of them.
 */
export interface Branch {
  values: string[];
  tree: TreeNode;
}

export interface ListTreeNode {
  criterion: string;
  branches: Branch[];
}

/** One subtree for each segment of the branching of the parameter for this criterion, in order. */
export interface IntervalTreeNode {
  criterion: string;
  segments: TreeNode[];
}

export type TreeNode = Leaf | ListTreeNode | IntervalTreeNode;

/** The values of a parameter of the catalogue (catalog.ts): its identifier, its segments and its tree. */
export interface Parameter {
  id: string;
  branchings: Branching[];
  tree: TreeNode;
}

// Safety factors. K (limit installation gauge of obstacles) and k' (pantograph gauge) are not parameters of the catalogue, with their criteria tree:
// they are small, fixed tables, which each group stores separately. K depends on the direction and the point of the contour; k' is a single value.

/** Direction of K: lateral or vertical. */
export const K_DIRECTIONS = ['lateral', 'vertical'] as const;
export type KDirection = (typeof K_DIRECTIONS)[number];

/** Point of the contour to which K applies: the PT point, the other points with h > 0,5 m and the others with h ≤ 0,5 m. */
export const K_POINTS = ['pt', 'other_upper', 'other_lower'] as const;
export type KPoint = (typeof K_POINTS)[number];

/** The values of K in a direction, one per point of the contour. */
export type KValues = Record<KPoint, number>;

export interface TrackSafetyFactors {
  /** K, safety factor of the limit installation gauge of obstacles. */
  K: Record<KDirection, KValues>;
  /** k', safety factor of the pantograph gauge. */
  pantograph_k: number;
}

/** Safety factors at 0, like the values of a new group: the person writes them. */
export function zeroSafety(): TrackSafetyFactors {
  const nulls = (): KValues => ({ pt: 0, other_upper: 0, other_lower: 0 });
  return { K: { lateral: nulls(), vertical: nulls() }, pantograph_k: 0 };
}

/** A group of values: its name, which identifies it in the collection, a free description, its parameters and its safety factors. */
export interface TrackParameterGroup {
  name: string;
  description: string;
  parameters: Parameter[];
  safety: TrackSafetyFactors;
}

/** The file: one or several groups, each with a different name. */
export interface TrackParameterCollection {
  schema_version: number;
  groups: TrackParameterGroup[];
}

export const isLeaf = (n: TreeNode): n is Leaf => 'value' in n;
export const isListNode = (n: TreeNode): n is ListTreeNode => 'branches' in n;
export const isIntervalNode = (n: TreeNode): n is IntervalTreeNode => 'segments' in n;

/** Start of a segment: the criterion minimum in the first one and the end of the previous one in the others. */
export function fromOf(segments: readonly SegmentLimit[], k: number, minimum: number): number {
  return k === 0 ? minimum : (segments[k - 1]?.up_to ?? Number.NaN);
}
