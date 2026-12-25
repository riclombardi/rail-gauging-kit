import { describe, expect, it } from 'vitest';
import { groupDifferences } from '../src/core/trackParameters/compare';
import type { Parameter, TrackParameterGroup, TreeNode } from '../src/core/trackParameters/model';
import { STANDARD } from './defaultGroup';

/** The standard group with another T_voie. */
const having = (tree: TreeNode, branchings: Parameter['branchings'] = []): TrackParameterGroup => ({
  ...STANDARD, parameters: STANDARD.parameters.map((p) => (p.id === 'T_voie' ? { id: 'T_voie', branchings, tree } : p)),
});
const byTrackType = (...branches: [string[], TreeNode][]): TreeNode => ({ criterion: 'track_type', branches: branches.map(([values, tree]) => ({ values, tree })) });
const speeds = (...limits: [number | null, boolean][]) => [{ criterion: 'V', segments: limits.map(([up_to, included]) => ({ up_to, included })) }];
const bySpeed = (...values: number[]): TreeNode => ({ criterion: 'V', segments: values.map((value) => ({ value })) });
const all = { kind: 'parameter', parameter: 'T_voie', trackTypes: null, side: null, speed: null };

describe('comparison of two groups of track parameters', () => {
  it('neither the name, nor the description, nor the order of the parameters count', () => {
    expect(groupDifferences(STANDARD, { ...structuredClone(STANDARD), name: 'x', description: 'y', parameters: [...STANDARD.parameters].reverse() })).toEqual([]);
  });

  it('nor how the table is written: a merged cell or separate ones, one segment or several with the same value', () => {
    const merged = having(byTrackType([['ballast_poor', 'ballast_good'], { value: 0.025 }], [['no_ballast'], { value: 0.005 }]));
    const separate = having(byTrackType([['ballast_poor'], { value: 0.025 }], [['ballast_good'], { value: 0.025 }], [['no_ballast'], { value: 0.005 }]));
    expect(groupDifferences(merged, separate)).toEqual([]);
    expect(groupDifferences(having({ value: 0.02 }), having(bySpeed(0.02, 0.02), speeds([80, true], [null, true])))).toEqual([]);
  });

  it('a different value says where it is', () => {
    expect(groupDifferences(having({ value: 0.02 }), having({ value: 0.03 }))).toEqual([{ ...all, first: 0.02, second: 0.03 }]);
    const first = having(byTrackType([['ballast_poor', 'ballast_good'], { value: 0.02 }], [['no_ballast'], { value: 0.005 }]));
    const second = having(byTrackType([['ballast_poor', 'ballast_good'], { value: 0.03 }], [['no_ballast'], { value: 0.005 }]));
    expect(groupDifferences(first, second)).toEqual([{ ...all, trackTypes: ['ballast_poor', 'ballast_good'], first: 0.02, second: 0.03 }]);
    const oneSide = having({ criterion: 'side', branches: [{ values: ['inside'], tree: { value: 0.02 } }, { values: ['outside'], tree: { value: 0.04 } }] });
    expect(groupDifferences(having({ value: 0.02 }), oneSide)).toEqual([{ ...all, side: 'outside', first: 0.02, second: 0.04 }]);
  });

  it('segments with other ends differ only in the speeds in between, also if only who the end belongs to changes', () => {
    const at80 = having(bySpeed(0.02, 0.03), speeds([80, true], [null, true]));
    const at120 = having(bySpeed(0.02, 0.03), speeds([120, false], [null, true]));
    expect(groupDifferences(at80, at120)).toEqual([{ ...all, first: 0.03, second: 0.02, speed: { from: 80, fromIncluded: false, to: 120, toIncluded: false } }]);
    const without80 = having(bySpeed(0.02, 0.03), speeds([80, false], [null, true]));
    expect(groupDifferences(at80, without80)).toEqual([{ ...all, first: 0.02, second: 0.03, speed: { from: 80, fromIncluded: true, to: 80, toIncluded: true } }]);
    expect(groupDifferences(having({ value: 0.02 }), at80)).toEqual([{ ...all, first: 0.02, second: 0.03, speed: { from: 80, fromIncluded: false, to: null, toIncluded: false } }]);
  });

  it('a parameter that is missing in one of them is a difference without a value', () => {
    const without = { ...STANDARD, parameters: STANDARD.parameters.filter((p) => p.id !== 'T_voie') };
    expect(groupDifferences(having({ value: 0.02 }), without)).toEqual([{ ...all, first: 0.02, second: null }]);
  });

  it("the safety factors K and k' count", () => {
    const { K, pantograph_k } = STANDARD.safety;
    const changed = { ...STANDARD, safety: { K: { ...K, vertical: { ...K.vertical, pt: K.vertical.pt + 1 } }, pantograph_k: pantograph_k + 1 } };
    expect(groupDifferences(STANDARD, changed)).toEqual([
      { kind: 'K', direction: 'vertical', point: 'pt', first: K.vertical.pt, second: K.vertical.pt + 1 },
      { kind: 'pantograph_k', first: pantograph_k, second: pantograph_k + 1 },
    ]);
  });
});
