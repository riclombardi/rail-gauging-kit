// Lateral projections with height brackets (h_CR): first the height bracket and, inside it, the radius one (SPEC.md, section 6). The solved case is
// BE1 (table 51 of EN 15273-3), which is in the default collection.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { projectionHeightDomain, resolveProjections, projectionValue } from '../src/core/gauges/kinematics';
import { GaugeEditError } from '../src/core/gauges/edit';
import { writeDatum } from '../src/core/gauges/rulesEdit';
import {
  activateHeightBrackets,
  addProjectionRow,
  addHeightBracket,
  deactivateHeightBrackets,
  writeHeightLimit,
  writeProjectionLimit,
  writeProjection,
  removeProjectionRow,
  removeHeightBracket,
  useProjectionsOf,
} from '../src/core/gauges/projectionsEdit';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import type { GaugeCollection, ProjectionTableByHeight } from '../src/core/gauges/model';
import { pointNames } from '../src/core/gauges/rules';
import { rulesAtElevation } from '../src/core/gauges/rulesAtElevation';
import { resolveGauge } from '../src/core/gauges/resolved';
import { heightBracketOf, initialProjections, radiusTableAt, hasHeightBrackets } from '../src/core/gauges/projections';
import { collectionProblems } from '../src/core/gauges/validation';

