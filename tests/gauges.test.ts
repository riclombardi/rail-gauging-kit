import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addGauge,
  addPoint,
  duplicateGauge,
  GaugeEditError,
  writeCoordinate,
  makeGauge,
  freeName,
  removeGauge,
  removeLastPoint,
  renameGauge,
} from '../src/core/gauges/edit';
import { withGaugeExtension, readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import { markedHeight, fullContour, marks, drawingRange } from '../src/core/gauges/geometry';
import type { GaugeCollection } from '../src/core/gauges/model';
import { ORDER_CONDITIONS, respectsOrder, breaksOrder } from '../src/core/gauges/order';
import { initialProjections } from '../src/core/gauges/projections';
import { initialVerticals } from '../src/core/gauges/verticalProjections';
import { pointNames, positionP, positionPT, axisPoint, fullPoints, hasPAndPTPoints } from '../src/core/gauges/rules';
import { PARTS_SEPARATION_HEIGHT, inRange, rangeOf, B_RANGE, H_RANGES } from '../src/core/gauges/ranges';
import { zoomOf, MAX_ZOOM, zoomIn, centerOf, pan, metresPerPixel, ZOOM_STEP, viewBoxOf, fullView } from '../src/core/gauges/view';
import { zeroData } from '../src/core/gauges/basicData';
import { POINT_PROBLEMS, collectionProblems } from '../src/core/gauges/validation';

const TEXT = readFileSync(new URL('./data/test-gauges.gauge.json', import.meta.url), 'utf8');

function collection(): GaugeCollection {
  const l = readGaugeCollection(TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}

/**
 * The problems of a collection without those of the rules (basic data and projections, which the rules tests look at): new gauges and several of the
 * example ones have them at 0, and here the ones about the points are of interest.
 */
const problems = (c: GaugeCollection) => collectionProblems(c).filter((p) => p.code !== 'non_positive_datum' && !p.code.startsWith('projections_') && !p.code.startsWith('vertical_projection') && !p.code.startsWith('verticals_'));

const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof GaugeEditError) return e.code;
    throw e;
  }
  return 'no_error';
};

describe('example gauge collection', () => {
  it('it has the nine gauges, with their points (without the axis one, which is deduced), and no problems', () => {
    const c = collection();
    expect(c.gauges.map((g) => [g.name, g.points.length])).toEqual([
      ['G1', 7], ['G2', 6], ['GA', 7], ['GB', 6], ['GC', 5], ['GEA16', 7], ['GEB16', 7], ['GEC16', 5], ['GHE16', 9],
    ]);
    expect(problems(c)).toEqual([]);
  });

  it('G1 is the starting table: points from bottom to top, without the names of the points or the axis one, which are deduced', () => {
    const g1 = collection().gauges[0]!;
    expect(g1.points.map((p) => [p.b, p.h])).toEqual([[1.62, 0.4], [1.62, 1.17], [1.645, 1.17], [1.645, 3.25], [1.425, 3.7], [1.12, 4.01], [0.525, 4.31]]);
    expect(g1).not.toHaveProperty('description');
  });

  it('the axis point is deduced from the PT: b = 0 and the maximum height, that of the last point of the starting table', () => {
    const heights: Record<string, number> = { G1: 4.31, G2: 4.68, GA: 4.35, GB: 4.35, GC: 4.7, GEA16: 4.35, GEB16: 4.35, GEC16: 4.7, GHE16: 4.33 };
    for (const g of collection().gauges) {
      expect(axisPoint(g.points, g.type), g.name).toEqual({ b: 0, h: heights[g.name] });
      expect(fullPoints(g.points, g.type)).toHaveLength(g.points.length + 1);
      expect(fullPoints(g.points, g.type).at(-1)).toEqual(axisPoint(g.points, g.type));
    }
  });

});

