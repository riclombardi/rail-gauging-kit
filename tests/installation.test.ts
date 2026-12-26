import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_PROJECT_OPTIONS, STANDARD } from './defaultFiles';
import { fullContour } from '../src/core/gauges/geometry';
import { readGaugeCollection } from '../src/core/gauges/file';
import { resolveGauge, type ResolvedGauge } from '../src/core/gauges/resolved';
import { changeTrackGaugeWidening, chooseUpperPartsGauge, InfrastructureEditError, newProject } from '../src/core/infrastructure/edit';
import { sectionInput } from '../src/core/infrastructure/input';
import type { DirectionTerms, RandomCalculation } from '../src/core/infrastructure/randomPhenomena';
import { installationContour, maxTrackGaugeWidening } from '../src/core/infrastructure/installation';
import { projectProblems } from '../src/core/infrastructure/validation';
import type { InfrastructureSection } from '../src/core/infrastructure/model';

const l = readGaugeCollection(readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errors));
const collection = l.collection;
const gauge = (type: 'upper_parts' | 'lower_parts', name: string): ResolvedGauge => resolveGauge(collection, collection.gauges.findIndex((g) => g.type === type && g.name === name))!;
const all = collection.gauges.flatMap((_, i) => resolveGauge(collection, i) ?? []);
const G1 = gauge('upper_parts', 'G1');
const GA = gauge('upper_parts', 'GA');

const section = (radius: number | null, verticalRadius: number | null = null): InfrastructureSection => ({ name: 's', track_type: 'x', speed: 100, horizontal_radius: radius, cant: 0, cant_deficiency: 0, vertical_radius: verticalRadius });
const displacements = (g: ResolvedGauge, radius: number | null, trackGaugeWidening = 0, verticalRadius: number | null = null) =>
  installationContour(g, sectionInput(section(radius, verticalRadius)), trackGaugeWidening).map((v) => ({ x: v.reference.x, h: v.reference.h, dx: Math.sign(v.reference.x) * (Math.abs(v.installation.x) - Math.abs(v.reference.x)), dh: v.installation.h - v.reference.h }));

describe('installation contour: horizontal projection', () => {
  it('in G1, curve to the right of R = 200 m: the right side (inside) widens by 50/R − 0,185 and the left (outside) by 60/R − 0,225', () => {
    const d = displacements(G1, 200);
    for (const p of d.filter((q) => q.x > 0)) expect(p.dx).toBeCloseTo(50 / 200 - 0.185, 12);
    for (const p of d.filter((q) => q.x < 0)) expect(p.dx).toBeCloseTo(-(60 / 200 - 0.225), 12);
  });

  it('with a curve to the left, the sides swap', () => {
    const d = displacements(G1, -200);
    for (const p of d.filter((q) => q.x > 0)) expect(p.dx).toBeCloseTo(60 / 200 - 0.225, 12);
    for (const p of d.filter((q) => q.x < 0)) expect(p.dx).toBeCloseTo(-(50 / 200 - 0.185), 12);
  });

  it('the radius is taken in absolute value: R and −R give the same widening on the inside', () => {
    const insideRight = displacements(G1, 300).find((p) => p.x > 0)!.dx;
    const insideLeft = displacements(G1, -300).find((p) => p.x < 0)!.dx;
    expect(insideRight).toBe(-insideLeft);
  });

  it('the heights do not change and the contour has the same vertices as the reference one', () => {
    const v = installationContour(G1, sectionInput(section(200)), 0);
    const reference = fullContour(G1.points, 'upper_parts');
    expect(v.map((q) => q.reference)).toEqual(reference);
    for (const q of v) expect(q.installation.h).toBe(q.reference.h);
  });

  it('the axis vertices (b = 0) do not move', () => {
    const v = installationContour(G1, sectionInput(section(200)), 0.01).filter((q) => q.reference.x === 0);
    expect(v.length).toBeGreaterThan(0);
    for (const q of v) expect(q.installation).toEqual(q.reference);
  });

  it('on a straight (infinite radius) the projection by the radius is 0 with the G1 formulas', () => {
    for (const p of displacements(G1, null)) expect(p.dx).toBeCloseTo(0, 12);
  });

  it('in GA the projection depends on k_h, which changes with the height of each point', () => {
    const d = displacements(GA, 200).filter((q) => q.x > 0);
    const low = d.find((q) => q.h === 1.17)!; // k_h = 0
    const totalHeight = d.find((q) => q.h === 4.08)!; // k_h = 1
    expect(low.dx).toBeCloseTo(50 / 200 - 0.185, 12);
    expect(totalHeight.dx).toBeCloseTo(50 / 200 - 0.185 + 0.065, 12);
    const middle = d.find((q) => q.h === 3.88)!; // k_h = 1
    expect(middle.dx).toBeCloseTo(0.065 + 0.065, 12);
  });
});

