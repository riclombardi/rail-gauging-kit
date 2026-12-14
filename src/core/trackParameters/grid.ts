// Layout of the table of the track parameter editor (SPEC.md, section 6), as a pure function: which columns there are, how their headers are grouped
// and which merged cells each value occupies. The columns are all the combinations of values of the list criteria, in catalogue order (track type
// and, below, side). Each parameter has one row per segment of its interval criterion, or a single row. A value occupies the cells whose scenario
// leads to its leaf; contiguous ones are merged into a rectangle.
import { CRITERIA } from './catalog';
import {
  fromOf,
  isLeaf,
  isIntervalNode,
  type TrackParameterGroup,
  type IntervalCriterion,
  type ListCriterion,
  type TreeNode,
  type Parameter,
} from './model';
import { dependsOn } from './edit';
import type { Step } from './validation';

/** A header cell: the value of the criterion (its name is in the translations) and how many columns it spans. */
export interface HeaderCell {
  criterion: string;
  value: string;
  columns: number;
}

/** Segment row of a parameter: `from ≤|< V ≤|< to`. */
export interface SegmentRow {
  from: number;
  /** Whether the start belongs to the segment: always in the first one, in the others if the previous one does not include it. */
  fromIncluded: boolean;
  up_to: number | null;
  included: boolean;
}

/** Merged cells of a value: the rectangle of rows and columns it occupies, and the path of its leaf. */
export interface Rectangle {
  row: number;
  column: number;
  rows: number;
  columns: number;
  path: readonly Step[];
  value: number;
}

export interface ParameterLayout {
  parameter: Parameter;
  /** Criterion of the segment rows, or null if the parameter does not depend on any interval one. */
  segmentCriterion: string | null;
  segments: readonly SegmentRow[];
  /** Number of rows: one per segment, or one. */
  rows: number;
  rectangles: readonly Rectangle[];
  /** Criteria the parameter depends on. */
  depends: ReadonlySet<string>;
  /** Why it cannot be drawn (a malformed tree or more than one interval criterion), or null. */
  problem: 'more_than_one_segment_criterion' | 'tree_not_drawable' | null;
}

export interface Layout {
  columnCriteria: readonly ListCriterion[];
  segmentCriteria: readonly IntervalCriterion[];
  /** One header row per list criterion. */
  headers: readonly HeaderCell[][];
  /** Values of each column, one per list criterion. */
  columns: readonly (readonly string[])[];
  parameters: readonly ParameterLayout[];
}

function combinations(criteria: readonly ListCriterion[]): string[][] {
  return criteria.reduce<string[][]>((acc, c) => acc.flatMap((prefix) => c.values.map((v) => [...prefix, v])), [[]]);
}

function headersOf(criteria: readonly ListCriterion[]): HeaderCell[][] {
  return criteria.map((c, level) => {
    const repetitions = criteria.slice(0, level).reduce((n, x) => n * x.values.length, 1);
    const width = criteria.slice(level + 1).reduce((n, x) => n * x.values.length, 1);
    return Array.from({ length: repetitions }, () => c.values.map((v) => ({ criterion: c.id, value: v, columns: width }))).flat();
  });
}

function segmentRows(segments: Parameter['branchings'][number]['segments'], minimum: number): SegmentRow[] {
  return segments.map((t, k) => ({
    from: fromOf(segments, k, minimum),
    fromIncluded: k === 0 || !segments[k - 1]!.included,
    up_to: t.up_to,
    included: t.included,
  }));
}

/** The leaf a cell leads to: the values of its column and the segment of its row. null if the tree does not allow it. */
function cellLeaf(tree: TreeNode, column: ReadonlyMap<string, string>, segment: number): { path: Step[]; value: number } | null {
  const path: Step[] = [];
  let n = tree;
  while (!isLeaf(n)) {
    if (isIntervalNode(n)) {
      const next = n.segments[segment];
      if (!next) return null;
      path.push({ criterion: n.criterion, segment });
      n = next;
    } else {
      const v = column.get(n.criterion);
      const k = n.branches.findIndex((r) => v !== undefined && r.values.includes(v));
      if (k === -1) return null;
      path.push({ criterion: n.criterion, branch: k });
      n = n.branches[k]!.tree;
    }
  }
  return { path, value: n.value };
}

/** Merges contiguous cells that lead to the same leaf: first to the right and then downwards. */
function rectangles(cells: ({ path: Step[]; value: number } | null)[][]): Rectangle[] {
  const rows = cells.length;
  const columns = cells[0]?.length ?? 0;
  const key = cells.map((row) => row.map((c) => (c ? JSON.stringify(c.path) : null)));
  const covered = cells.map((row) => row.map(() => false));
  const result: Rectangle[] = [];
  for (let f = 0; f < rows; f++) {
    for (let col = 0; col < columns; col++) {
      const k = key[f]![col];
      if (covered[f]![col] || k === null || k === undefined) continue;
      let width = 1;
      while (col + width < columns && key[f]![col + width] === k && !covered[f]![col + width]) width++;
      let totalHeight = 1;
      const sameRow = (g: number) => Array.from({ length: width }, (_, i) => key[g]![col + i] === k && !covered[g]![col + i]).every(Boolean);
      while (f + totalHeight < rows && sameRow(f + totalHeight)) totalHeight++;
      for (let g = f; g < f + totalHeight; g++) for (let i = col; i < col + width; i++) covered[g]![i] = true;
      const cell = cells[f]![col]!;
      result.push({ row: f, column: col, rows: totalHeight, columns: width, path: cell.path, value: cell.value });
    }
  }
  return result;
}

function parameterLayout(
  p: Parameter,
  columnCriteria: readonly ListCriterion[],
  columns: readonly (readonly string[])[],
  segmentCriteria: readonly IntervalCriterion[],
): ParameterLayout {
  const depends = new Set([...columnCriteria, ...segmentCriteria].map((c) => c.id).filter((id) => dependsOn(p.tree, id)));
  const base = { parameter: p, depends };
  if (p.branchings.length > 1) return { ...base, segmentCriterion: null, segments: [], rows: 1, rectangles: [], problem: 'more_than_one_segment_criterion' };
  const branching = p.branchings[0];
  const criterion = branching && segmentCriteria.find((c) => c.id === branching.criterion);
  const segments = branching && criterion ? segmentRows(branching.segments, criterion.minimum) : [];
  const rows = Math.max(1, segments.length);
  const cells = Array.from({ length: rows }, (_, f) =>
    columns.map((values) => cellLeaf(p.tree, new Map(values.map((v, i) => [columnCriteria[i]!.id, v])), f)),
  );
  const representable = cells.every((row) => row.every((c) => c !== null));
  return {
    ...base,
    segmentCriterion: branching?.criterion ?? null,
    segments,
    rows,
    rectangles: representable ? rectangles(cells) : [],
    problem: representable ? null : 'tree_not_drawable',
  };
}

const COLUMN_CRITERIA = CRITERIA.filter((x): x is ListCriterion => x.type === 'list');
const SEGMENT_CRITERIA = CRITERIA.filter((x): x is IntervalCriterion => x.type === 'intervals');

export function layout(c: TrackParameterGroup): Layout {
  const columnCriteria = COLUMN_CRITERIA;
  const segmentCriteria = SEGMENT_CRITERIA;
  const columns = combinations(columnCriteria);
  return {
    columnCriteria,
    segmentCriteria,
    headers: headersOf(columnCriteria),
    columns,
    parameters: c.parameters.map((p) => parameterLayout(p, columnCriteria, columns, segmentCriteria)),
  };
}