describe('rules that name the points', () => {
  // The position of P and PT of each example gauge, in the starting table.
  const expectedValues: Record<string, [number, number]> = { G1: [3, 6], G2: [3, 5], GA: [3, 6], GB: [3, 5], GC: [3, 4], GEA16: [3, 6], GEB16: [3, 6], GEC16: [3, 4], GHE16: [5, 8] };

  it('P is the highest of those with the greatest b and PT the outermost of those with the greatest h, in the nine gauges', () => {
    for (const g of collection().gauges) expect([positionP(g.points), positionPT(g.points)], g.name).toEqual(expectedValues[g.name]);
  });

  it('each stored point carries its name: almost all none, and the axis one neither', () => {
    const names = pointNames(collection().gauges[0]!.points, 'upper_parts');
    expect(names.map((n) => n.join('/'))).toEqual(['', '', '', 'P', '', '', 'PT']);
  });

  it('the axis point follows the PT when it changes, and does not exist without valid points', () => {
    const c = writeCoordinate(collection(), 0, 6, 'h', 4.5);
    expect(axisPoint(c.gauges[0]!.points, 'upper_parts')).toEqual({ b: 0, h: 4.5 });
    expect(axisPoint([], 'upper_parts')).toBeNull();
    expect(fullPoints([], 'upper_parts')).toEqual([]);
    expect(axisPoint([{ b: Number.NaN, h: 1 }], 'upper_parts')).toBeNull();
  });

  it('they are recalculated when the gauge changes: P and PT follow the points, not their position', () => {
    const c = writeCoordinate(collection(), 0, 4, 'b', 1.7); // point 5 becomes the widest
    expect(positionP(c.gauges[0]!.points)).toBe(4);
    const raised = writeCoordinate(c, 0, 6, 'h', 4.5); // and point 7 the highest
    expect(positionPT(raised.gauges[0]!.points)).toBe(6);
  });

  it('the same point can be P and PT, and ties are won by the first one', () => {
    const rectangle = [{ b: 1, h: 0 }, { b: 1, h: 2 }, { b: 0, h: 2 }];
    expect(pointNames(rectangle, 'upper_parts').map((n) => n.join('/'))).toEqual(['', 'P/PT', '']);
    expect(positionP([{ b: 1, h: 2 }, { b: 1, h: 2 }])).toBe(0);
  });

  it('without valid points there is no P or PT, and points with a value that is not a number are ignored', () => {
    expect([positionP([]), positionPT([])]).toEqual([null, null]);
    expect(positionP([{ b: Number.NaN, h: 1 }, { b: 1, h: 1 }])).toBe(1);
    expect(pointNames([{ b: Number.NaN, h: Number.NaN }], 'upper_parts')).toEqual([[]]);
  });
});

describe('gauge file', () => {
  const changed = (change: (j: any) => void) => {
    const j = JSON.parse(TEXT);
    change(j);
    return JSON.stringify(j);
  };

  it('serializing and reading again gives the same collection', () => {
    const c = collection();
    expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
  });

  it('rejects badly written JSON and an unknown schema version', () => {
    expect(readGaugeCollection('{')).toEqual({ ok: false, errors: [{ code: 'invalid_json' }] });
    expect(readGaugeCollection(changed((j) => (j.schema_version = 3)))).toEqual({ ok: false, errors: [{ code: 'version_unsupported', detail: '3' }] });
  });

  it('the type of each gauge is one of the three fixed ones', () => {
    expect(collection().gauges.every((g) => g.type === 'upper_parts')).toBe(true);
    expect(readGaugeCollection(changed((j) => (j.gauges[0].type = 'pantograph')))).toMatchObject({ ok: true });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].type = 'other')))).toEqual({
      ok: false,
      errors: [{ code: 'invalid_shape', jsonPath: '$.gauges[0].type', expected: '"upper_parts", "lower_parts", "pantograph"' }],
    });
    expect(readGaugeCollection(changed((j) => delete j.gauges[0].type))).toMatchObject({ ok: false });
  });

  it('rejects unknown keys, such as the name of a point (which is not stored) or a result, and wrong types', () => {
    expect(readGaugeCollection(changed((j) => (j.gauges[0].result = 1)))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.gauges[0].result' }] });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].points[3].point_name = 'P')))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.gauges[0].points[3].point_name' }] });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].description = '')))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.gauges[0].description' }] });
    expect(readGaugeCollection(changed((j) => (j.gauges[0].points[0].b = '1,62')))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.gauges[0].points[0].b', expected: 'number' }] });
  });

  it('the double extension is added when saving, and a bare .json becomes .gauge.json', () => {
    expect(withGaugeExtension('C:\\obras\\gauges')).toBe('C:\\obras\\gauges.gauge.json');
    expect(withGaugeExtension('C:\\obras\\gauges.json')).toBe('C:\\obras\\gauges.gauge.json');
    expect(withGaugeExtension('C:\\obras\\gauges.GAUGE.json')).toBe('C:\\obras\\gauges.GAUGE.json');
  });
});

