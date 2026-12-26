import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveData, resolveProjections, khValue, projectionValue } from '../src/core/gauges/kinematics';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import { collectionProblems } from '../src/core/gauges/validation';

// The collection the application opens (`DefaultData/default.gauge.json`). The concrete values are edited by the person who maintains the library, so here
// we only check that it is a valid collection and that it resolves. The tests of the calculations and the edits use their own fixed copy, in
// `tests/data/`.
const TEXT = readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8');

function collection() {
  const reading = readGaugeCollection(TEXT);
  if (!reading.ok) throw new Error(JSON.stringify(reading.errors));
  return reading.collection;
}

describe('gauge collection the application opens', () => {
  it('it is read, and saving it again gives the same file', () => {
    expect(serializeGaugeCollection(collection())).toBe(TEXT);
  });

  it('all the upper-parts gauges have Ic, own or by reference, and none is optional there', () => {
    const c = collection();
    c.gauges.forEach((g, i) => {
      if (g.type !== 'upper_parts') return;
      const d = resolveData(c, i);
      expect(d.ok && typeof d.data.Ic === 'number' && d.data.Ic > 0, g.name).toBe(true);
    });
  });

  it('it has no problems: points, basic data, projections and k_h tables of all the gauges are valid', () => {
    expect(collectionProblems(collection())).toEqual([]);
  });

  it('GEE10 exists twice, one upper-parts and one lower-parts, and it is not counted as a repeated name', () => {
    const c = collection();
    expect(c.gauges.filter((g) => g.name === 'GEE10').map((g) => g.type)).toEqual(['upper_parts', 'lower_parts']);
    expect(collectionProblems(c).filter((p) => p.code === 'gauge_repeated')).toEqual([]);
  });

  it('data and projection references resolve in all the gauges', () => {
    const c = collection();
    c.gauges.forEach((g, i) => {
      expect(resolveData(c, i).ok, g.name).toBe(true);
      expect(resolveProjections(c, i).ok, g.name).toBe(true);
    });
  });

  it('GI1 (tables 25 and 26) and GI3 (tables 28 and 29) are lower-parts, without Ic; GI2 refers to GI1 and GI3 takes its data', () => {
    const c = collection();
    const i = (n: string) => c.gauges.findIndex((g) => g.type === 'lower_parts' && g.name === n);
    const gi1 = resolveData(c, i('GI1'));
    expect(gi1.ok && gi1.data).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.2, Imax: 0.2, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
    expect(c.gauges[i('GI2')]!.rules).toEqual({ data: { same_data_as: 'GI1' }, projections: { same_projections_as: 'GI1' }, vertical_projections: { same_vertical_projections_as: 'GI1' } });
    expect(c.gauges[i('GI3')]!.rules.data).toEqual({ same_data_as: 'GI1' });
    const t1 = resolveProjections(c, i('GI1'));
    const t2 = resolveProjections(c, i('GI2'));
    expect(t1.ok && t2.ok && t1.table === t2.table).toBe(true);
    if (!t1.ok) return;
    expect(projectionValue(t1.table, undefined, 'inside', 1000, 0.2)).toBeCloseTo(0.0025, 12);
    expect(projectionValue(t1.table, undefined, 'inside', 200, 0.2)).toBeCloseTo(0.06, 12);
    expect(projectionValue(t1.table, undefined, 'outside', 200, 0.2)).toBeCloseTo(0.07, 12);
  });

  it('GI3: k_h is 1 below 0,25 m, (0,4 − h_CR)/0,15 up to 0,4 m, where it is 0, and the projections carry it', () => {
    const c = collection();
    const i = c.gauges.findIndex((g) => g.type === 'lower_parts' && g.name === 'GI3');
    const { kh } = c.gauges[i]!.rules;
    const table = resolveProjections(c, i);
    expect(kh && table.ok).toBeTruthy();
    if (!kh || !table.ok) return;
    expect(khValue(kh, 0.1)).toBe(1);
    expect(khValue(kh, 0.25)).toBeCloseTo(1, 12);
    expect(khValue(kh, 0.325)).toBeCloseTo(0.5, 12);
    expect(khValue(kh, 0.4)).toBeCloseTo(0, 12);
    // with kh = 1 (h_CR ≤ 0,25): 2,5/R − 2,5/R = 0 on the outside, and 50/R − 0,19 + 0,05 − 12,5/R on the inside
    expect(projectionValue(table.table, kh, 'outside', 1000, 0.2)).toBeCloseTo(0, 12);
    expect(projectionValue(table.table, kh, 'inside', 200, 0.2)).toBeCloseTo(50 / 200 - 0.19 + 0.05 - 12.5 / 200, 12);
    expect(projectionValue(table.table, kh, 'outside', 200, 0.2)).toBeCloseTo(60 / 200 - 0.23 + 0.07 - 20 / 200, 12);
    // with kh = 0 (h_CR = 0,4): the formulas of GI1
    expect(projectionValue(table.table, kh, 'outside', 1000, 0.4)).toBeCloseTo(0.0025, 12);
  });

  it('GEI1 (table 30) has Ic and the projections of GI1; GEI2 takes its data and GEI3, its data and the projections of GI3', () => {
    const c = collection();
    const i = (n: string) => c.gauges.findIndex((g) => g.type === 'lower_parts' && g.name === n);
    const gei1 = resolveData(c, i('GEI1'));
    expect(gei1.ok && gei1.data).toEqual({ L: 1.733, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.16, Imax: 0.16, Ic: 0.175, lnom: 1.668, lmax: 1.698, Rmin: 150, Rvmin: 500 });
    expect(c.gauges[i('GEI1')]!.rules.projections).toEqual({ same_projections_as: 'GI1' });
    expect(c.gauges[i('GEI2')]!.rules).toEqual({ data: { same_data_as: 'GEI1' }, projections: { same_projections_as: 'GI1' }, vertical_projections: { same_vertical_projections_as: 'GI1' } });
    expect(c.gauges[i('GEI3')]!.rules.data).toEqual({ same_data_as: 'GEI1' });
    expect(c.gauges[i('GEI3')]!.rules.projections).toEqual({ same_projections_as: 'GI3' });
    expect(c.gauges[i('GEI3')]!.rules.kh).toEqual(c.gauges[i('GI3')]!.rules.kh); // the k_h table is not shared by reference: GEI3 has its own copy
  });

  it('lower-parts GEE10 (tables 32 and 33, without Ic) and upper-parts GEE10 (tables 56 and 57, with Ic of 0,108) have the same other data and different projections; GED10 refers to the upper-parts GEE10', () => {
    const c = collection();
    const i = (type: string, n: string) => c.gauges.findIndex((g) => g.type === type && g.name === n);
    const data = { L: 1.055, D0: 0.07, I0: 0.07, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.12, Imax: 0.12, lnom: 1, lmax: 1.03, Rmin: 80, Rvmin: 500 };
    const lows = resolveData(c, i('lower_parts', 'GEE10'));
    const highs = resolveData(c, i('upper_parts', 'GEE10'));
    expect(lows.ok && lows.data).toEqual(data);
    expect(highs.ok && highs.data).toEqual({ ...data, Ic: 0.108 });
    const ged10 = resolveData(c, i('upper_parts', 'GED10'));
    expect(ged10.ok && ged10.data.Ic).toBe(0.108);
    const lower = resolveProjections(c, i('lower_parts', 'GEE10'));
    const upper = resolveProjections(c, i('upper_parts', 'GEE10'));
    if (!lower.ok || !upper.ok) throw new Error('they do not resolve');
    expect(projectionValue(lower.table, undefined, 'inside', 90, 0.2)).toBeCloseTo(20 / 90 - 0.19, 12);
    expect(projectionValue(lower.table, undefined, 'outside', 90, 0.2)).toBeCloseTo(24 / 90 - 0.23, 12);
    expect(projectionValue(lower.table, undefined, 'inside', 200, 0.2)).toBeCloseTo(1 / 200, 12);
    expect(projectionValue(upper.table, undefined, 'inside', 90, 4)).toBeCloseTo(20 / 90 - 0.185, 12);
    expect(projectionValue(upper.table, undefined, 'outside', 90, 4)).toBeCloseTo(24 / 90 - 0.225, 12);
    expect(projectionValue(upper.table, undefined, 'outside', 200, 4)).toBeCloseTo(1.5 / 200, 12);
    expect(c.gauges[i('upper_parts', 'GED10')]!.rules).toMatchObject({ data: { same_data_as: 'GEE10' }, projections: { same_projections_as: 'GEE10' } });
    expect(resolveProjections(c, i('upper_parts', 'GED10'))).toEqual(upper);
  });
});
