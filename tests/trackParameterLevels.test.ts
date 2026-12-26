import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { activateDependency, dependsOn, EditError, writeValue, separateSide, mergeBranchWithNext } from '../src/core/trackParameters/edit';
import { readCollection } from '../src/core/trackParameters/file';
import type { TrackParameterGroup, TreeNode } from '../src/core/trackParameters/model';
import { settingLevelChangesValues, setTrackTypeLevel, trackTypeLevel } from '../src/core/trackParameters/levels';
import { layout } from '../src/core/trackParameters/grid';
import { groupProblems } from '../src/core/trackParameters/validation';

function standard(): TrackParameterGroup {
  const l = readCollection(readFileSync(new URL('../DefaultData/default.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection.groups[0]!;
}

const parameter = (c: TrackParameterGroup, id: string) => c.parameters.find((p) => p.id === id)!;
const withoutProblems = (c: TrackParameterGroup) => expect(groupProblems(c)).toEqual([]);
const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof EditError) return e.code;
    throw e;
  }
  return 'no_error';
};
/** The values of the six cells of the first row of a parameter, from left to right. */
function row(c: TrackParameterGroup, id: string, f = 0): number[] {
  const dp = layout(c).parameters.find((x) => x.parameter.id === id)!;
  const cells = Array.from({ length: 6 }, () => Number.NaN);
  for (const r of dp.rectangles) if (f >= r.row && f < r.row + r.rows) for (let k = r.column; k < r.column + r.columns; k++) cells[k] = r.value;
  return cells;
}
const branches = (n: TreeNode) => ('branches' in n ? n.branches.map((r) => r.values.join('+')) : []);

describe('level of a parameter according to the track type', () => {
  it('1 without track type, 2 with ballast and no ballast, 3 with one value per type', () => {
    const c = standard();
    expect(trackTypeLevel(parameter(c, 'T_charge'))).toBe(1);
    expect(trackTypeLevel(parameter(c, 'T_Nu_a'))).toBe(1);
    expect(trackTypeLevel(parameter(c, 'T_voie'))).toBe(2);
    expect(trackTypeLevel(parameter(c, 'T_D'))).toBe(2);
    expect(trackTypeLevel(parameter(c, 'T_osc'))).toBe(3);
  });

  it('another shape of the tree, such as joining good condition with no ballast, is not a level', () => {
    const three = setTrackTypeLevel(standard(), 'T_charge', 3);
    const odd = mergeBranchWithNext(three, 'T_charge', [], 1);
    expect(branches(parameter(odd, 'T_charge').tree)).toEqual(['ballast_poor', 'ballast_good+no_ballast']);
    expect(trackTypeLevel(parameter(odd, 'T_charge'))).toBeNull();
    expect(setTrackTypeLevel(odd, 'T_charge', 2).parameters.find((p) => p.id === 'T_charge')).toBeDefined();
    expect(branches(parameter(setTrackTypeLevel(odd, 'T_charge', 3), 'T_charge').tree)).toEqual(['ballast_poor', 'ballast_good', 'no_ballast']);
  });
});

describe('fixing the level', () => {
  it('going up from 1 to 2 and to 3 copies the value, and from 2 to 3 splits ballast into its two states', () => {
    const c = standard();
    const two = setTrackTypeLevel(c, 'T_charge', 2);
    withoutProblems(two);
    expect(branches(parameter(two, 'T_charge').tree)).toEqual(['ballast_poor+ballast_good', 'no_ballast']);
    expect(row(two, 'T_charge')).toEqual(Array(6).fill(row(c, 'T_charge')[0]));
    const three = setTrackTypeLevel(two, 'T_charge', 3);
    withoutProblems(three);
    expect(branches(parameter(three, 'T_charge').tree)).toEqual(['ballast_poor', 'ballast_good', 'no_ballast']);
    expect(row(three, 'T_charge')).toEqual(row(two, 'T_charge'));
    expect(setTrackTypeLevel(c, 'T_charge', 3).parameters).toEqual(three.parameters);
  });

  it('from 2 to 3 the two ballast states keep the ballast value, and no ballast its own', () => {
    const c = standard();
    const before = row(c, 'T_voie');
    const three = setTrackTypeLevel(c, 'T_voie', 3);
    withoutProblems(three);
    expect(row(three, 'T_voie')).toEqual(before);
    expect(before[0]).not.toBe(before[5]);
  });

  it('going down from 3 to 2 joins ballast with the value of poor condition, and to 1 leaves the first value', () => {
    const c = standard();
    const t = row(c, 'T_osc');
    const two = setTrackTypeLevel(c, 'T_osc', 2);
    withoutProblems(two);
    expect(trackTypeLevel(parameter(two, 'T_osc'))).toBe(2);
    expect(row(two, 'T_osc')).toEqual([t[0], t[1], t[0], t[1], t[4], t[5]]);
    const one = setTrackTypeLevel(c, 'T_osc', 1);
    withoutProblems(one);
    expect(parameter(one, 'T_osc').tree).toEqual({ value: t[0] });
    expect(dependsOn(parameter(one, 'T_osc').tree, 'side')).toBe(false);
  });

  it('level 1 also removes the side, and keeps the speed', () => {
    const c = setTrackTypeLevel(standard(), 'T_D', 1);
    withoutProblems(c);
    expect(trackTypeLevel(parameter(c, 'T_D'))).toBe(1);
    expect(parameter(c, 'T_D').branchings).toHaveLength(1);
    expect(dependsOn(parameter(c, 'T_D').tree, 'V')).toBe(true);
  });

  it('with speed, the levels copy all the segments', () => {
    const c = standard();
    const three = setTrackTypeLevel(c, 'T_D', 3);
    withoutProblems(three);
    expect(trackTypeLevel(parameter(three, 'T_D'))).toBe(3);
    for (const f of [0, 1]) expect(row(three, 'T_D', f)).toEqual(row(c, 'T_D', f));
  });

  it('if it is already at the level nothing changes', () => {
    const c = standard();
    for (const [id, level] of [['T_voie', 2], ['T_osc', 3], ['T_Nu_a', 1]] as const) {
      const pinned = id === 'T_Nu_a' ? setTrackTypeLevel(c, id, level) : c;
      expect(trackTypeLevel(parameter(pinned, id))).toBe(level);
      if (id !== 'T_Nu_a') expect(setTrackTypeLevel(c, id, level)).toBe(c);
    }
  });
});