describe('point edits', () => {
  it('writeCoordinate changes only that coordinate, without touching the starting collection', () => {
    const c = collection();
    const newCollection = writeCoordinate(c, 0, 1, 'b', 1.7);
    expect(newCollection.gauges[0]!.points[1]).toEqual({ b: 1.7, h: 1.17 });
    expect(newCollection.gauges[1]).toBe(c.gauges[1]);
    expect(c.gauges[0]!.points[1]!.b).toBe(1.62);
  });

  it('accepts zero (the track axis) and rejects non-numbers and points that do not exist', () => {
    const c = collection();
    expect(writeCoordinate(c, 0, 0, 'b', 0).gauges[0]!.points[0]!.b).toBe(0);
    expect(codeOf(() => writeCoordinate(c, 0, 0, 'h', Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeCoordinate(c, 0, 99, 'h', 1))).toBe('point_missing');
    expect(codeOf(() => writeCoordinate(c, 99, 0, 'h', 1))).toBe('gauge_missing');
  });

  it('adding puts at the end a point with the coordinates of the last one, which is flagged as repeated until changed', () => {
    const c = addPoint(collection(), 0);
    const p = c.gauges[0]!.points;
    expect(p).toHaveLength(8);
    expect(p[7]).toEqual({ b: 0.525, h: 4.31 });
    expect(problems(c).map((x) => x.code)).toEqual(['point_repeated']);
    expect(collection().gauges[0]!.points).toHaveLength(7);
  });

  it('removing deletes the last point and a gauge keeps at least two', () => {
    const c = removeLastPoint(collection(), 0);
    expect(c.gauges[0]!.points).toHaveLength(6);
    expect(c.gauges[0]!.points.at(-1)).toEqual({ b: 1.12, h: 4.01 });
    const minimum = { ...c, gauges: [{ ...c.gauges[0]!, points: c.gauges[0]!.points.slice(0, 2) }] };
    expect(codeOf(() => removeLastPoint(minimum, 0))).toBe('minimum_points');
    expect(codeOf(() => addPoint(collection(), 99))).toBe('gauge_missing');
  });

});

describe('coordinate ranges by type', () => {
  it('widths go from 0 to 2 m in all types and heights depend on the type', () => {
    expect(B_RANGE).toEqual({ min: 0, max: 2, minIncluded: true, maxIncluded: true });
    expect(H_RANGES.upper_parts).toEqual({ min: 0.1, max: 5, minIncluded: true, maxIncluded: true });
    expect(H_RANGES.lower_parts).toEqual({ min: 0, max: 0.4, minIncluded: true, maxIncluded: true });
    expect(H_RANGES.pantograph).toEqual({ min: 4, max: 6.5, minIncluded: false, maxIncluded: false });
    for (const type of ['upper_parts', 'lower_parts', 'pantograph'] as const) expect(rangeOf(type, 'b')).toBe(B_RANGE);
    expect(rangeOf('pantograph', 'h')).toBe(H_RANGES.pantograph);
  });

  it('in the upper parts h goes from 0,1 to 5, ends included', () => {
    const r = rangeOf('upper_parts', 'h');
    expect([0.1, 0.4, 0.4001, 3, 4.999, 5].every((v) => inRange(v, r))).toBe(true);
    expect([0.0999, 0, 5.0001, -1].some((v) => inRange(v, r))).toBe(false);
  });

  it('in the lower parts h goes from 0 to 0,4, ends included', () => {
    const r = rangeOf('lower_parts', 'h');
    expect([0, 0.2, 0.4].every((v) => inRange(v, r))).toBe(true);
    expect([-0.0001, 0.4001, 1].some((v) => inRange(v, r))).toBe(false);
  });

  it('in the pantograph h is greater than 4 and smaller than 6,5, ends excluded', () => {
    const r = rangeOf('pantograph', 'h');
    expect([4.0001, 5, 6.4999].every((v) => inRange(v, r))).toBe(true);
    expect([4, 6.5, 3.9, 7].some((v) => inRange(v, r))).toBe(false);
  });

  it('b goes from 0 to 2, ends included, and a value that is not a number is in no range', () => {
    expect([0, 1.72, 2].every((v) => inRange(v, B_RANGE))).toBe(true);
    expect([-0.001, 2.001].some((v) => inRange(v, B_RANGE))).toBe(false);
    expect([Number.NaN, Number.POSITIVE_INFINITY].some((v) => inRange(v, B_RANGE))).toBe(false);
  });

  it('the nine example upper-parts gauges meet the ranges, and their ends are valid', () => {
    for (const g of collection().gauges) {
      expect(g.points.every((p) => inRange(p.b, rangeOf(g.type, 'b')) && inRange(p.h, rangeOf(g.type, 'h'))), g.name).toBe(true);
    }
    expect(collection().gauges[0]!.points[0]!.h).toBe(0.4); // the first point of G1 is right at the lower limit
  });

  it('writing a coordinate outside the range of its type is rejected, and inside it is accepted', () => {
    const c = collection();
    expect(codeOf(() => writeCoordinate(c, 0, 0, 'h', 0.05))).toBe('out_of_range');
    expect(codeOf(() => writeCoordinate(c, 0, 6, 'h', 5.01))).toBe('out_of_range');
    expect(codeOf(() => writeCoordinate(c, 0, 0, 'b', 2.01))).toBe('out_of_range');
    expect(codeOf(() => writeCoordinate(c, 0, 0, 'b', -0.1))).toBe('out_of_range');
    expect(writeCoordinate(c, 0, 6, 'h', 5).gauges[0]!.points[6]!.h).toBe(5);
    expect(writeCoordinate(c, 0, 0, 'b', 2).gauges[0]!.points[0]!.b).toBe(2);
    const lower = addGauge({ ...c, gauges: [] }, 'lower', 'lower_parts');
    expect(codeOf(() => writeCoordinate(lower, 0, 0, 'h', 0.5))).toBe('out_of_range');
    expect(writeCoordinate(lower, 0, 0, 'h', 0.1).gauges[0]!.points[0]!.h).toBe(0.1);
    const pantograph = addGauge({ ...c, gauges: [] }, 'pantograph', 'pantograph');
    expect(codeOf(() => writeCoordinate(pantograph, 0, 0, 'h', 4))).toBe('out_of_range');
    expect(writeCoordinate(pantograph, 0, 0, 'h', 6.4).gauges[0]!.points[0]!.h).toBe(6.4);
  });

  it('a new gauge of each type starts with two points at 0, which are flagged if they do not fit its type', () => {
    const empty = { ...collection(), gauges: [] };
    expect(problems(addGauge(empty, 'X', 'lower_parts')).map((p) => p.code)).toEqual(['point_repeated']); // 0 is in the range of the lower parts
    expect(problems(addGauge(empty, 'X', 'upper_parts')).map((p) => p.code)).toEqual(['out_of_range', 'out_of_range', 'point_repeated']); // h = 0 < 0,4
    expect(problems(addGauge(empty, 'X', 'pantograph')).map((p) => p.code)).toEqual(['out_of_range', 'out_of_range', 'point_repeated']);
  });

});

describe('P and PT only exist in the upper parts', () => {
  const points = collection().gauges[0]!.points;

  it('only the upper parts have P and PT points', () => {
    expect(hasPAndPTPoints('upper_parts')).toBe(true);
    expect(hasPAndPTPoints('lower_parts')).toBe(false);
    expect(hasPAndPTPoints('pantograph')).toBe(false);
  });

  it('in the lower parts and the pantograph no point has a name', () => {
    for (const type of ['lower_parts', 'pantograph'] as const) {
      expect(pointNames(points, type).every((n) => n.length === 0), type).toBe(true);
    }
    expect(pointNames(points, 'upper_parts').some((n) => n.length > 0)).toBe(true);
  });

  it('without PT there is no axis point: in the lower parts and the pantograph the last point is joined to its mirror image', () => {
    for (const type of ['lower_parts', 'pantograph'] as const) {
      expect(axisPoint(points, type), type).toBeNull();
      expect(fullPoints(points, type), type).toHaveLength(points.length);
    }
    const c = fullContour([{ b: 1, h: 1 }, { b: 0.5, h: 2 }], 'lower_parts');
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0.5, 2], [1, 1]]);
  });
});

