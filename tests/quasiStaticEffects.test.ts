import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_PROJECT_OPTIONS, STANDARD } from './defaultFiles';
import { lateralEffect, verticalEffect, tilts, lateralOfOneCause, verticalOfOneCause } from '../src/core/quasiStaticEffects/effects';
import { readGaugeCollection } from '../src/core/gauges/file';
import { rulesAtPoints } from '../src/core/gauges/rulesAtPoints';
import { resolveGauge, type ResolvedGauge } from '../src/core/gauges/resolved';
import { quasiStaticCalculation } from '../src/core/infrastructure/quasiStaticEffects';
import { addSection, writeNumber, writeRadius, newProject } from '../src/core/infrastructure/edit';
import { sectionInput } from '../src/core/infrastructure/input';
import { installationContour } from '../src/core/infrastructure/installation';
import type { InfrastructureSection } from '../src/core/infrastructure/model';
import { projectWarnings, projectProblems } from '../src/core/infrastructure/validation';

// Cases solved by hand with G1: L = 1,5 m, s0 = 0,4, h_c0 = 0,5 m, D0 = I0 = 0,05 m
const carbody = { L: 1.5, s0: 0.4, hc0: 0.5, D0: 0.05, I0: 0.05 };
const k = 0.4 / 1.5;

describe('quasi-static effect formulas', () => {
  it('lateral, formulas (17) and (18): (s0 / L) · (D − D0)>0 · (h − h_c0)>0; with D = 0,1 m and h = 3,25 m, 0,4/1,5 · 0,05 · 2,75 = 0,036667', () => {
    expect(lateralOfOneCause(3.25, carbody, 0.1, carbody.D0)).toBeCloseTo(k * 0.05 * 2.75, 12);
  });

  it('it is 0 if the cause does not exceed its reference value or the point does not pass the roll centre', () => {
    expect(lateralOfOneCause(3.25, carbody, 0.04, carbody.D0)).toBe(0);
    expect(lateralOfOneCause(0.4, carbody, 0.1, carbody.D0)).toBe(0);
    expect(verticalOfOneCause(0.525, carbody, 0.05, carbody.I0)).toBe(0);
  });

  it('vertical, formulas (35) to (38): b_PT · (s0 / L) · (I − I0)>0; with I = 0,08 and b_PT = 0,525, 0,525 · 0,4/1,5 · 0,03 = 0,0042, without a height factor', () => {
    expect(verticalOfOneCause(0.525, carbody, 0.08, carbody.I0)).toBeCloseTo(0.525 * k * 0.03, 12);
  });
});