describe('warning about values that change', () => {
  it('going down a level changes values if the cells that merge were different, and going up does not', () => {
    const c = standard();
    expect(settingLevelChangesValues(c, 'T_voie', 1)).toBe(true); // ballast and no ballast had different values
    expect(settingLevelChangesValues(c, 'T_voie', 3)).toBe(false);
    expect(settingLevelChangesValues(c, 'T_voie', 2)).toBe(false);
    expect(settingLevelChangesValues(c, 'T_charge', 1)).toBe(false);
    expect(settingLevelChangesValues(c, 'T_charge', 3)).toBe(false);
    const three = setTrackTypeLevel(c, 'T_voie', 3);
    expect(settingLevelChangesValues(three, 'T_voie', 2)).toBe(false); // poor and good condition have the same value
    const different = writeValue(three, 'T_voie', [{ criterion: 'track_type', branch: 1 }], 0.9);
    expect(settingLevelChangesValues(different, 'T_voie', 2)).toBe(true);
  });

  it('a different inside and outside at level 1 also count: going down to 1 loses the second', () => {
    const c = standard();
    expect(settingLevelChangesValues(c, 'T_osc', 1)).toBe(true);
    const same = activateDependency(c, 'T_charge', 'side');
    expect(settingLevelChangesValues(same, 'T_charge', 1)).toBe(false);
  });
});

describe('unlinking the inside and the outside of a cell', () => {
  it('in a cell of a track type only that type changes, with a copy of the value on each side', () => {
    const c = standard();
    const path = [{ criterion: 'track_type', branch: 1 }] as const; // no ballast of T_voie
    const sep = separateSide(c, 'T_voie', path);
    withoutProblems(sep);
    const before = row(c, 'T_voie');
    expect(row(sep, 'T_voie')).toEqual(before);
    expect(branches(parameter(sep, 'T_voie').tree)).toEqual(['ballast_poor+ballast_good', 'no_ballast']);
    const branch = (parameter(sep, 'T_voie').tree as Extract<TreeNode, { branches: unknown }>).branches;
    expect('branches' in branch[0]!.tree).toBe(false); // ballast still has one value
    expect(branches(branch[1]!.tree)).toEqual(['inside', 'outside']);
    // and a different value can be written on each side
    const dist = writeValue(sep, 'T_voie', [{ criterion: 'track_type', branch: 1 }, { criterion: 'side', branch: 1 }], 0.5);
    expect(row(dist, 'T_voie').slice(4)).toEqual([before[4], 0.5]);
  });

  it('with speed, the side stays above the segments, with all the segments copied', () => {
    const c = standard();
    const sep = separateSide(c, 'T_D', [{ criterion: 'track_type', branch: 0 }, { criterion: 'V', segment: 0 }]);
    withoutProblems(sep);
    for (const f of [0, 1]) expect(row(sep, 'T_D', f)).toEqual(row(c, 'T_D', f));
    const branch = (parameter(sep, 'T_D').tree as Extract<TreeNode, { branches: unknown }>).branches[0]!.tree;
    expect('branches' in branch && branch.criterion).toBe('side');
  });

  it('without track type, it separates the side for the whole parameter; and it is linked again with mergeBranchWithNext', () => {
    const c = standard();
    const sep = separateSide(c, 'T_charge', []);
    withoutProblems(sep);
    expect(branches(parameter(sep, 'T_charge').tree)).toEqual(['inside', 'outside']);
    const linked = mergeBranchWithNext(sep, 'T_charge', [], 0);
    expect(parameter(linked, 'T_charge').tree).toEqual(parameter(c, 'T_charge').tree);
  });

  it('a cell that already distinguishes inside and outside cannot be separated again', () => {
    const c = standard();
    expect(codeOf(() => separateSide(c, 'T_osc', [{ criterion: 'track_type', branch: 0 }]))).toBe('already_depends');
    expect(codeOf(() => separateSide(c, 'X', []))).toBe('unknown_parameter');
  });
});