describe('order conditions of the points by type', () => {
  it('upper parts: h does not decrease; lower parts: b does not increase; pantograph: no conditions', () => {
    expect(ORDER_CONDITIONS.upper_parts).toEqual({ hDoesNotDecrease: true, bDoesNotGrow: false });
    expect(ORDER_CONDITIONS.lower_parts).toEqual({ hDoesNotDecrease: false, bDoesNotGrow: true });
    expect(ORDER_CONDITIONS.pantograph).toEqual({ hDoesNotDecrease: false, bDoesNotGrow: false });
  });

  it('breaksOrder compares a point with the previous one in the coordinate that corresponds to the type', () => {
    expect(breaksOrder('upper_parts', 'h', 2, 1.9)).toBe(true);
    expect(breaksOrder('upper_parts', 'h', 2, 2)).toBe(false);
    expect(breaksOrder('upper_parts', 'h', 2, 3)).toBe(false);
    expect(breaksOrder('upper_parts', 'b', 1, 2)).toBe(false); // the b of the upper parts goes up (1,62 → 1,645 in G1)
    expect(breaksOrder('lower_parts', 'b', 1, 1.1)).toBe(true);
    expect(breaksOrder('lower_parts', 'b', 1, 1)).toBe(false);
    expect(breaksOrder('lower_parts', 'h', 0.3, 0.1)).toBe(false);
    expect(breaksOrder('pantograph', 'h', 6, 4)).toBe(false);
    expect(breaksOrder('pantograph', 'b', 0, 2)).toBe(false);
  });

  it('a value respects the order if it satisfies it with the previous point and with the next one', () => {
    const p = collection().gauges[0]!.points; // h: 0,4 · 1,17 · 1,17 · 3,25 · 3,7 · 4,01 · 4,31
    expect(respectsOrder('upper_parts', p, 3, 'h', 3.25)).toBe(true);
    expect(respectsOrder('upper_parts', p, 3, 'h', 3.7)).toBe(true); // equal to the next one
    expect(respectsOrder('upper_parts', p, 3, 'h', 3.71)).toBe(false); // greater than the next one
    expect(respectsOrder('upper_parts', p, 3, 'h', 1.16)).toBe(false); // smaller than the previous one
    expect(respectsOrder('upper_parts', p, 0, 'h', 0.4)).toBe(true); // the first one only has a next one
    expect(respectsOrder('upper_parts', p, 6, 'h', 5)).toBe(true); // the last one only has a previous one
  });

  it('in the upper parts, writing an h that goes below the previous point or above the next one is rejected', () => {
    const c = collection();
    expect(codeOf(() => writeCoordinate(c, 0, 3, 'h', 1.0))).toBe('order_h');
    expect(codeOf(() => writeCoordinate(c, 0, 3, 'h', 3.8))).toBe('order_h');
    expect(writeCoordinate(c, 0, 3, 'h', 3.7).gauges[0]!.points[3]!.h).toBe(3.7);
    // The b of the upper parts has no conditions: it may go up.
    expect(writeCoordinate(c, 0, 1, 'b', 1.9).gauges[0]!.points[1]!.b).toBe(1.9);
  });

  it('in the lower parts, a b that grows with respect to the previous one or shrinks with respect to the next one is rejected', () => {
    const lower = { ...collection(), gauges: [{ name: 'GI', type: 'lower_parts' as const, points: [{ b: 1.5, h: 0.1 }, { b: 1.2, h: 0.2 }, { b: 0.5, h: 0.3 }], rules: makeGauge('GI', 'lower_parts').rules }] };
    expect(problems(lower)).toEqual([]);
    expect(codeOf(() => writeCoordinate(lower, 0, 1, 'b', 1.6))).toBe('order_b');
    expect(codeOf(() => writeCoordinate(lower, 0, 1, 'b', 0.4))).toBe('order_b');
    expect(writeCoordinate(lower, 0, 1, 'b', 1.5).gauges[0]!.points[1]!.b).toBe(1.5);
    expect(writeCoordinate(lower, 0, 1, 'h', 0.05).gauges[0]!.points[1]!.h).toBe(0.05); // the h of the lower parts has no conditions
  });

  it('in the pantograph there are no order conditions', () => {
    const p = { ...collection(), gauges: [{ name: 'P', type: 'pantograph' as const, points: [{ b: 0.5, h: 6 }, { b: 1.5, h: 4.5 }, { b: 0.2, h: 5 }], rules: collection().gauges[0]!.rules }] };
    expect(problems(p)).toEqual([]);
    expect(writeCoordinate(p, 0, 1, 'h', 6.4).gauges[0]!.points[1]!.h).toBe(6.4);
    expect(writeCoordinate(p, 0, 2, 'b', 2).gauges[0]!.points[2]!.b).toBe(2);
  });

  it('the validation flags the point that breaks the order with respect to the previous one, and the example ones meet it', () => {
    const c = collection();
    expect(problems(c)).toEqual([]);
    const g = c.gauges[0]!;
    const poor = { ...c, gauges: [{ ...g, points: g.points.map((p, k) => (k === 4 ? { ...p, h: 1 } : p)) }, ...c.gauges.slice(1)] };
    expect(problems(poor)).toEqual([
      { code: 'order_h', where: { gauge: 0, point: 4, coordinate: 'h' } },
    ]);
  });
});