function read(filePath: string): GaugeCollection {
  const l = readGaugeCollection(readFileSync(new URL(filePath, import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}
const byDefault = () => read('../defaultdata/default.gauge.json');
const test = () => read('./data/test-gauges.gauge.json');
const indexOf = (c: GaugeCollection, name: string, type = 'upper_parts') => c.gauges.findIndex((g) => g.name === name && g.type === type);
const own = (c: GaugeCollection, name: string) => {
  const s = c.gauges[indexOf(c, name)]!.rules.projections;
  if (!hasHeightBrackets(s as never)) throw new Error('sin heights');
  return s as ProjectionTableByHeight;
};
const codeOf = (f: () => unknown) => {
  try {
    f();
    return 'no_error';
  } catch (e) {
    return e instanceof GaugeEditError ? e.code : 'other_error';
  }
};

describe('BE1 (table 51)', () => {
  const c = byDefault();
  const i = indexOf(c, 'BE1');
  const be1 = resolveGauge(c, i)!;
  const lateral = (curve: 'inside' | 'outside', R: number, h: number) => projectionValue(be1.projections, be1.kh, curve, R, h);

  it('it is in the collection without problems, with P and PT where the standard says', () => {
    expect(i).toBeGreaterThan(-1);
    expect(collectionProblems(c).filter((p) => p.where.gauge === i)).toEqual([]);
    const names = pointNames(be1.points, be1.type);
    expect(names.findIndex((n) => n.includes('P'))).toBe(5);
    expect(names.findIndex((n) => n.includes('PT'))).toBe(10);
    expect(be1.points).toHaveLength(11);
    expect(be1.points.slice(0, 3).map((p) => [p.b, p.h])).toEqual([[1.185, 0.1], [1.4, 0.315], [1.62, 0.315]]);
    expect(c.gauges[i]!.rules.data).toEqual({ same_data_as: 'G1' });
    expect(c.gauges[i]!.rules.vertical_projections).toEqual({ same_vertical_projections_as: 'G1' });
  });

  it('above 1,17 m: the four radius brackets', () => {
    expect(lateral('inside', 500, 2)).toBeCloseTo(6 / 500, 12);
    expect(lateral('outside', 500, 2)).toBeCloseTo(6 / 500, 12);
    expect(lateral('inside', 400, 2)).toBeCloseTo(28 / 400 - 0.055, 12);
    expect(lateral('outside', 300, 4)).toBeCloseTo(28 / 300 - 0.055, 12);
    expect(lateral('inside', 200, 2)).toBeCloseTo(40.5 / 200 - 0.105, 12);
    expect(lateral('outside', 250, 2)).toBeCloseTo(40.5 / 250 - 0.105, 12);
    expect(lateral('inside', 155, 3)).toBeCloseTo(40.5 / 155 - 0.105, 12);
    expect(lateral('outside', 155, 3)).toBeCloseTo(60 / 155 - 0.225, 12);
  });

  it('up to 1,17 m: the three radius brackets', () => {
    expect(lateral('inside', 2000, 0.5)).toBeCloseTo(5 / 2000, 12);
    expect(lateral('inside', 1000, 0.5)).toBeCloseTo(5 / 1000, 12);
    expect(lateral('outside', 500, 0.5)).toBeCloseTo(26.47 / 500 - 0.0215, 12);
    expect(lateral('inside', 165, 1)).toBeCloseTo(26.47 / 165 - 0.0215, 12);
    expect(lateral('inside', 160, 1)).toBeCloseTo(26.47 / 160 - 0.0215, 12);
    expect(lateral('outside', 160, 1)).toBeCloseTo(60 / 160 - 0.225, 12);
  });

  it('the height limit belongs to the lower bracket: at 1,17 m the one from 0,4 to 1,17 applies', () => {
    expect(heightBracketOf([1.17], 1.17)).toBe(0);
    expect(heightBracketOf([1.17], 1.1700001)).toBe(1);
    expect(lateral('inside', 500, 1.17)).toBeCloseTo(26.47 / 500 - 0.0215, 12);
    expect(lateral('inside', 300, 1.1700001)).toBeCloseTo(28 / 300 - 0.055, 6);
  });

  it('the rules at a height choose the radius table of their height', () => {
    const lower = rulesAtElevation(be1, 1.17);
    const upper = rulesAtElevation(be1, 3.35);
    expect(lower.projections.limits).toEqual([165, 1000]);
    expect(upper.projections.limits).toEqual([162.5, 250, 400]);
    expect(lower.lateral('inside', 300)).toBeCloseTo(26.47 / 300 - 0.0215, 12);
    expect(upper.lateral('inside', 300)).toBeCloseTo(28 / 300 - 0.055, 12);
  });

  it('a gauge that refers to the projections of BE1 inherits them with their height brackets', () => {
    const g1 = indexOf(c, 'G2');
    const ref = useProjectionsOf(c, g1, 'BE1');
    const r = resolveProjections(ref, g1);
    expect(r.ok && hasHeightBrackets(r.table)).toBe(true);
  });
});

describe('domain of the height brackets', () => {
  it('in the upper parts it goes down to the lowest point if it passes 0,4 m (BE1 reaches 0,1 m); otherwise, it starts at 0,4 m', () => {
    const c = byDefault();
    expect(projectionHeightDomain(c.gauges[indexOf(c, 'BE1')]!)).toEqual({ min: 0.1, max: 4.63 });
    expect(projectionHeightDomain(c.gauges[indexOf(c, 'G1')]!)?.min).toBe(0.4);
  });
});

describe('editing of the height brackets', () => {
  it('turning on converts the table into two equal brackets with the limit at the bottom end, which is flagged', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const before = c.gauges[i]!.rules.projections;
    const having = activateHeightBrackets(c, i);
    const s = own(having, 'G1');
    expect(s.hcr_limits).toEqual([0.4]);
    expect(s.tables).toEqual([before, before]);
    expect(activateHeightBrackets(having, i)).toEqual(having);
    const problems = collectionProblems(having).filter((p) => p.where.gauge === i);
    expect(problems.map((p) => p.code)).toEqual(['projections_height_limit_out_of_range']);
    expect(problems[0]!.where).toEqual({ gauge: i, heightLimit: 0 });
  });

  it('turning off keeps the table of the top bracket', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const having = writeProjection(writeHeightLimit(activateHeightBrackets(c, i), i, 0, 1.17), i, 0, 'inside', '1/R', 1);
    const sin = deactivateHeightBrackets(having, i);
    expect(sin.gauges[i]!.rules.projections).toEqual({ limits: [250], rows: [{ inside: '1/R', outside: '60/R-0.225' }, { inside: '3.75/R', outside: '3.75/R' }] });
    expect(deactivateHeightBrackets(sin, i)).toEqual(sin);
  });

  it('radius edits carry the height bracket, which is mandatory if there are any and not valid if not', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const having = writeHeightLimit(activateHeightBrackets(c, i), i, 0, 1.17);
    const edited = writeProjectionLimit(writeProjection(having, i, 1, 'outside', 0.01, 0), i, 0, 300, 1);
    const s = own(edited, 'G1');
    expect(s.tables[0]!.rows[1]!.outside).toBe(0.01);
    expect(s.tables[1]!.rows[1]!.outside).toBe('3.75/R');
    expect(s.tables[0]!.limits).toEqual([250]);
    expect(s.tables[1]!.limits).toEqual([300]);
    expect(codeOf(() => writeProjection(having, i, 0, 'inside', 1))).toBe('projections_bracket_invalid');
    expect(codeOf(() => writeProjection(c, i, 0, 'inside', 1, 0))).toBe('projections_bracket_invalid');
    expect(codeOf(() => writeProjection(having, i, 0, 'inside', 1, 2))).toBe('bracket_missing');
    expect(codeOf(() => writeProjection(having, i, 0, 'inside', 1, 1))).toBe('no_error');
  });

  it('adding and removing radius brackets affects only the indicated height bracket', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const having = writeHeightLimit(activateHeightBrackets(c, i), i, 0, 1.17);
    const plus = addProjectionRow(having, i, 1);
    expect(own(plus, 'G1').tables[0]!.limits).toEqual([250]);
    expect(own(plus, 'G1').tables[1]!.limits).toEqual([250, 250]);
    expect(own(removeProjectionRow(plus, i, 1), 'G1')).toEqual(own(having, 'G1'));
    expect(codeOf(() => removeProjectionRow(having, i, 0))).toBe('projection_minimum_rows');
  });

  it('height limits follow the rules of the k_h table: inside the domain, increasing', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const having = activateHeightBrackets(c, i);
    expect(codeOf(() => writeHeightLimit(having, i, 0, Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeHeightLimit(having, i, 0, 0.4))).toBe('kh_limit_out_of_range');
    expect(codeOf(() => writeHeightLimit(having, i, 0, 9))).toBe('kh_limit_out_of_range');
    expect(codeOf(() => writeHeightLimit(having, i, 3, 1))).toBe('bracket_missing');
    expect(codeOf(() => writeHeightLimit(c, i, 0, 1))).toBe('projections_without_heights');
    const two = writeHeightLimit(addHeightBracket(writeHeightLimit(having, i, 0, 1.17), i), i, 1, 3);
    expect(own(two, 'G1').hcr_limits).toEqual([1.17, 3]);
    expect(own(two, 'G1').tables).toHaveLength(3);
    expect(codeOf(() => writeHeightLimit(two, i, 1, 1.17))).toBe('kh_limit_out_of_order');
    expect(codeOf(() => writeHeightLimit(two, i, 0, 3))).toBe('kh_limit_out_of_order');
    expect(own(removeHeightBracket(two, i), 'G1').tables).toHaveLength(2);
    expect(codeOf(() => removeHeightBracket(having, i))).toBe('kh_minimum_limits');
  });

  it('the validation flags the height limits that are not valid, like the k_h table', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const broken = structuredClone(activateHeightBrackets(c, i));
    const s = broken.gauges[i]!.rules.projections as ProjectionTableByHeight;
    s.hcr_limits = [1, 1];
    s.tables.push(structuredClone(s.tables[0]!));
    expect(collectionProblems(broken).filter((p) => p.where.gauge === i).map((p) => p.code)).toEqual(['projections_height_limit_not_increasing']);
    s.hcr_limits = [Number.NaN, 2];
    expect(collectionProblems(broken).filter((p) => p.where.gauge === i).map((p) => p.code)).toEqual(['projections_height_limit_invalid']);
    s.hcr_limits = [];
    expect(collectionProblems(broken).filter((p) => p.where.gauge === i).map((p) => p.code)).toEqual(['projections_heights_without_limits']);
    s.hcr_limits = [1];
    expect(collectionProblems(broken).filter((p) => p.where.gauge === i)).toMatchObject([{ code: 'projections_heights_number_of_tables', detail: '3/2' }]);
  });

  it('the problems of the radius tables say which height bracket they are in', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const broken = structuredClone(writeHeightLimit(activateHeightBrackets(c, i), i, 0, 1.17));
    const s = broken.gauges[i]!.rules.projections as ProjectionTableByHeight;
    s.tables[1]!.rows[0]!.inside = '50/V';
    s.tables[0]!.limits[0] = 100; // not greater than R_min = 150
    const problems = collectionProblems(broken).filter((p) => p.where.gauge === i);
    expect(problems).toContainEqual({ code: 'projection_invalid', where: { gauge: i, heightBracket: 1, projection: { row: 0, curve: 'inside' } } });
    expect(problems).toContainEqual({ code: 'projections_limit_out_of_range', where: { gauge: i, heightBracket: 0, radiusLimit: 0 } });
  });

  it('a formula with kh in a height bracket makes the k_h table appear, and removing it makes it disappear', () => {
    const c = test();
    const i = indexOf(c, 'G1');
    const having = writeProjection(writeHeightLimit(activateHeightBrackets(c, i), i, 0, 1.17), i, 1, 'inside', '3.75/R+kh', 1);
    expect(having.gauges[i]!.rules.kh).toBeDefined();
    const sin = writeProjection(having, i, 1, 'inside', '3.75/R', 1);
    expect(sin.gauges[i]!.rules.kh).toBeUndefined();
    // turning off the brackets, keeping the top one, which carries kh, does not remove the table; with the bottom one it would
    expect(deactivateHeightBrackets(having, i).gauges[i]!.rules.kh).toBeDefined();
  });

  it('the pantograph accepts height brackets within its range, without a k_h table', () => {
    const c = test();
    const i = c.gauges.findIndex((g) => g.type === 'pantograph');
    if (i < 0) return;
    const having = activateHeightBrackets(c, i);
    expect(own(having, c.gauges[i]!.name).hcr_limits).toEqual([4]);
    expect(codeOf(() => writeHeightLimit(having, i, 0, 5))).toBe('no_error');
    expect(codeOf(() => writeHeightLimit(having, i, 0, 4))).toBe('kh_limit_out_of_range');
  });
});

