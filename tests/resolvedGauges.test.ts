import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveData, resolveProjections, resolveVerticals, khValue, projectionValue, verticalProjectionValue } from '../src/core/gauges/kinematics';
import { readGaugeCollection } from '../src/core/gauges/file';
import type { GaugeCollection } from '../src/core/gauges/model';
import { resolveGauge } from '../src/core/gauges/resolved';

const TEXT = readFileSync(new URL('../defaultdata/default.gauge.json', import.meta.url), 'utf8');
function collection(): GaugeCollection {
  const l = readGaugeCollection(TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}
const index = (c: GaugeCollection, type: string, name: string) => c.gauges.findIndex((g) => g.type === type && g.name === name);
const resolved = (c: GaugeCollection, type: string, name: string) => resolveGauge(c, index(c, type, name))!;
/** All the gauges of the collection that resolve, in their order. */
const all = (c: GaugeCollection) => c.gauges.flatMap((_, i) => resolveGauge(c, i) ?? []);

describe('resolved gauge', () => {
  it('a gauge with everything own resolves to its own data, and carries its points and its type', () => {
    const c = collection();
    const g1 = resolved(c, 'upper_parts', 'G1');
    expect(g1).toMatchObject({ name: 'G1', type: 'upper_parts' });
    expect(g1.data.lnom).toBe(1.435);
    expect(g1.points).toBe(c.gauges[index(c, 'upper_parts', 'G1')]!.points);
    expect(g1.kh).toBeUndefined();
  });

  it('the data, projection and vertical projection references are followed: the result has none', () => {
    const c = collection();
    const g2 = resolved(c, 'upper_parts', 'G2'); // all by reference to G1
    const g1 = resolved(c, 'upper_parts', 'G1');
    expect(g2.data).toBe(g1.data);
    expect(g2.projections).toBe(g1.projections);
    expect(g2.vertical_projections).toBe(g1.vertical_projections);
    for (const g of all(c)) {
      expect('same_data_as' in g.data, g.name).toBe(false);
      expect('same_projections_as' in g.projections, g.name).toBe(false);
      if (g.vertical_projections) expect('same_vertical_projections_as' in g.vertical_projections, g.name).toBe(false);
    }
  });

  it('each reference is independent of the others: GEI3 takes data from GEI1, projections from GI3 and its own k_h', () => {
    const c = collection();
    const gei3 = resolved(c, 'lower_parts', 'GEI3');
    expect(gei3.data.lnom).toBe(1.668);
    expect(gei3.projections).toBe(resolved(c, 'lower_parts', 'GI3').projections);
    expect(gei3.vertical_projections).toBe(resolved(c, 'lower_parts', 'GI1').vertical_projections);
    expect(gei3.kh).toBe(c.gauges[index(c, 'lower_parts', 'GEI3')]!.rules.kh); // the k_h table is always that of the gauge itself
  });

  it('the pantograph has no vertical projections, and the lower parts only the lower one', () => {
    const base = { ...collection() };
    const withPantograph: GaugeCollection = { ...base, gauges: [...base.gauges, { ...base.gauges[0]!, name: 'P', type: 'pantograph', rules: { data: base.gauges[0]!.rules.data, projections: base.gauges[0]!.rules.projections } }] };
    expect(resolveGauge(withPantograph, withPantograph.gauges.length - 1)!.vertical_projections).toBeUndefined();
    expect(Object.keys(resolved(collection(), 'lower_parts', 'GI1').vertical_projections!)).toEqual(['lower']);
  });

  it('a gauge that does not exist, or with a reference that does not resolve, gives null and is left out of the list', () => {
    const c = collection();
    expect(resolveGauge(c, 99)).toBeNull();
    const withoutG1: GaugeCollection = { ...c, gauges: c.gauges.filter((g) => !(g.type === 'upper_parts' && g.name === 'G1')) };
    expect(resolveGauge(withoutG1, index(withoutG1, 'upper_parts', 'G2'))).toBeNull(); // its G1 no longer exists
    // all the upper-parts ones take their vertical projections from G1, so none can be resolved without it; the lower-parts ones can
    expect(all(withoutG1).filter((g) => g.type === 'upper_parts')).toEqual([]);
    expect(all(withoutG1).filter((g) => g.type === 'lower_parts')).toHaveLength(7);
    expect(all(c)).toHaveLength(c.gauges.length);
  });

  it('with a reference to another reference (a chain only a file can bring), it does not resolve either', () => {
    const c = collection();
    const chain: GaugeCollection = { ...c, gauges: c.gauges.map((g) => (g.type === 'upper_parts' && g.name === 'G1' ? { ...g, rules: { ...g.rules, data: { same_data_as: 'GA' } } } : g)) };
    expect(resolveGauge(chain, index(chain, 'upper_parts', 'G1'))!.data.lnom).toBe(1.435); // G1 points to GA, which has own data
    expect(resolveGauge(chain, index(chain, 'upper_parts', 'G2'))).toBeNull(); // G2 points to G1, which is now a reference
  });

  it('it gives the same results as resolving each part separately: k_h, lateral and vertical projections of GA and of a gauge that refers to it', () => {
    const c = collection();
    for (const name of ['GA', 'GB', 'GEB16']) {
      const i = index(c, 'upper_parts', name);
      const g = resolveGauge(c, i)!;
      const data = resolveData(c, i);
      const laterals = resolveProjections(c, i);
      const verticals = resolveVerticals(c, i);
      if (!data.ok || !laterals.ok || !verticals.ok) throw new Error('it does not resolve');
      expect(g.data).toEqual(data.data);
      for (const h of [0.4, 1.17, 3.25, 3.6, 3.88, 4.2]) {
        for (const R of [150, 249, 250, 1000]) {
          for (const curve of ['inside', 'outside'] as const) expect(projectionValue(g.projections, g.kh, curve, R, h)).toBe(projectionValue(laterals.table, c.gauges[i]!.rules.kh, curve, R, h));
        }
        expect(verticalProjectionValue(g.vertical_projections!, 'lower', 800, h)).toBe(verticalProjectionValue(verticals.table, 'lower', 800, h));
        if (g.kh) expect(khValue(g.kh, h)).toBe(khValue(c.gauges[i]!.rules.kh!, h));
      }
    }
  });

  it('it does not modify the collection: resolving does not copy or change any object', () => {
    const c = collection();
    const before = JSON.stringify(c);
    all(c);
    expect(JSON.stringify(c)).toBe(before);
  });
});