describe('gauge type', () => {
  it('the type is fixed when the gauge is created: each new gauge is of the type it is given, and the example ones, upper parts', () => {
    const empty = { ...collection(), gauges: [] };
    for (const type of ['upper_parts', 'lower_parts', 'pantograph'] as const) {
      expect(addGauge(empty, 'X', type).gauges[0]).toEqual({ name: 'X', type, points: [{ b: 0, h: 0 }, { b: 0, h: 0 }], rules: { data: zeroData(type), projections: initialProjections(), ...initialVerticals(type) } });
      expect(makeGauge('X', type).type).toBe(type);
    }
    expect(collection().gauges.every((g) => g.type === 'upper_parts')).toBe(true);
  });

  it('there is no way to change the type of a gauge: the edits module has no such function', async () => {
    const edits = await import('../src/core/gauges/edit');
    expect('changeType' in edits).toBe(false);
  });

  it('a duplicate keeps the type, and gauges of several types can be in the same collection', () => {
    const c = addGauge(collection(), 'low', 'lower_parts');
    const d = duplicateGauge(c, c.gauges.length - 1);
    expect(d.gauges.slice(-2).map((g) => [g.name, g.type])).toEqual([['low', 'lower_parts'], ['low 2', 'lower_parts']]);
    expect(d.gauges.filter((g) => g.type === 'upper_parts')).toHaveLength(9);
  });

  it('the name of a gauge is unique within its type: there can be an upper-parts one and a lower-parts one with the same name', () => {
    const c = addGauge(collection(), 'low', 'lower_parts');
    expect(addGauge(c, 'G1', 'lower_parts').gauges.at(-1)!.name).toBe('G1'); // there is no other G1 in the lower parts
    expect(addGauge(c, 'G1', 'upper_parts').gauges.at(-1)!.name).toBe('G1 2');
    expect(codeOf(() => renameGauge(c, c.gauges.length - 1, 'G1'))).toBe('no_error');
    expect(codeOf(() => renameGauge(c, 0, 'GA'))).toBe('gauge_repeated');
    const two = addGauge(c, 'G1', 'lower_parts');
    expect(problems(two).filter((p) => p.code === 'gauge_repeated')).toEqual([]); // the lower G1 and the upper G1 are not repeated
    expect(problems({ ...two, gauges: [...two.gauges, { ...two.gauges.at(-1)! }] }).filter((p) => p.code === 'gauge_repeated')).toEqual([{ code: 'gauge_repeated', where: {}, detail: 'G1' }]);
  });
});

