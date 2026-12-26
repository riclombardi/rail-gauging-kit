import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CRITERIA } from '../src/core/trackParameters/catalog';
import { prepareQuery } from '../src/core/trackParameters/query';
import { withCollectionExtension, readCollection, serializeCollection } from '../src/core/trackParameters/file';
import type { TrackParameterCollection, TrackParameterGroup, TreeNode, Parameter, Branching } from '../src/core/trackParameters/model';
import { collectionProblems, groupProblems } from '../src/core/trackParameters/validation';

const STANDARD_TEXT = readFileSync(new URL('../DefaultData/default.track.json', import.meta.url), 'utf8');

function standardCollection(): TrackParameterCollection {
  const l = readCollection(STANDARD_TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}

const standard = (): TrackParameterGroup => standardCollection().groups[0]!;

/** A copy of the standard collection with another tree (and, if given, other branchings) for a parameter. */
function withTree(id: string, tree: TreeNode, branchings?: Branching[], base = standard()): TrackParameterGroup {
  const change = (p: Parameter): Parameter => ({ ...p, tree, branchings: branchings ?? p.branchings });
  return { ...base, parameters: base.parameters.map((p) => (p.id === id ? change(p) : p)) };
}

const codes = (c: TrackParameterGroup) => groupProblems(c).map((p) => p.code);

const V = (...segments: [number | null, boolean][]): Branching[] => [{ criterion: 'V', segments: segments.map(([up_to, included]) => ({ up_to, included })) }];
const byV = (...values: number[]): TreeNode => ({ criterion: 'V', segments: values.map((value) => ({ value })) });

// The starting table, row by row: track type, side, Vmax and the values of each parameter.
const COLUMNS = ['T_voie', 'T_No', 'T_Nu_a', 'T_Nu_na', 'T_D', 'T_osc', 'T_osc_alfa', 'T_charge', 'T_susp'] as const;
const TABLE: [string, string, number, ...number[]][] = [
  ['no_ballast', 'inside', 80, 0.005, 0.005, 0.005, 0.005, 0.005, 0.007, 0.1, 0.77, 0.23],
  ['no_ballast', 'inside', 350, 0.005, 0.005, 0.005, 0.005, 0.005, 0.007, 0.1, 0.77, 0.23],
  ['no_ballast', 'outside', 80, 0.005, 0.005, 0.005, 0.005, 0.005, 0.039, 0.6, 0.77, 0.23],
  ['no_ballast', 'outside', 350, 0.005, 0.005, 0.005, 0.005, 0.005, 0.039, 0.6, 0.77, 0.23],
  ['ballast_poor', 'inside', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.013, 0.2, 0.77, 0.23],
  ['ballast_poor', 'inside', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.013, 0.2, 0.77, 0.23],
  ['ballast_poor', 'outside', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.065, 1, 0.77, 0.23],
  ['ballast_poor', 'outside', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.065, 1, 0.77, 0.23],
  ['ballast_good', 'inside', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.007, 0.1, 0.77, 0.23],
  ['ballast_good', 'inside', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.007, 0.1, 0.77, 0.23],
  ['ballast_good', 'outside', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.039, 0.6, 0.77, 0.23],
  ['ballast_good', 'outside', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.039, 0.6, 0.77, 0.23],
];

describe('standard collection', () => {
  it('it is read without errors or problems', () => {
    expect(groupProblems(standard())).toEqual([]);
  });

  it.each(TABLE)('reproduces row %s, %s, V = %d', (track_type, side, V, ...expectedValues) => {
    const { values, errors } = prepareQuery(standard()).resolveScenario({ track_type, side, V });
    expect(errors).toEqual({});
    expect(COLUMNS.map((p) => values[p])).toEqual(expectedValues);
  });

  it('a parameter without criteria needs no scenario', () => {
    expect(prepareQuery(standard()).resolver('T_charge', {})).toEqual({ ok: true, value: 0.77, path: [] });
  });

  it('a parameter only asks for the criteria of its branch: without ballast, T_D does not depend on the speed', () => {
    const query = prepareQuery(standard());
    expect(query.resolver('T_D', { track_type: 'no_ballast' })).toMatchObject({ ok: true, value: 0.005 });
    expect(query.resolver('T_D', { track_type: 'ballast_good' })).toEqual({ ok: false, error: { code: 'missing_criterion', criterion: 'V' } });
  });

  it('returns the path the value comes from', () => {
    const r = prepareQuery(standard()).resolver('T_D', { track_type: 'ballast_poor', V: 120 });
    expect(r).toEqual({ ok: true, value: 0.015, path: [{ criterion: 'track_type', branch: 0 }, { criterion: 'V', segment: 1 }] });
  });
});

describe('speed segments, unique to each parameter', () => {
  const td = (V: number) => prepareQuery(standard()).resolver('T_D', { track_type: 'ballast_poor', V });

  it('the included end belongs to the segment; just above it, to the next one', () => {
    expect(td(80)).toMatchObject({ value: 0.02 });
    expect(td(80.001)).toMatchObject({ value: 0.015 });
    expect(td(0)).toMatchObject({ value: 0.02 });
  });

  it('a non-included end passes to the next segment', () => {
    const query = prepareQuery(withTree('T_D', byV(1, 2), V([80, false], [350, true])));
    expect(query.resolver('T_D', { V: 79.999 })).toMatchObject({ value: 1 });
    expect(query.resolver('T_D', { V: 80 })).toMatchObject({ value: 2 });
  });

  it('below the minimum there is no value; above, the last segment covers everything', () => {
    expect(td(1000)).toMatchObject({ ok: true });
    expect(td(-1)).toEqual({ ok: false, error: { code: 'out_of_range', criterion: 'V', value: -1 } });
  });

  it('an open last segment covers everything that remains above', () => {
    const collection = withTree('T_D', byV(1, 2), V([80, true], [null, true]));
    expect(groupProblems(collection)).toEqual([]);
    expect(prepareQuery(collection).resolver('T_D', { V: 1000 })).toMatchObject({ value: 2 });
  });

  it('all the speed nodes of the parameter share the same segments', () => {
    const byType: TreeNode = {
      criterion: 'track_type',
      branches: [
        { values: ['no_ballast'], tree: byV(1, 2) },
        { values: ['ballast_poor', 'ballast_good'], tree: byV(3, 4) },
      ],
    };
    const query = prepareQuery(withTree('T_D', byType, V([100, true], [null, true])));
    expect(query.resolver('T_D', { track_type: 'no_ballast', V: 150 })).toMatchObject({ value: 2 });
    expect(query.resolver('T_D', { track_type: 'ballast_good', V: 100 })).toMatchObject({ value: 3 });
  });
});

describe('query errors', () => {
  const query = () => prepareQuery(standard());

  it('an unexpected list value', () => {
    expect(query().resolver('T_voie', { track_type: 'placa' })).toEqual({ ok: false, error: { code: 'unexpected_value', criterion: 'track_type', value: 'placa' } });
  });

  it('a number where a list value is expected, and vice versa', () => {
    expect(query().resolver('T_voie', { track_type: 3 })).toMatchObject({ ok: false, error: { code: 'unexpected_value' } });
    expect(query().resolver('T_D', { track_type: 'ballast_poor', V: 'fast' })).toMatchObject({ ok: false, error: { code: 'unexpected_value' } });
  });

  it('a parameter that does not exist', () => {
    expect(query().resolver('K', {})).toEqual({ ok: false, error: { code: 'unknown_parameter', parameter: 'K' } });
  });

  it('the resolved scenario separates values from errors', () => {
    const r = query().resolveScenario({ track_type: 'ballast_poor' });
    expect(Object.keys(r.errors)).toEqual(['T_D', 'T_osc', 'T_osc_alfa']);
    expect(r.values.T_voie).toBe(0.025);
  });
});

describe('problems of the branches', () => {
  it('a list value without a branch and another in two branches', () => {
    const c = withTree('T_voie', {
      criterion: 'track_type',
      branches: [
        { values: ['ballast_poor', 'ballast_good'], tree: { value: 1 } },
        { values: ['ballast_good'], tree: { value: 2 } },
      ],
    });
    expect(groupProblems(c)).toEqual([
      { code: 'value_in_several_branches', where: { parameter: 'T_voie', path: [{ criterion: 'track_type', branch: 1 }] }, detail: 'ballast_good' },
      { code: 'value_without_branch', where: { parameter: 'T_voie', path: [] }, detail: 'no_ballast' },
    ]);
  });

  it('a branch covers contiguous values in the order of the criterion, like a merged cell', () => {
    const skipped = withTree('T_voie', {
      criterion: 'track_type',
      branches: [
        { values: ['no_ballast', 'ballast_good'], tree: { value: 1 } },
        { values: ['ballast_poor'], tree: { value: 2 } },
      ],
    });
    expect(codes(skipped)).toEqual(['non_contiguous_branch']);
    const unordered = withTree('T_voie', {
      criterion: 'track_type',
      branches: [
        { values: ['no_ballast'], tree: { value: 1 } },
        { values: ['ballast_good', 'ballast_poor'], tree: { value: 2 } },
      ],
    });
    expect(codes(unordered)).toEqual(['non_contiguous_branch']);
  });

  it('an empty branch or one with a value that does not exist', () => {
    const c = withTree('T_voie', {
      criterion: 'track_type',
      branches: [
        { values: [], tree: { value: 1 } },
        { values: ['ballast_poor', 'ballast_good', 'no_ballast', 'placa'], tree: { value: 2 } },
      ],
    });
    expect(codes(c)).toEqual(['empty_branch', 'unknown_value']);
  });

  it('the criteria go in catalogue order and only once per path', () => {
    const all = ['ballast_poor', 'ballast_good', 'no_ballast'];
    const side: TreeNode = { criterion: 'side', branches: [{ values: ['inside', 'outside'], tree: { value: 1 } }] };
    const sideBeforeType: TreeNode = { criterion: 'side', branches: [{ values: ['inside', 'outside'], tree: { criterion: 'track_type', branches: [{ values: all, tree: { value: 1 } }] } }] };
    expect(codes(withTree('T_voie', sideBeforeType))).toEqual(['criterion_out_of_order']);
    const sideTwice: TreeNode = { criterion: 'side', branches: [{ values: ['inside', 'outside'], tree: side }] };
    expect(codes(withTree('T_voie', sideTwice))).toEqual(['criterion_out_of_order']);
  });

  it('a criterion that does not exist or of another type', () => {
    expect(codes(withTree('T_voie', { criterion: 'cant', branches: [] }))).toEqual(['unknown_criterion']);
    expect(codes(withTree('T_voie', { criterion: 'V', branches: [{ values: ['x'], tree: { value: 1 } }] }))).toEqual(['criterion_of_other_type']);
    expect(codes(withTree('T_voie', { criterion: 'side', segments: [] }))).toEqual(['criterion_of_other_type']);
  });
});

describe('problems of the branchings', () => {
  it('empty, decreasing or open segments before the end', () => {
    expect(codes(withTree('T_D', byV(), [{ criterion: 'V', segments: [] }]))).toEqual(['no_segments']);
    expect(codes(withTree('T_D', byV(1, 2, 3), V([100, true], [80, true], [null, true])))).toEqual(['segment_not_increasing']);
    expect(codes(withTree('T_D', byV(1, 2), V([null, true], [80, true])))).toEqual(['last_segment_closed', 'open_segment_not_last', 'segment_not_increasing']);
    expect(codes(withTree('T_D', byV(1, 2), V([0, true], [null, true])))).toEqual(['segment_not_increasing']);
  });

  it('the last segment always reaches infinity', () => {
    expect(groupProblems(withTree('T_D', byV(1, 2), V([80, true], [350, true])))).toEqual([
      { code: 'last_segment_closed', where: { parameter: 'T_D', path: [{ criterion: 'V', segment: 1 }] } },
    ]);
  });

  it('each speed node has as many subtrees as the parameter has segments', () => {
    expect(groupProblems(withTree('T_D', byV(1, 2, 3), V([80, true], [null, true])))).toEqual([
      { code: 'number_of_segments', where: { parameter: 'T_D', path: [] }, detail: '3/2' },
    ]);
  });

  it('a speed node without a branching in the parameter', () => {
    expect(codes(withTree('T_voie', byV(1, 2)))).toEqual(['branching_missing']);
  });

  it('a branching that the tree does not use, or a repeated one', () => {
    expect(codes(withTree('T_D', { value: 1 }))).toEqual(['branching_unused']);
    const repeated = [...V([80, true], [null, true]), ...V([100, true], [null, true])];
    expect(codes(withTree('T_D', byV(1, 2), repeated))).toEqual(['branching_repeated']);
  });

  it('a branching of a list criterion or an unknown one', () => {
    expect(codes(withTree('T_voie', { value: 1 }, [{ criterion: 'side', segments: [{ up_to: 1, included: true }] }]))).toEqual(['criterion_of_other_type', 'branching_unused']);
    expect(codes(withTree('T_voie', { value: 1 }, [{ criterion: 'cant', segments: [{ up_to: 1, included: true }] }]))).toEqual(['unknown_criterion', 'branching_unused']);
  });
});

describe('parameter catalogue', () => {
  it('flags the parameters that are missing and those that are not in the catalogue', () => {
    const base = standard();
    const c: TrackParameterGroup = { ...base, parameters: [...base.parameters.filter((p) => p.id !== 'T_susp'), { id: 'K', branchings: [], tree: { value: 1 } }] };
    expect(groupProblems(c)).toEqual([
      { code: 'parameter_out_of_catalog', where: { path: [] }, detail: 'K' },
      { code: 'missing_parameter', where: { path: [] }, detail: 'T_susp' },
    ]);
  });

  it('segment ends are integers', () => {
    expect(codes(withTree('T_D', byV(1, 2), V([80.5, true], [null, true])))).toEqual(['segment_not_integer']);
  });
});

describe('problems of a group', () => {
  it('the parameters are those of the catalogue: not repeated, not unknown, not missing', () => {
    const base = standard();
    expect(codes({ ...base, parameters: [...base.parameters, base.parameters[0]!] })).toEqual(['parameter_repeated']);
    expect(codes({ ...base, parameters: [...base.parameters, { id: 'T_nuevo', branchings: [], tree: { value: 1 } }] })).toEqual(['parameter_out_of_catalog']);
    expect(codes({ ...base, parameters: base.parameters.filter((p) => p.id !== 'T_susp') })).toEqual(['missing_parameter']);
  });
});

describe('criteria fixed', () => {
  it('they are the track type, the side and the speed, in that order, with the values of the table from left to right', () => {
    expect(CRITERIA.map((c) => c.id)).toEqual(['track_type', 'side', 'V']);
    expect(CRITERIA[0]).toEqual({ id: 'track_type', type: 'list', values: ['ballast_poor', 'ballast_good', 'no_ballast'] });
    expect(CRITERIA[1]).toEqual({ id: 'side', type: 'list', values: ['inside', 'outside'] });
    expect(CRITERIA[2]).toEqual({ id: 'V', type: 'intervals', unit: 'km/h', minimum: 0 });
  });

  it('a group does not store them: a file with criteria is rejected', () => {
    expect(standard()).not.toHaveProperty('criteria');
  });
});

describe('problems of the collection', () => {
  it('the groups have a name, different in each one, and there is at least one', () => {
    const c = standardCollection();
    const g = c.groups[0]!;
    expect(collectionProblems(c)).toEqual([]);
    expect(collectionProblems({ ...c, groups: [] }).map((p) => p.code)).toEqual(['no_groups']);
    const poor = { ...c, groups: [g, { ...g, name: ' ' }, { ...g, name: 'standard ' }] };
    expect(collectionProblems(poor)).toEqual([
      { code: 'group_without_name', where: { path: [] }, detail: '2' },
      { code: 'group_repeated', where: { path: [] }, detail: 'standard' },
    ]);
  });
});

describe('file', () => {
  /** The standard file with a change made to its JSON. */
  function changedStandard(change: (json: any) => void): string {
    const json = JSON.parse(STANDARD_TEXT);
    change(json);
    return JSON.stringify(json);
  }

  it('serializing and reading again gives the same collection', () => {
    const c = standardCollection();
    expect(readCollection(serializeCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('rejects badly written JSON and an unknown schema version', () => {
    expect(readCollection('{')).toEqual({ ok: false, errors: [{ code: 'invalid_json' }] });
    expect(readCollection(changedStandard((j) => (j.schema_version = 6)))).toEqual({ ok: false, errors: [{ code: 'version_unsupported', detail: '6' }] });
  });

  it('only reads the current version: earlier ones stored the criteria', () => {
    for (const version of [1, 2, 3, 4]) {
      expect(readCollection(changedStandard((j) => (j.schema_version = version)))).toEqual({ ok: false, errors: [{ code: 'version_unsupported', detail: String(version) }] });
    }
  });

  it('reads the safety factors of the standard collection: K per direction and point, and k\'', () => {
    expect(standard().safety).toEqual({
      K: { lateral: { pt: 1.2, other_upper: 1.2, other_lower: 1 }, vertical: { pt: 1.2, other_upper: 1, other_lower: 1 } },
      pantograph_k: 1,
    });
  });

  it('requires the safety factors and rejects whatever is not a number or an unknown key', () => {
    const sin = changedStandard((j) => delete j.groups[0].safety);
    expect(readCollection(sin)).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.groups[0].safety', expected: 'object' }] });
    const text = changedStandard((j) => (j.groups[0].safety.K.vertical.pt = '1,2'));
    expect(readCollection(text)).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.groups[0].safety.K.vertical.pt', expected: 'number' }] });
    const extra = changedStandard((j) => (j.groups[0].safety.K.lateral.others = 1));
    expect(readCollection(extra)).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.groups[0].safety.K.lateral.others' }] });
  });

  it('rejects unknown keys, such as a calculated result stored by mistake', () => {
    const text = changedStandard((j) => (j.groups[0].parameters[7].result = 0.77));
    expect(readCollection(text)).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.groups[0].parameters[7].result' }] });
  });

  it('rejects the criteria, which are no longer stored', () => {
    const text = changedStandard((j) => (j.groups[0].criteria = []));
    expect(readCollection(text)).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.groups[0].criteria' }] });
  });

  it('requires the description of each group and the branching of each parameter, even if empty', () => {
    const withoutDescription = changedStandard((j) => delete j.groups[0].description);
    expect(readCollection(withoutDescription)).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.groups[0].description', expected: 'text' }] });
    const text = changedStandard((j) => delete j.groups[0].parameters[0].branchings);
    expect(readCollection(text)).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.groups[0].parameters[0].branchings', expected: 'list' }] });
  });

  it('indicates the path of a value with the wrong type', () => {
    const text = changedStandard((j) => (j.groups[0].parameters[7].tree.value = '0,77'));
    expect(readCollection(text)).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.groups[0].parameters[7].tree.value', expected: 'number' }] });
  });
});

describe('double extension of the collections', () => {
  it('it is added when saving if missing, and a bare .json becomes .track.json', () => {
    expect(withCollectionExtension('C:\\obras\\standard')).toBe('C:\\obras\\standard.track.json');
    expect(withCollectionExtension('C:\\obras\\standard.json')).toBe('C:\\obras\\standard.track.json');
    expect(withCollectionExtension('C:\\obras\\standard.TRACK.json')).toBe('C:\\obras\\standard.TRACK.json');
    expect(withCollectionExtension('C:\\obras\\v1.2')).toBe('C:\\obras\\v1.2.track.json');
  });
});