describe('track gauge widening (l − l_nom) and its projection ((l − l_nom) / 2)', () => {
  // GA with l_max = 1,455 m: its maximum track gauge widening is 20 mm, and that of G1, 30 mm
  const withNarrowerGa = all.map((g) => (g.type === 'upper_parts' && g.name === 'GA' ? { ...g, data: { ...g.data, lmax: 1.455 } } : g));

  it('a new project starts with the maximum track gauge widening, l_max − l_nom of the upper-parts gauge', () => {
    expect(newProject(all, STANDARD, 'S', NEW_PROJECT_OPTIONS).track_gauge_widening).toBe(30);
    expect(maxTrackGaugeWidening(withNarrowerGa.find((g) => g.name === 'GA')!)).toBeCloseTo(20, 9);
  });

  it('when choosing another upper-parts gauge, the widening stays at what it was, unless it exceeds the maximum of the new one', () => {
    const p = { ...newProject(all, STANDARD, 'S', NEW_PROJECT_OPTIONS), track_gauge_widening: 12 };
    expect(chooseUpperPartsGauge(p, withNarrowerGa, 'GA').track_gauge_widening).toBe(12);
    const atMaximum = newProject(all, STANDARD, 'S', NEW_PROJECT_OPTIONS); // 30 mm
    expect(chooseUpperPartsGauge(atMaximum, withNarrowerGa, 'GA').track_gauge_widening).toBeCloseTo(20, 9);
  });

  it('the projection due to the widening is half the widening: with 30 mm of widening, 15 mm on each side', () => {
    for (const p of displacements(G1, null, 0.03).filter((q) => q.x !== 0)) expect(Math.abs(p.dx)).toBeCloseTo(0.015, 12);
  });

  it('adds half the widening on each side: S_l = (l − l_nom) / 2', () => {
    const sin = displacements(G1, 200, 0);
    const having = displacements(G1, 200, 0.02);
    having.forEach((p, k) => {
      if (p.x === 0) expect(p.dx).toBe(0);
      else expect(Math.abs(p.dx - sin[k]!.dx)).toBeCloseTo(0.01, 12);
    });
  });

  it('on a straight, the track gauge widening is the only thing that widens the contour', () => {
    for (const p of displacements(G1, null, 0.03).filter((q) => q.x !== 0)) expect(Math.abs(p.dx)).toBeCloseTo(0.015, 12);
  });

  it('the maximum is l_max − l_nom of the gauge, in millimetres: 30 mm in G1', () => {
    expect(maxTrackGaugeWidening(G1)).toBe(30);
  });

  it('it is written from 0 to the maximum; outside that range or without being a number, it fails', () => {
    const p = newProject(all, STANDARD, 'S', NEW_PROJECT_OPTIONS);
    expect(changeTrackGaugeWidening(p, all, 12.5).track_gauge_widening).toBe(12.5);
    expect(changeTrackGaugeWidening(p, all, 30).track_gauge_widening).toBe(30);
    for (const value of [-1, 30.001, Number.NaN]) expect(() => changeTrackGaugeWidening(p, all, value)).toThrow(InfrastructureEditError);
  });

  it('a project with a track gauge widening out of range (for example, when changing gauge) has a problem', () => {
    const p = newProject(all, STANDARD, 'S', NEW_PROJECT_OPTIONS);
    expect(projectProblems({ ...p, track_gauge_widening: 31 }, all).map((q) => [q.code, q.detail])).toEqual([['track_gauge_widening_out_of_range', '30']]);
    expect(projectProblems({ ...p, track_gauge_widening: 30 }, all)).toEqual([]);
  });
});