describe('gauge edits', () => {
  it('renaming removes spaces and does not accept an empty or repeated name', () => {
    const c = collection();
    expect(renameGauge(c, 0, ' G1b ').gauges[0]!.name).toBe('G1b');
    expect(codeOf(() => renameGauge(c, 0, '  '))).toBe('gauge_without_name');
    expect(codeOf(() => renameGauge(c, 0, 'GA'))).toBe('gauge_repeated');
    expect(renameGauge(c, 0, 'G1').gauges[0]!.name).toBe('G1');
  });

  it('duplicating adds an independent copy right after, with a free name', () => {
    const c = duplicateGauge(duplicateGauge(collection(), 0), 0);
    expect(c.gauges.slice(0, 3).map((g) => g.name)).toEqual(['G1', 'G1 3', 'G1 2']);
    const edited = writeCoordinate(c, 1, 0, 'b', 2);
    expect(edited.gauges[0]!.points[0]!.b).toBe(1.62);
  });

  it('removing always leaves at least one gauge', () => {
    const c = removeGauge(collection(), 0);
    expect(c.gauges).toHaveLength(8);
    expect(codeOf(() => removeGauge({ ...c, gauges: [c.gauges[0]!] }, 0))).toBe('last_gauge');
  });

  it('a new gauge has two points at 0 and is flagged until they are written', () => {
    const c = addGauge({ ...collection(), gauges: [] }, 'Gauge 1', 'upper_parts');
    expect(c.gauges[0]).toEqual(makeGauge('Gauge 1', 'upper_parts'));
    expect(problems(c).map((p) => p.code)).toEqual(['out_of_range', 'out_of_range', 'point_repeated']);
    expect(freeName(c, 'Gauge 1', 'upper_parts')).toBe('Gauge 1 2');
    expect(freeName(c, 'Gauge 1', 'lower_parts')).toBe('Gauge 1');
  });
});