describe('file with height brackets', () => {
  it('it is saved and read again the same, and so is the default collection', () => {
    for (const c of [byDefault(), writeHeightLimit(activateHeightBrackets(test(), 0), 0, 0, 1.17)]) {
      expect(readGaugeCollection(serializeGaugeCollection(c))).toEqual({ ok: true, collection: c });
    }
  });

  it('rejects the keys it does not know and the shapes that are not valid', () => {
    const base = JSON.parse(readFileSync(new URL('../defaultdata/default.gauge.json', import.meta.url), 'utf8'));
    const i = base.gauges.findIndex((g: { name: string }) => g.name === 'BE1');
    const odd = structuredClone(base);
    odd.gauges[i].rules.projections.other = 1;
    expect(readGaugeCollection(JSON.stringify(odd)).ok).toBe(false);
    const withoutTables = structuredClone(base);
    delete withoutTables.gauges[i].rules.projections.tables;
    expect(readGaugeCollection(JSON.stringify(withoutTables)).ok).toBe(false);
    const poor = structuredClone(base);
    poor.gauges[i].rules.projections.tables[0].rows[0].center = 1;
    expect(readGaugeCollection(JSON.stringify(poor)).ok).toBe(false);
  });

  it('without height brackets, the radius table is the usual one', () => {
    expect(hasHeightBrackets(initialProjections())).toBe(false);
    expect(radiusTableAt(initialProjections(), 3)).toEqual(initialProjections());
  });
});

// `writeDatum` is imported so that a change of s0 with k_h keeps normalising the table with projections by height.
describe('s0 with kh and projections by height', () => {
  it('removing kh from s0 does not remove the table if some projection by height uses it', () => {
    const c = test();
    const i = indexOf(c, 'GA');
    const by = writeHeightLimit(activateHeightBrackets(c, i), i, 0, 1.17);
    const withoutS0 = writeDatum(by, i, 's0', 0.4);
    expect(withoutS0.gauges[i]!.rules.kh).toBeDefined(); // the projections of GA carry kh
  });
});
