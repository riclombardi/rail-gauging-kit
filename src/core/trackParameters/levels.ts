// Value levels of a track parameter according to the track type (SPEC.md, section 6): one value for the six cells, two (ballast and no ballast) or
// three (ballast in poor condition, ballast in good condition and no ballast). It is the way the editor lets the user change how values are
// distributed among track types; each level is a shape of the tree (without a track type node, or with two or three branches), so the file needs
// nothing else. Pure functions that compose the edits of `edit.ts`.
import { criterionOf } from './catalog';
import { activateDependency, dependsOn, removeDependency, separateBranch, mergeBranchWithNext } from './edit';
import { isLeaf, isListNode, type ListCriterion, type TrackParameterGroup, type Parameter } from './model';
import { layout } from './grid';

export const TRACK_TYPE_LEVELS = [1, 2, 3] as const;
export type TrackTypeLevel = (typeof TRACK_TYPE_LEVELS)[number];

const TRACK_TYPE = 'track_type';
const SIDE = 'side';

/**
 * The level of a parameter: 1 if it does not depend on the track type, 2 if it has one branch for ballast (poor and good condition together) and
 * another for no ballast, and 3 if it has one per type. null if the tree has another shape (the validator allows, for example, joining good condition
 * with no ballast, but the editor does not produce it).
 */
export function trackTypeLevel(p: Parameter): TrackTypeLevel | null {
  const root = p.tree;
  if (isLeaf(root) || root.criterion !== TRACK_TYPE) return 1;
  if (!isListNode(root)) return null;
  if (root.branches.length === 3) return 3;
  return root.branches.length === 2 && root.branches[0]!.values.length === 2 ? 2 : null;
}

/** The parameter with one branch per track type, wherever it comes from. */
function toThreeBranches(c: TrackParameterGroup, id: string): TrackParameterGroup {
  let result = dependsOn(parameter(c, id).tree, TRACK_TYPE) ? c : activateDependency(c, id, TRACK_TYPE);
  for (;;) {
    const root = parameter(result, id).tree;
    if (isLeaf(root) || !isListNode(root)) return result;
    const k = root.branches.findIndex((r) => r.values.length > 1);
    if (k === -1) return result;
    result = separateBranch(result, id, [], k);
  }
}

function parameter(c: TrackParameterGroup, id: string): Parameter {
  const p = c.parameters.find((x) => x.id === id);
  if (!p) throw new Error(`unknown parameter: ${id}`);
  return p;
}

/**
 * Changes how many values the parameter has according to the track type. When going up a level, the new values are copies; when going down, the cells
 * that merge keep the value of the first one (at level 1, besides, the inside and the outside start sharing a value). If the parameter is already at
 * that level nothing changes.
 */
export function setTrackTypeLevel(c: TrackParameterGroup, id: string, level: TrackTypeLevel): TrackParameterGroup {
  const p = parameter(c, id);
  if (level === 1) {
    const withoutType = dependsOn(p.tree, TRACK_TYPE) ? removeDependency(c, id, TRACK_TYPE) : c;
    return dependsOn(parameter(withoutType, id).tree, SIDE) ? removeDependency(withoutType, id, SIDE) : withoutType;
  }
  if (trackTypeLevel(p) === level) return c;
  const three = toThreeBranches(c, id);
  if (level === 3) return three;
  // ballast in poor condition and in good condition are the first two values of the track type, and they stay contiguous
  const values = (criterionOf(TRACK_TYPE) as ListCriterion).values;
  return values.length > 2 ? mergeBranchWithNext(three, id, [], 0) : three;
}

/** The value of each of the cells of the parameter, row by row (one per speed segment) and from left to right; null if it cannot be drawn. */
function cellValues(c: TrackParameterGroup, id: string): number[] | null {
  const d = layout(c);
  const dp = d.parameters.find((x) => x.parameter.id === id);
  if (!dp || dp.problem !== null) return null;
  const columns = d.columns.length;
  const cells = Array.from({ length: dp.rows * columns }, () => Number.NaN);
  for (const r of dp.rectangles) {
    for (let f = r.row; f < r.row + r.rows; f++) for (let k = r.column; k < r.column + r.columns; k++) cells[f * columns + k] = r.value;
  }
  return cells;
}

/** Would the value of any cell change when fixing the level? Yes when going down a level if the cells that merge had different values. */
export function settingLevelChangesValues(c: TrackParameterGroup, id: string, level: TrackTypeLevel): boolean {
  const before = cellValues(c, id);
  const after = cellValues(setTrackTypeLevel(c, id, level), id);
  return before === null || after === null || before.some((v, i) => v !== after[i]);
}