describe('which side the body tilts towards', () => {
  it('in a curve to the right with positive cant: with deficiency, towards the outside (left); with excess, towards the inside (right)', () => {
    expect(tilts('right', 100)).toEqual({ excess: 'right', deficiency: 'left' });
    expect(tilts('left', 100)).toEqual({ excess: 'left', deficiency: 'right' });
  });

  it('with negative cant, the excess tilts towards the outside: the sign of the cant only gives its orientation', () => {
    expect(tilts('right', -100)).toEqual({ excess: 'left', deficiency: 'left' });
  });

  it('on a straight there is no outside: without cant there is no tilt and with cant, towards the lower rail', () => {
    expect(tilts(null, 0)).toEqual({ excess: null, deficiency: null });
    expect(tilts(null, 100)).toEqual({ excess: 'right', deficiency: null });
    expect(tilts(null, -100)).toEqual({ excess: 'left', deficiency: null });
  });

  // curve to the right, cant of 100 mm (D = 0,1 m) and deficiency of 80 mm (I = 0,08 m)
  const base = { carbody, D: 0.1, I: 0.08 };

  it('lateral: the inside receives the effect of the excess, (17), and the outside that of the deficiency, (18)', () => {
    const inc = tilts('right', 100);
    expect(lateralEffect({ ...base, tilts: inc, side: 'right' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(lateralEffect({ ...base, tilts: inc, side: 'left' }, 3.25)).toBeCloseTo(k * 0.03 * 2.75, 12);
  });

  it('vertical at the PT: the inside rises because of the deficiency, (36), and the outside because of the excess, (38)', () => {
    const inc = tilts('right', 100);
    expect(verticalEffect({ ...base, tilts: inc, side: 'right' }, 0.525)).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(verticalEffect({ ...base, tilts: inc, side: 'left' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
  });

  it('with negative cant both causes tilt the body towards the outside: the lateral outside is the larger of the two, and the inside receives none', () => {
    const inc = tilts('right', -100);
    expect(lateralEffect({ ...base, tilts: inc, side: 'left' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(lateralEffect({ ...base, tilts: inc, side: 'right' }, 3.25)).toBe(0);
  });

  it('with negative cant, the PT of the inside rises with the larger of the two causes and the outside does not', () => {
    const inc = tilts('right', -100);
    expect(verticalEffect({ ...base, tilts: inc, side: 'right' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(verticalEffect({ ...base, tilts: inc, side: 'left' }, 0.525)).toBe(0);
  });

  it('on a straight with cant, only the excess, towards the side of the lower rail; the PT of the other side is the one that rises', () => {
    const inc = tilts(null, 100);
    const e = { ...base, I: 0, tilts: inc };
    expect(lateralEffect({ ...e, side: 'right' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(lateralEffect({ ...e, side: 'left' }, 3.25)).toBe(0);
    expect(verticalEffect({ ...e, side: 'left' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(verticalEffect({ ...e, side: 'right' }, 0.525)).toBe(0);
  });
});

const l = readGaugeCollection(readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errors));
const gauges = l.collection.gauges.flatMap((_, i) => resolveGauge(l.collection, i) ?? []);
const G1: ResolvedGauge = gauges.find((g) => g.type === 'upper_parts' && g.name === 'G1')!;
const section = (extra: Partial<InfrastructureSection>): InfrastructureSection => ({ name: 's', track_type: 'ballast_poor', speed: 100, horizontal_radius: 200, cant: 100, cant_deficiency: 80, vertical_radius: null, contact_wire_height: null, overhead_position: 'worst_case', ...extra });

describe('quasi-static effects of a section', () => {
  const points = rulesAtPoints(G1);
  // G1: point 4 (index 3) is at 3,25 m and point 7 (index 6) is the PT, with b = 0,525 m
  it('the cant enters in absolute value, in metres, and the deficiency, in metres', () => {
    const c = quasiStaticCalculation(sectionInput(section({})));
    expect(c(points[3]!, G1, 'right').lateral).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(c(points[3]!, G1, 'left').lateral).toBeCloseTo(k * 0.03 * 2.75, 12);
    const negative = quasiStaticCalculation(sectionInput(section({ cant: -100 })));
    expect(negative(points[3]!, G1, 'left').lateral).toBeCloseTo(k * 0.05 * 2.75, 12);
  });

  it('the vertical effect only counts at the PT, and the axis points do not move laterally', () => {
    const c = quasiStaticCalculation(sectionInput(section({})));
    expect(c(points[6]!, G1, 'right').up).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(c(points[6]!, G1, 'left').up).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(c(points[3]!, G1, 'right').up).toBe(0);
    expect(c(points[7]!, G1, 'right').lateral).toBe(0);
  });

  it('they are added to the installation contour: point 4 widens by what (17) says and the PT rises by what (36) and (38) say', () => {
    const input = sectionInput(section({}));
    const sin = installationContour(G1, input, 0);
    const having = installationContour(G1, input, 0, undefined, quasiStaticCalculation(input));
    const de = (v: typeof sin, x: number, h: number) => v.find((q) => q.reference.x === x && q.reference.h === h)!.installation;
    expect(de(having, 1.645, 3.25).x - de(sin, 1.645, 3.25).x).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(de(having, 0.525, 4.31).h - de(sin, 0.525, 4.31).h).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(de(having, -0.525, 4.31).h - de(sin, -0.525, 4.31).h).toBeCloseTo(0.525 * k * 0.05, 12);
  });
});

describe('cant deficiency on a straight', () => {
  const fresh = () => newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS);

  it('on a straight, if I + D is not 0 a warning is given but it is not a problem: the project is still valid and is calculated', () => {
    let p = writeRadius(fresh(), 0, 'horizontal_radius', null);
    p = writeNumber(p, 0, 'cant_deficiency', 50);
    expect(projectProblems(p, gauges)).toEqual([]);
    expect(projectWarnings(p).map((q) => [q.code, q.where.section, q.where.field, q.detail])).toEqual([['straight_without_equilibrium', 0, 'cant_deficiency', '50']]);
    expect(projectWarnings(writeNumber(p, 0, 'cant', 20)).map((q) => q.detail)).toEqual(['70']);
  });

  it('on a straight with I + D = 0, and in a curve, there is no warning', () => {
    const straight = writeRadius(fresh(), 0, 'horizontal_radius', null);
    expect(projectWarnings(straight)).toEqual([]); // I = 0 and D = 0
    expect(projectWarnings(writeNumber(writeNumber(straight, 0, 'cant', -30), 0, 'cant_deficiency', 30))).toEqual([]);
    expect(projectWarnings(writeNumber(writeRadius(fresh(), 0, 'horizontal_radius', 300), 0, 'cant_deficiency', 50))).toEqual([]);
  });

  it('a straight with cant is valid', () => {
    const p = writeNumber(writeRadius(addSection(fresh(), 'B'), 1, 'horizontal_radius', null), 1, 'cant', 60);
    expect(projectProblems(p, gauges)).toEqual([]);
  });
});