describe('problems of the gauges', () => {
  it('flags out-of-range or non-numeric values, and repeated points, at the corresponding point', () => {
    const c = collection();
    const g = c.gauges[0]!;
    const poor = { ...c, gauges: [{ ...g, points: g.points.map((p, k) => (k === 1 ? { ...p, b: -1, h: Number.NaN } : p)) }, ...c.gauges.slice(1)] };
    expect(problems(poor)).toEqual([
      { code: 'out_of_range', where: { gauge: 0, point: 1, coordinate: 'b' } },
      { code: 'invalid_value', where: { gauge: 0, point: 1, coordinate: 'h' } },
    ]);
  });

  it('the collection needs named gauges, different in each one, and with at least two points', () => {
    const c = collection();
    expect(problems({ ...c, gauges: [] }).map((p) => p.code)).toEqual(['no_gauges']);
    const g = c.gauges[0]!;
    const poor = { ...c, gauges: [g, { ...g, name: ' ' }, { ...g, name: 'G1 ' }, { ...g, name: 'other', points: g.points.slice(0, 1) }] };
    expect(problems(poor).map((p) => [p.code, p.detail])).toEqual([
      ['gauge_without_name', '2'],
      ['gauge_repeated', 'G1'],
      ['few_points', 'other'],
    ]);
  });

  it('the problems of a point are flagged on its cell and the others go in the list', () => {
    expect(POINT_PROBLEMS.has('point_repeated')).toBe(true);
    expect(POINT_PROBLEMS.has('out_of_range')).toBe(true);
    expect(POINT_PROBLEMS.has('few_points')).toBe(false);
  });
});

describe('drawing geometry', () => {
  it('the drawing range is 2 m on each side and from 0 to 5 m, except the pantograph, which reaches 6,5 m, and it covers the gauges', () => {
    expect(drawingRange('upper_parts')).toEqual({ halfWidth: 2, totalHeight: 5 });
    expect(drawingRange('lower_parts')).toEqual({ halfWidth: 2, totalHeight: 5 });
    expect(drawingRange('pantograph')).toEqual({ halfWidth: 2, totalHeight: 6.5 });
    for (const g of collection().gauges) {
      const r = drawingRange(g.type);
      expect(Math.max(...g.points.map((p) => p.b))).toBeLessThanOrEqual(r.halfWidth);
      expect(Math.max(...g.points.map((p) => p.h))).toBeLessThanOrEqual(r.totalHeight);
    }
  });

  it('the complete contour goes up the left and comes down the right, passing through the axis point, which is not repeated', () => {
    const points = collection().gauges[4]!.points; // GC
    const c = fullContour(points, 'upper_parts');
    expect(points).toHaveLength(5);
    expect(c).toHaveLength(2 * points.length + 1);
    expect(c[0]).toEqual({ x: -1.62, h: 0.4 });
    expect(c.at(-1)).toEqual({ x: 1.62, h: 0.4 });
    expect(c[points.length]).toEqual({ x: 0, h: 4.7 });
  });

  it('it follows the points in list order and closes on the axis, at the PT height', () => {
    const c = fullContour([{ b: 1, h: 1 }, { b: 0.5, h: 2 }], 'upper_parts');
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0, 2], [0.5, 2], [1, 1]]);
    const changed = fullContour([{ b: 0.5, h: 2 }, { b: 1, h: 1 }], 'upper_parts');
    expect(changed.map((p) => [p.x, p.h])).toEqual([[-0.5, 2], [-1, 1], [0, 2], [1, 1], [0.5, 2]]);
  });

  it('the marked height is the one that separates the lower parts from the upper ones, h = 0,4, and the pantograph does not have it', () => {
    expect(PARTS_SEPARATION_HEIGHT).toBe(0.4);
    expect(H_RANGES.lower_parts.max).toBe(PARTS_SEPARATION_HEIGHT);
    expect(H_RANGES.lower_parts.max).toBe(PARTS_SEPARATION_HEIGHT);
    expect(markedHeight('upper_parts')).toBe(0.4);
    expect(markedHeight('lower_parts')).toBe(0.4);
    expect(markedHeight('pantograph')).toBeNull();
  });

  it('the grid marks go from 0 to where it reaches, every step', () => {
    expect(marks(2, 0.5)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(marks(1.9, 0.5)).toEqual([0, 0.5, 1, 1.5]);
  });
});