describe('installation contour: vertical projection and diagonal displacement', () => {
  const verticals = (g: ResolvedGauge, radius: number | null, verticalRadius: number | null) => displacements(g, radius, 0, verticalRadius);

  it('with infinite vertical radius there is no vertical displacement', () => {
    for (const p of verticals(G1, 200, null)) expect(p.dh).toBeCloseTo(0, 12);
  });

  it('in G1 with Rv = 500 m: the points exposed downwards go down min(h; 50/Rv) = 0,1 m, and those exposed upwards go up 50/Rv = 0,1 m', () => {
    const d = verticals(G1, null, 500).filter((p) => p.x > 0); // right side, from bottom to top; the axis one separately
    // points 1, 2 and 3 downwards; 4, 5, 6 and 7 upwards the contour comes down the right side: first points 7, 6, 5 and 4, and then 3, 2 and 1
    [0.1, 0.1, 0.1, 0.1, -0.1, -0.1, -0.1].forEach((expected, k) => expect(d[k]!.dh).toBeCloseTo(expected, 12));
    const axis = verticals(G1, null, 500).find((p) => p.x === 0)!;
    expect(axis.dh).toBeCloseTo(0.1, 12);
  });

  it('the vertical displacement is the same on both sides of the axis, and does not depend on the horizontal radius', () => {
    const right = verticals(G1, 200, 500).filter((p) => p.x > 0).map((p) => p.dh);
    const left = verticals(G1, 200, 500).filter((p) => p.x < 0).map((p) => p.dh);
    left.forEach((dh, k) => expect(dh).toBeCloseTo([...right].reverse()[k]!, 12));
  });

  it('the displacement is diagonal: point 4 of G1 (1,645; 3,25) with R = 200 and Rv = 500 moves 0,065 outwards and 0,1 upwards', () => {
    const p4 = installationContour(G1, sectionInput(section(200, 500)), 0).find((v) => v.reference.x === 1.645 && v.reference.h === 3.25)!;
    expect(p4.installation.x).toBeCloseTo(1.645 + (50 / 200 - 0.185), 12);
    expect(p4.installation.h).toBeCloseTo(3.25 + 0.1, 12);
  });

  it('the downward projection does not go below h = 0: in GI1 with Rv = 200 (50/Rv = 0,25), a point at 0,13 m goes down only 0,13', () => {
    const GI1 = gauge('lower_parts', 'GI1');
    for (const v of installationContour(GI1, sectionInput(section(null, 200)), 0)) {
      expect(v.installation.h).toBeGreaterThanOrEqual(-1e-12);
      expect(v.reference.h - v.installation.h).toBeCloseTo(Math.min(v.reference.h, 0.25), 12);
    }
  });

  it('a point exposed upwards and downwards is duplicated: two vertices with the same reference point, ordered along the path', () => {
    const tip = { ...G1, points: [{ b: 1, h: 0.4 }, { b: 1.5, h: 1 }, { b: 1, h: 2 }, { b: 0.5, h: 2.5 }] };
    const v = installationContour(tip, sectionInput(section(null, 500)), 0);
    const ofPoint = (side: 1 | -1) => v.filter((q) => q.reference.x === side * 1.5 && q.reference.h === 1);
    expect(ofPoint(1)).toHaveLength(2);
    expect(ofPoint(-1)).toHaveLength(2);
    // on the left it goes up (the one that goes down first) and on the right it comes down (the one that goes up first)
    expect(ofPoint(-1).map((q) => q.installation.h)).toEqual([1 - 0.1, 1 + 0.1]);
    expect(ofPoint(1).map((q) => q.installation.h)).toEqual([1 + 0.1, 1 - 0.1]);
    expect(v).toHaveLength(11); // left: 4 points, the duplicate and the axis one; right: 4 points and the duplicate
  });
});

describe('breakdown of the displacement of each vertex', () => {
  const fixedRandom: RandomCalculation = (point) => ({ lateral: 0.01, up: point.exposedUp ? 0.02 : 0, down: point.exposedDown ? 0.03 : 0 });
  const fixedQuasiStatic = (): { lateral: number; up: number } => ({ lateral: 0.004, up: 0.005 });
  const curveInput = sectionInput(section(200, 500));
  const vertices = installationContour(G1, curveInput, 0.03, fixedRandom, fixedQuasiStatic);

  it('at each vertex, what each direction adds up is what the vertex moved, with sign', () => {
    for (const v of vertices) {
      const l = v.breakdown.lateral;
      const vert = v.breakdown.vertical;
      expect(v.installation.x - v.reference.x).toBeCloseTo(l.trackGaugeWidening + l.projection + l.quasiStatic + l.random, 12);
      expect(v.installation.h - v.reference.h).toBeCloseTo(vert.projection + vert.quasiStatic + vert.random, 12);
    }
  });

  it('point 4 of G1 (1,645; 3,25), on the right, which is the inside: widening 0,015, projection 50/200 − 0,185 = 0,065, qs and random, and upwards the projection 50/500 = 0,1', () => {
    const d = vertices.find((v) => v.reference.x === 1.645 && v.reference.h === 3.25)!.breakdown;
    expect(d.lateral.trackGaugeWidening).toBeCloseTo(0.015, 12);
    expect(d.lateral.projection).toBeCloseTo(0.065, 12);
    expect(d.lateral.quasiStatic).toBeCloseTo(0.004, 12);
    expect(d.lateral.random).toBeCloseTo(0.01, 12);
    expect(d.vertical.projection).toBeCloseTo(0.1, 12);
    expect(d.vertical.quasiStatic).toBeCloseTo(0.005, 12);
    expect(d.vertical.random).toBeCloseTo(0.02, 12);
  });

  it('on the left the lateral terms carry a negative sign (outwards), and the vertical ones are the same', () => {
    const der = vertices.find((v) => v.reference.x === 1.645 && v.reference.h === 3.25)!.breakdown;
    const left = vertices.find((v) => v.reference.x === -1.645 && v.reference.h === 3.25)!.breakdown;
    expect(left.lateral.trackGaugeWidening).toBeCloseTo(-0.015, 12);
    expect(left.lateral.quasiStatic).toBeCloseTo(-0.004, 12);
    expect(left.lateral.random).toBeCloseTo(-0.01, 12);
    expect(left.vertical).toEqual(der.vertical);
  });

  it('a point exposed downwards goes down: its vertical terms carry a negative sign, and the vertical qs do not count', () => {
    const d = vertices.find((v) => v.reference.x === 1.645 && v.reference.h === 1.17)!.breakdown;
    expect(d.vertical.projection).toBeCloseTo(-0.1, 12); // min(h_CR; 50/Rv) with h = 1,17
    expect(d.vertical.quasiStatic).toBe(0);
    expect(d.vertical.random).toBeCloseTo(-0.03, 12);
  });

  it('axis points have no lateral breakdown', () => {
    const axis = vertices.find((v) => v.reference.x === 0)!.breakdown;
    expect(Object.values(axis.lateral)).toEqual([0, 0, 0, 0]);
  });

  it('without quasi-static or random effects, those terms are 0', () => {
    const only = installationContour(G1, curveInput, 0.03);
    for (const v of only) {
      expect(v.breakdown.lateral.quasiStatic).toBeCloseTo(0, 12);
      expect(v.breakdown.lateral.random).toBeCloseTo(0, 12);
      expect(v.breakdown.vertical.quasiStatic).toBeCloseTo(0, 12);
      expect(v.breakdown.vertical.random).toBeCloseTo(0, 12);
    }
  });
});

