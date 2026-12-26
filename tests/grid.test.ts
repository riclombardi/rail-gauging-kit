import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { activateDependency } from '../src/core/trackParameters/edit';
import { readCollection } from '../src/core/trackParameters/file';
import type { TrackParameterGroup } from '../src/core/trackParameters/model';
import { layout } from '../src/core/trackParameters/grid';

function standard(): TrackParameterGroup {
  const l = readCollection(readFileSync(new URL('../DefaultData/default.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection.groups[0]!;
}

const ofParameter = (c: TrackParameterGroup, id: string) => layout(c).parameters.find((p) => p.parameter.id === id)!;
/** Rectangles as [row, column, rows, columns, value]. */
const carbodies = (c: TrackParameterGroup, id: string) => ofParameter(c, id).rectangles.map((r) => [r.row, r.column, r.rows, r.columns, r.value]);

describe('columns and headers', () => {
  it('six columns: three track types times two sides', () => {
    const d = layout(standard());
    expect(d.columns).toHaveLength(6);
    expect(d.columns[3]).toEqual(['ballast_good', 'outside']);
    expect(d.headers[0]!.map((c) => [c.value, c.columns])).toEqual([['ballast_poor', 2], ['ballast_good', 2], ['no_ballast', 2]]);
    expect(d.headers[1]!.map((c) => c.value)).toEqual(['inside', 'outside', 'inside', 'outside', 'inside', 'outside']);
  });
});

describe('cells combined', () => {
  it('a parameter without dependencies is one cell over the six columns', () => {
    expect(carbodies(standard(), 'T_charge')).toEqual([[0, 0, 1, 6, 0.77]]);
    expect(ofParameter(standard(), 'T_charge').depends).toEqual(new Set());
  });

  it('T_voie: one cell for the two kinds of ballast and another, on the right, for no ballast', () => {
    expect(carbodies(standard(), 'T_voie')).toEqual([[0, 0, 1, 4, 0.025], [0, 4, 1, 2, 0.005]]);
  });

  it('T_osc: one cell per column', () => {
    expect(carbodies(standard(), 'T_osc').map((c) => c[4])).toEqual([0.013, 0.065, 0.007, 0.039, 0.007, 0.039]);
  });

  it('T_D: two rows of segments and no ballast, on the right, merged vertically', () => {
    const d = ofParameter(standard(), 'T_D');
    expect(d.rows).toBe(2);
    expect(d.segmentCriterion).toBe('V');
    expect(d.segments).toEqual([
      { from: 0, fromIncluded: true, up_to: 80, included: true },
      { from: 80, fromIncluded: false, up_to: null, included: true },
    ]);
    expect(carbodies(standard(), 'T_D')).toEqual([[0, 0, 1, 4, 0.02], [0, 4, 2, 2, 0.005], [1, 0, 1, 4, 0.015]]);
    expect(d.depends).toEqual(new Set(['track_type', 'V']));
  });

  it('a parameter that only depends on the side repeats its value in each track type, with the same path', () => {
    const c = activateDependency(standard(), 'T_charge', 'side');
    const r = ofParameter(c, 'T_charge').rectangles;
    expect(r.map((x) => [x.column, x.columns])).toEqual([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]);
    expect(r[0]!.path).toEqual(r[2]!.path);
  });

  it('each rectangle carries the path of its leaf, to edit it', () => {
    expect(ofParameter(standard(), 'T_D').rectangles[2]!.path).toEqual([{ criterion: 'track_type', branch: 0 }, { criterion: 'V', segment: 1 }]);
  });
});

describe('trees that cannot be drawn', () => {
  it('a tree with gaps is not drawn and says so', () => {
    const c = standard();
    const broken: TrackParameterGroup = {
      ...c,
      parameters: c.parameters.map((p) => (p.id === 'T_voie' ? { ...p, tree: { criterion: 'track_type', branches: [{ values: ['no_ballast'], tree: { value: 1 } }] } } : p)),
    };
    expect(ofParameter(broken, 'T_voie')).toMatchObject({ problem: 'tree_not_drawable', rectangles: [] });
  });
});