describe('drawing zoom', () => {
  const range = drawingRange('upper_parts');
  const integer = fullView(range);

  it('the full view covers the range with a margin and its magnification is 1', () => {
    expect(integer).toEqual({ x: -2.4, y: -5.25, width: 4.8, totalHeight: 5.65 });
    expect(zoomOf(integer, integer)).toBe(1);
    expect(viewBoxOf(integer)).toBe('-2.4 -5.25 4.8 5.65');
  });

  it('the full view of the pantograph is taller, because its range reaches 6,5 m', () => {
    expect(fullView(drawingRange('pantograph'))).toEqual({ x: -2.4, y: -6.75, width: 4.8, totalHeight: 7.15 });
  });

  it('zooming in keeps fixed the point of the drawing under the mouse and keeps the proportions', () => {
    const v = zoomIn(integer, 2, 1, -3, integer);
    expect(zoomOf(v, integer)).toBeCloseTo(2);
    expect(v.totalHeight / v.width).toBeCloseTo(integer.totalHeight / integer.width);
    // The point (1, -3) occupies the same fraction of the view before and after.
    expect((1 - v.x) / v.width).toBeCloseTo((1 - integer.x) / integer.width);
    expect((-3 - v.y) / v.totalHeight).toBeCloseTo((-3 - integer.y) / integer.totalHeight);
  });

  it('it does not zoom out beyond the full view nor in beyond the maximum magnification', () => {
    expect(zoomIn(integer, 0.5, 0, 0, integer)).toEqual(integer);
    const much = zoomIn(integer, 1000, 0, -2, integer);
    expect(zoomOf(much, integer)).toBeCloseTo(MAX_ZOOM);
    expect(zoomIn(much, 2, 0, -2, integer)).toEqual(much);
  });

  it('with zoom the view does not leave the drawing, neither when zooming in near the edge nor when panning', () => {
    const border = zoomIn(integer, 4, 2.4, -5.25, integer);
    expect(border.x + border.width).toBeLessThanOrEqual(integer.x + integer.width + 1e-9);
    expect(border.y).toBeGreaterThanOrEqual(integer.y - 1e-9);
    const far = pan(border, 100, 100, integer);
    expect(far.x + far.width).toBeCloseTo(integer.x + integer.width);
    expect(far.y + far.totalHeight).toBeCloseTo(integer.y + integer.totalHeight);
    expect(pan(border, -100, -100, integer)).toMatchObject({ x: integer.x, y: integer.y });
  });

  it('without zoom there is nowhere to pan; with zoom it pans as much as asked', () => {
    expect(pan(integer, 1, 1, integer)).toEqual(integer);
    const v = zoomIn(integer, 2, 0, -2.5, integer);
    const moved = pan(v, 0.1, 0, integer);
    expect(moved.x).toBeCloseTo(v.x + 0.1);
    expect(moved.width).toBe(v.width);
  });

  it('the buttons zoom around the centre: zooming in and out returns the starting view', () => {
    const c = centerOf(integer);
    const within = zoomIn(integer, ZOOM_STEP, c.x, c.y, integer);
    expect(centerOf(within).x).toBeCloseTo(c.x);
    expect(centerOf(within).y).toBeCloseTo(c.y);
    const turn = zoomIn(within, 1 / ZOOM_STEP, centerOf(within).x, centerOf(within).y, integer);
    expect(turn.width).toBeCloseTo(integer.width);
    expect(turn.x).toBeCloseTo(integer.x);
  });

  it('metres per pixel decrease when zooming in, so that a size in pixels does not grow with the zoom', () => {
    const onScreen = 520;
    const complete = metresPerPixel(integer, onScreen);
    expect(complete).toBeCloseTo(4.8 / 520);
    const zoomedIn = metresPerPixel(zoomIn(integer, 4, 0, -2.5, integer), onScreen);
    expect(zoomedIn).toBeCloseTo(complete / 4);
    // A 3 px point measures the same on screen: metres = pixels × metres per pixel, and pixels = metres / metres per pixel.
    expect((3 * zoomedIn) / zoomedIn).toBeCloseTo(3);
    expect(metresPerPixel(integer, 0)).toBe(0);
  });
});