describe('basic values and detail of the vertices', () => {
  const curveInput = sectionInput({ ...section(200, 500), cant: 100, cant_deficiency: 80 });
  const terms: DirectionTerms = { lateral: [{ phenomenon: 'T_osc', value: 0.01, isTrackDisplacement: false, counts: true }], up: [{ phenomenon: 'T_No', value: 0.02, isTrackDisplacement: true, counts: true }], down: [{ phenomenon: 'T_Nu', value: 0.03, isTrackDisplacement: true, counts: true }] };
  const fixed: RandomCalculation = () => ({ lateral: 0.01, up: 0.02, down: 0.03, detail: { method: 'nominal', side: 'inside', K: { lateral: null, vertical: null }, ...terms, sides: { inside: terms, outside: terms } } });
  const vertices = installationContour(G1, curveInput, 0.03, fixed);

  it('each vertex carries h, b, k_h, s0, L, h_c0, D0 and I0 of the gauge and D (the cant in absolute value) and I (the deficiency) of the section, in metres', () => {
    const d = vertices.find((v) => v.reference.x === 1.645 && v.reference.h === 3.25)!.breakdown.data;
    expect(d).toEqual({ h: 3.25, b: 1.645, kh: null, s0: 0.4, L: 1.5, hc0: 0.5, D0: 0.05, I0: 0.05, D: 0.1, I: 0.08 });
  });

  it('the cant enters in absolute value', () => {
    const e = sectionInput({ ...section(200, 500), cant: -100, cant_deficiency: 80 });
    expect(installationContour(G1, e, 0)[0]!.breakdown.data.D).toBeCloseTo(0.1, 12);
  });

  it('in GA, k_h and s0 are those of the height of the point', () => {
    const ga = gauge('upper_parts', 'GA');
    const v = installationContour(ga, curveInput, 0).find((q) => q.reference.x === 1.36 && q.reference.h === 3.88)!;
    expect(v.breakdown.data.kh).toBeCloseTo(1, 12);
    expect(v.breakdown.data.s0).toBeCloseTo(0.3, 12);
  });

  it('the vertex carries the lateral random terms and the vertical ones of the direction in which it moves', () => {
    const up = vertices.find((v) => v.reference.x === 1.645 && v.reference.h === 3.25)!.breakdown.randomPhenomena!;
    expect(up.sense).toBe('up');
    expect(up.vertical.map((t) => t.phenomenon)).toEqual(['T_No']);
    expect(up.lateral.map((t) => t.phenomenon)).toEqual(['T_osc']);
    const down = vertices.find((v) => v.reference.x === 1.645 && v.reference.h === 1.17)!.breakdown.randomPhenomena!;
    expect(down.sense).toBe('down');
    expect(down.vertical.map((t) => t.phenomenon)).toEqual(['T_Nu']);
  });

  it('without a random phenomena calculation there is no detail', () => {
    expect(installationContour(G1, curveInput, 0)[0]!.breakdown.randomPhenomena).toBeNull();
  });
});
