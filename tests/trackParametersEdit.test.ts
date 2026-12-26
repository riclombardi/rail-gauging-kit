import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prepareQuery } from '../src/core/trackParameters/query';
import {
  activateDependency,
  changeUpTo,
  changeIncluded,
  changeDescription,
  newGroup,
  splitSegment,
  EditError,
  writeK,
  writePantographK,
  writeValue,
  nodeAt,
  canMergeWithNext,
  removeDependency,
  separateBranch,
  mergeBranchWithNext,
  mergeSegmentWithPrevious,
} from '../src/core/trackParameters/edit';
import { readCollection } from '../src/core/trackParameters/file';
import type { TrackParameterGroup, ListTreeNode } from '../src/core/trackParameters/model';
import { isValidValue, CELL_PROBLEMS, groupProblems } from '../src/core/trackParameters/validation';

function standard(): TrackParameterGroup {
  const l = readCollection(readFileSync(new URL('../DefaultData/default.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection.groups[0]!;
}

const parameter = (c: TrackParameterGroup, id: string) => c.parameters.find((p) => p.id === id)!;
const value = (c: TrackParameterGroup, id: string, scenario: Record<string, string | number>) => {
  const r = prepareQuery(c).resolver(id, scenario);
  return r.ok ? r.value : r.error.code;
};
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

describe('write values', () => {
  it('it writes in the leaf the path leads to and does not touch the starting collection', () => {
    const c = standard();
    const path = [{ criterion: 'track_type', branch: 0 }, { criterion: 'V', segment: 0 }];
    const newCollection = writeValue(c, 'T_D', path, 0.03);
    expect(value(newCollection, 'T_D', { track_type: 'ballast_good', V: 50 })).toBe(0.03);
    expect(value(c, 'T_D', { track_type: 'ballast_good', V: 50 })).toBe(0.02);
  });

  it('it rejects a path that does not lead to a value, or a non-numeric value', () => {
    const c = standard();
    expect(codeOf(() => writeValue(c, 'T_D', [{ criterion: 'track_type', branch: 0 }], 1))).toBe('not_a_value');
    expect(codeOf(() => writeValue(c, 'T_D', [{ criterion: 'side', branch: 0 }], 1))).toBe('invalid_path');
    expect(codeOf(() => writeValue(c, 'T_charge', [], Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeValue(c, 'X', [], 1))).toBe('unknown_parameter');
  });
});

describe('dependencies', () => {
  it('activating the side splits each cell into inside and outside with the same value', () => {
    const c = activateDependency(standard(), 'T_voie', 'side');
    withoutProblems(c);
    expect(value(c, 'T_voie', { track_type: 'ballast_poor', side: 'outside' })).toBe(0.025);
    const ballast = nodeAt(parameter(c, 'T_voie').tree, [{ criterion: 'track_type', branch: 0 }]) as ListTreeNode;
    expect(ballast.branches.map((r) => r.values)).toEqual([['inside'], ['outside']]);
  });

  it('the new node is placed according to the order of the criteria catalogue', () => {
    const c = activateDependency(standard(), 'T_osc', 'V');
    withoutProblems(c);
    expect(parameter(c, 'T_osc').branchings).toEqual([{ criterion: 'V', segments: [{ up_to: 80, included: true }, { up_to: null, included: true }] }]);
    const withType = activateDependency(standard(), 'T_charge', 'track_type');
    withoutProblems(withType);
    expect(parameter(withType, 'T_charge').tree).toMatchObject({ criterion: 'track_type' });
    // T_D already depends on V below the track type: the side is inserted between the two.
    const td = activateDependency(standard(), 'T_D', 'side');
    withoutProblems(td);
    expect(nodeAt(parameter(td, 'T_D').tree, [{ criterion: 'track_type', branch: 0 }, { criterion: 'side', branch: 1 }])).toMatchObject({ criterion: 'V' });
    expect(value(td, 'T_D', { track_type: 'ballast_poor', side: 'inside', V: 300 })).toBe(0.015);
  });

  it('it is not activated twice', () => {
    expect(codeOf(() => activateDependency(standard(), 'T_voie', 'track_type'))).toBe('already_depends');
    expect(codeOf(() => activateDependency(standard(), 'T_voie', 'cant'))).toBe('unknown_criterion');
  });

  it('removing a dependency keeps the first value', () => {
    const sin = removeDependency(standard(), 'T_voie', 'track_type');
    withoutProblems(sin);
    expect(parameter(sin, 'T_voie').tree).toEqual({ value: 0.025 });
  });

  it('removing the speed also removes its segments', () => {
    const c = removeDependency(standard(), 'T_D', 'V');
    withoutProblems(c);
    expect(parameter(c, 'T_D').branchings).toEqual([]);
    expect(value(c, 'T_D', { track_type: 'ballast_poor' })).toBe(0.02);
    expect(codeOf(() => removeDependency(c, 'T_D', 'V'))).toBe('not_dependent');
  });
});

describe('cells combined', () => {
  it('splitting a cell gives one per value and merging it again keeps the value on the left', () => {
    const c = separateBranch(standard(), 'T_voie', [], 0);
    withoutProblems(c);
    expect((parameter(c, 'T_voie').tree as ListTreeNode).branches.map((r) => r.values)).toEqual([['ballast_poor'], ['ballast_good'], ['no_ballast']]);
    const changed = writeValue(c, 'T_voie', [{ criterion: 'track_type', branch: 1 }], 0.03);
    const joined = mergeBranchWithNext(changed, 'T_voie', [], 0);
    withoutProblems(joined);
    expect(value(joined, 'T_voie', { track_type: 'ballast_good' })).toBe(0.025);
  });

  it('the branches stay ordered from left to right', () => {
    const separate = separateBranch(standard(), 'T_voie', [], 0);
    const joined = mergeBranchWithNext(separate, 'T_voie', [], 0);
    expect((parameter(joined, 'T_voie').tree as ListTreeNode).branches.map((r) => r.values)).toEqual([['ballast_poor', 'ballast_good'], ['no_ballast']]);
  });

  it('when merging all the cells of a criterion, the dependency disappears', () => {
    const joined = mergeBranchWithNext(standard(), 'T_voie', [], 0);
    withoutProblems(joined);
    expect(parameter(joined, 'T_voie').tree).toEqual({ value: 0.025 });
  });

  it('when merging the two sides in a track type, the side disappears only there', () => {
    const c = mergeBranchWithNext(standard(), 'T_osc', [{ criterion: 'track_type', branch: 0 }], 0);
    withoutProblems(c);
    const tree = parameter(c, 'T_osc').tree as ListTreeNode;
    expect(tree.branches[0]!.tree).toEqual({ value: 0.013 });
    expect(tree.branches[1]!.tree).toMatchObject({ criterion: 'side' });
  });

  it('does not split a single-value cell or merge the last one', () => {
    expect(codeOf(() => separateBranch(standard(), 'T_voie', [], 1))).toBe('single_value_branch');
    expect(codeOf(() => mergeBranchWithNext(standard(), 'T_voie', [], 1))).toBe('no_next_branch');
    const tree = parameter(standard(), 'T_voie').tree as ListTreeNode;
    expect(canMergeWithNext(tree, 0)).toBe(true);
    expect(canMergeWithNext(tree, 1)).toBe(false);
  });
});

describe('segments', () => {
  const segments = (c: TrackParameterGroup) => parameter(c, 'T_D').branchings[0]!.segments.map((t) => [t.up_to, t.included]);

  it('splitting a segment cuts it in half with the same value in both parts', () => {
    const c = splitSegment(standard(), 'T_D', 'V', 0);
    withoutProblems(c);
    expect(segments(c)).toEqual([[40, true], [80, true], [null, true]]);
    expect(value(c, 'T_D', { track_type: 'ballast_poor', V: 30 })).toBe(0.02);
    expect(value(c, 'T_D', { track_type: 'ballast_poor', V: 60 })).toBe(0.02);
  });

  it('splitting the last segment, which is open, adds 50 to its start', () => {
    const c = splitSegment(standard(), 'T_D', 'V', 1);
    withoutProblems(c);
    expect(segments(c)).toEqual([[80, true], [130, true], [null, true]]);
    expect(value(c, 'T_D', { track_type: 'ballast_poor', V: 300 })).toBe(0.015);
  });

  it('when a single segment remains, the dependency on speed disappears', () => {
    const c = mergeSegmentWithPrevious(standard(), 'T_D', 'V', 1);
    withoutProblems(c);
    expect(parameter(c, 'T_D').branchings).toEqual([]);
    expect(value(c, 'T_D', { track_type: 'ballast_poor', V: 300 })).toBe(0.02);
    expect(value(c, 'T_D', { track_type: 'ballast_poor' })).toBe(0.02);
  });

  it('activating speed creates two segments, up to 80 and up to infinity', () => {
    const c = activateDependency(mergeSegmentWithPrevious(standard(), 'T_D', 'V', 1), 'T_D', 'V');
    withoutProblems(c);
    expect(segments(c)).toEqual([[80, true], [null, true]]);
    expect(value(c, 'T_D', { track_type: 'ballast_poor', V: 300 })).toBe(0.02);
  });

  it('the end of a segment stays between its start and the end of the next one, and the last one is not changed', () => {
    const c = splitSegment(standard(), 'T_D', 'V', 1);
    expect(segments(changeUpTo(c, 'T_D', 'V', 0, 100))).toEqual([[100, true], [130, true], [null, true]]);
    expect(codeOf(() => changeUpTo(c, 'T_D', 'V', 0, 0))).toBe('up_to_invalid');
    expect(codeOf(() => changeUpTo(c, 'T_D', 'V', 0, 130))).toBe('up_to_invalid');
    expect(segments(changeUpTo(standard(), 'T_D', 'V', 0, 500))).toEqual([[500, true], [null, true]]);
    expect(codeOf(() => changeUpTo(c, 'T_D', 'V', 2, 400))).toBe('final_segment_open');
    expect(codeOf(() => changeUpTo(c, 'T_D', 'V', 5, 400))).toBe('segment_missing');
  });

  it('the included end decides which segment it belongs to', () => {
    const c = changeIncluded(standard(), 'T_D', 'V', 0, false);
    expect(value(c, 'T_D', { track_type: 'ballast_poor', V: 80 })).toBe(0.015);
  });

  it('a parameter without speed has no segments to edit', () => {
    expect(codeOf(() => splitSegment(standard(), 'T_voie', 'V', 0))).toBe('not_dependent');
  });
});

describe('segments integers', () => {
  it('the end of a segment is an integer', () => {
    expect(codeOf(() => changeUpTo(standard(), 'T_D', 'V', 0, 80.5))).toBe('up_to_not_integer');
  });

  it('splitting cuts at an integer, and does not split a segment of a single unit', () => {
    const segments = (c: TrackParameterGroup) => parameter(c, 'T_D').branchings[0]!.segments.map((t) => t.up_to);
    expect(segments(splitSegment(changeUpTo(standard(), 'T_D', 'V', 0, 85), 'T_D', 'V', 0))).toEqual([43, 85, null]);
    const unit = changeUpTo(standard(), 'T_D', 'V', 0, 1);
    expect(codeOf(() => splitSegment(unit, 'T_D', 'V', 0))).toBe('segment_too_short');
  });
});

describe('group fresh', () => {
  it('it has all the parameters of the catalogue, without dependencies and at 0, which are flagged as problems until written', () => {
    const fresh = newGroup('experimental');
    expect(fresh.name).toBe('experimental');
    expect(fresh.parameters.map((p) => p.id)).toEqual(standard().parameters.map((p) => p.id));
    expect(fresh.parameters.every((p) => JSON.stringify(p.tree) === '{"value":0}')).toBe(true);
    const codes = groupProblems(fresh).map((p) => p.code);
    expect(codes.filter((c) => c === 'non_positive_value')).toHaveLength(fresh.parameters.length);
    expect(codes.filter((c) => c === 'safety_non_positive')).toHaveLength(7);
    expect(codes).toHaveLength(fresh.parameters.length + 7);
  });

  it('the description is free text, also empty', () => {
    expect(changeDescription(standard(), '').description).toBe('');
    withoutProblems(changeDescription(standard(), ''));
  });
});

describe('safety factors', () => {
  it('writeK changes only the value of that direction and that point, without touching the original group', () => {
    const original = standard();
    const c = writeK(original, 'vertical', 'other_upper', 1.1);
    expect(c.safety.K.vertical.other_upper).toBe(1.1);
    expect(c.safety.K).toEqual({ ...original.safety.K, vertical: { ...original.safety.K.vertical, other_upper: 1.1 } });
    expect(c.safety.pantograph_k).toBe(original.safety.pantograph_k);
    expect(original.safety.K.vertical.other_upper).toBe(1);
  });

  it('writePantographK changes only k\'', () => {
    const original = standard();
    const c = writePantographK(original, 1.05);
    expect(c.safety).toEqual({ ...original.safety, pantograph_k: 1.05 });
  });

  it('rejects values that are not numbers', () => {
    expect(codeOf(() => writeK(standard(), 'lateral', 'pt', Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writePantographK(standard(), Number.POSITIVE_INFINITY))).toBe('invalid_value');
  });

  it('a new group starts with all the factors at 0', () => {
    expect(newGroup('experimental').safety).toEqual({
      K: { lateral: { pt: 0, other_upper: 0, other_lower: 0 }, vertical: { pt: 0, other_upper: 0, other_lower: 0 } },
      pantograph_k: 0,
    });
  });
});

describe('values positives', () => {
  it('writeValue, writeK and writePantographK reject zero and negatives', () => {
    const c = standard();
    for (const value of [0, -0.5]) {
      expect(codeOf(() => writeValue(c, 'T_charge', [], value))).toBe('non_positive_value');
      expect(codeOf(() => writeK(c, 'lateral', 'pt', value))).toBe('non_positive_value');
      expect(codeOf(() => writePantographK(c, value))).toBe('non_positive_value');
    }
    expect(writeValue(c, 'T_charge', [], 0.0001).parameters.find((p) => p.id === 'T_charge')!.tree).toEqual({ value: 0.0001 });
  });

  it('the validation flags the non-positive values of parameters and safety factors', () => {
    const c = standard();
    const poor = {
      ...c,
      parameters: c.parameters.map((p) => (p.id === 'T_charge' ? { ...p, tree: { value: -1 } } : p)),
      safety: { ...c.safety, K: { ...c.safety.K, vertical: { ...c.safety.K.vertical, pt: 0 } }, pantograph_k: -2 },
    };
    expect(groupProblems(poor)).toEqual([
      { code: 'non_positive_value', where: { parameter: 'T_charge', path: [] } },
      { code: 'safety_non_positive', where: { path: [] }, detail: 'K.vertical.pt' },
      { code: 'safety_non_positive', where: { path: [] }, detail: 'pantograph_k' },
    ]);
  });
});

describe('problems flagged on the cell', () => {
  it('a value is valid if it is a positive number', () => {
    expect([0.001, 1, 1e9].every(isValidValue)).toBe(true);
    expect([0, -1, Number.NaN, Number.POSITIVE_INFINITY].some(isValidValue)).toBe(false);
  });

  it('the problems of non-positive values and segments have a cell; the others go in the list', () => {
    expect(CELL_PROBLEMS.has('non_positive_value')).toBe(true);
    expect(CELL_PROBLEMS.has('safety_non_positive')).toBe(true);
    expect(CELL_PROBLEMS.has('segment_not_increasing')).toBe(true);
    expect(CELL_PROBLEMS.has('value_without_branch')).toBe(false);
    expect(CELL_PROBLEMS.has('missing_parameter')).toBe(false);
  });

  it('a new group only has cell problems until the values are written', () => {
    const fresh = newGroup('experimental');
    expect(groupProblems(fresh).every((p) => CELL_PROBLEMS.has(p.code))).toBe(true);
  });
});
