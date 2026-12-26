import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_PROJECT_OPTIONS } from './defaultFiles';
import { readGaugeCollection } from '../src/core/gauges/file';
import { rulesAtPoints } from '../src/core/gauges/rulesAtPoints';
import { resolveGauge, type ResolvedGauge } from '../src/core/gauges/resolved';
import { randomCalculation, randomConfiguration, resolveTrack, type RandomCalculation } from '../src/core/infrastructure/randomPhenomena';
import {
  addSection,
  changeTrackDisplacement,
  changeOscillationExpression,
  changeMethod,
  changeAttachedObstacles,
  InfrastructureEditError,
  writeNumber,
  writeRadius,
  newProject,
} from '../src/core/infrastructure/edit';
import { sectionInput } from '../src/core/infrastructure/input';
import { readProject, serializeProject } from '../src/core/infrastructure/file';
import { installationContour } from '../src/core/infrastructure/installation';
import { projectProblems } from '../src/core/infrastructure/validation';
import { readCollection } from '../src/core/trackParameters/file';

const g = readGaugeCollection(readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8'));
const v = readCollection(readFileSync(new URL('../DefaultData/default.track.json', import.meta.url), 'utf8'));
if (!g.ok || !v.ok) throw new Error('invalid example libraries');
const gauges = g.collection.gauges.flatMap((_, i) => resolveGauge(g.collection, i) ?? []);
const gauge = (type: 'upper_parts' | 'lower_parts', name: string): ResolvedGauge => gauges.find((x) => x.type === type && x.name === name)!;
const G1 = gauge('upper_parts', 'G1');
const GI1 = gauge('lower_parts', 'GI1');
const group = v.collection.groups[0]!;
const degree = Math.PI / 180;

/** A nominal project of G1 and GI1 with a section of 120 km/h, a curve to the right of 200 m (the inside is on the right) and no cant. */
const project = (change: (p: ReturnType<typeof newProject>) => ReturnType<typeof newProject> = (p) => p) => {
  let p = changeMethod(newProject(gauges, group, 'S', NEW_PROJECT_OPTIONS), 'nominal'); // the starting method of a new project is the limit one
  p = writeNumber(writeRadius(p, 0, 'horizontal_radius', 200), 0, 'speed', 120);
  return change(p);
};
const calculation = (p: ReturnType<typeof newProject>): RandomCalculation => {
  const c = randomConfiguration(p, group, p.sections[0]!);
  if (!c.ok) throw new Error(c.parameter);
  return randomCalculation(c.settings);
};
const points = (g1: ResolvedGauge) => rulesAtPoints(g1);
// G1: points 1 to 7 and the axis one (indices 0 to 7); point 3 (index 2) is exposed downwards, point 4 (index 3) upwards and point 7 (index 6) is the
// PT
const P3 = () => points(G1)[2]!;
const P4 = () => points(G1)[3]!;
const PT = () => points(G1)[6]!;

// Values of group `standard` for 120 km/h and ballast in poor condition
const T = { voie: 0.025, No: 0.021, Nu_na: 0.021, Nu_a: 0.005, D: 0.015, oscA: 0.065, oscI: 0.013, oscAlfaA: 1, oscAlfaI: 0.2, charge: 0.77, susp: 0.23 };
const L = 1.5, s0 = 0.4, hc0 = 0.5;
// vertical dissymmetries at the PT (b_PT = 0,525), formulas (14) and (15)
const ptDissymmetries = { charge: 0.525 * Math.tan(T.charge * degree), susp: 0.525 * Math.tan(T.susp * degree) };

describe('track parameters of a section', () => {
  it('they are resolved by track type and speed, with T_osc different on the inside and on the outside', () => {
    const r = resolveTrack(group, project().sections[0]!);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.via.outside).toMatchObject({ T_voie: T.voie, T_No: T.No, T_D: T.D, T_osc: T.oscA, T_osc_alfa: T.oscAlfaA, T_charge: T.charge, T_susp: T.susp });
    expect(r.via.inside).toMatchObject({ T_osc: T.oscI, T_osc_alfa: T.oscAlfaI });
  });

  it('if the group does not give a parameter, it says which one', () => {
    expect(resolveTrack({ ...group, parameters: group.parameters.filter((p) => p.id !== 'T_D') }, project().sections[0]!)).toEqual({ ok: false, parameter: 'T_D' });
  });
});

describe('combination of the random phenomena according to the method', () => {
  // point 4 of G1 (h = 3,25 m), on the right side, which is the inside of the curve
  const h = 3.25;
  const lateral = {
    osc: (s0 / L) * T.oscI * (h - hc0),
    voie: T.voie,
    D: (T.D / L) * h + (s0 / L) * T.D * (h - hc0),
    charge: Math.tan(T.charge * degree) * (h - hc0),
    susp: Math.tan(T.susp * degree) * (h - hc0),
  };
  const quadraticSum = (x: number[]) => Math.sqrt(x.reduce((t, y) => t + y * y, 0));

  it('nominal: arithmetic sum of all the lateral increments', () => {
    const r = calculation(project())(P4(), G1, 'inside');
    expect(r.lateral).toBeCloseTo(Object.values(lateral).reduce((a, b) => a + b, 0), 12);
  });

  it('limit: quadratic sum times K (lateral, other points with h > h_c0: 1,2)', () => {
    const r = calculation(project((p) => changeMethod(p, 'limit')))(P4(), G1, 'inside');
    expect(r.lateral).toBeCloseTo(1.2 * quadraticSum(Object.values(lateral)), 12);
  });

  it('verification: like the limit one, without the track displacements (T_voie and T_D)', () => {
    const r = calculation(project((p) => changeMethod(p, 'verification')))(P4(), G1, 'inside');
    expect(r.lateral).toBeCloseTo(1.2 * quadraticSum([lateral.osc, lateral.charge, lateral.susp]), 12);
  });

  it('overriding T_voie with 0, that term does not count', () => {
    const r = calculation(project((p) => changeTrackDisplacement(p, 0)))(P4(), G1, 'inside');
    expect(r.lateral).toBeCloseTo(lateral.osc + lateral.D + lateral.charge + lateral.susp, 12);
  });

  it('overriding T_voie with 40 mm, that value is used (instead of that of the track parameters, 25 mm) whatever the track type: the difference with overriding it with 0 is always 0,04 m', () => {
    for (const type of ['ballast_poor', 'ballast_good', 'no_ballast']) {
      const having = (mm: number) => project((x) => ({ ...changeTrackDisplacement(x, mm), sections: [{ ...x.sections[0]!, track_type: type }] }));
      expect(calculation(having(40))(P4(), G1, 'inside').lateral - calculation(having(0))(P4(), G1, 'inside').lateral).toBeCloseTo(0.04, 12);
    }
  });

  it('the overridden value enters the quadratic sum of the limit method and does not count in verification, like the T_voie of the track parameters', () => {
    const p = project((x) => changeMethod(changeTrackDisplacement(x, 40), 'limit'));
    expect(calculation(p)(P4(), G1, 'inside').lateral).toBeCloseTo(1.2 * quadraticSum([lateral.osc, 0.04, lateral.D, lateral.charge, lateral.susp]), 12);
    const v = project((x) => changeMethod(changeTrackDisplacement(x, 40), 'verification'));
    expect(calculation(v)(P4(), G1, 'inside').lateral).toBeCloseTo(1.2 * quadraticSum([lateral.osc, lateral.charge, lateral.susp]), 12);
  });

  it('if T_voie is overridden, the track parameter group does not have to provide it', () => {
    const withoutTvoie = { ...group, parameters: group.parameters.filter((q) => q.id !== 'T_voie') };
    expect(resolveTrack(withoutTvoie, project().sections[0]!)).toEqual({ ok: false, parameter: 'T_voie' });
    expect(resolveTrack(withoutTvoie, project().sections[0]!, true).ok).toBe(true);
    const p = project((x) => changeTrackDisplacement(x, 40));
    expect(randomConfiguration(p, withoutTvoie, p.sections[0]!).ok).toBe(true);
  });

  it('T_osc as an angle: tan(T_osc_alfa) · (h − h_c0) instead of (s0 / L) · T_osc · (h − h_c0)', () => {
    const r = calculation(project((p) => changeOscillationExpression(p, 'angle')))(P4(), G1, 'inside');
    const expected = Math.tan(T.oscAlfaI * degree) * (h - hc0) + lateral.voie + lateral.D + lateral.charge + lateral.susp;
    expect(r.lateral).toBeCloseTo(expected, 12);
  });

  it('the outside uses T_osc,a laterally: more widening than the inside', () => {
    const c = calculation(project());
    expect(c(P4(), G1, 'outside').lateral).toBeCloseTo(c(P4(), G1, 'inside').lateral + (s0 / L) * (T.oscA - T.oscI) * (h - hc0), 12);
  });

  it('the axis points receive no lateral increment', () => {
    expect(calculation(project())(points(G1)[7]!, G1, 'inside').lateral).toBe(0);
  });

  it('vertical, nominal: point 4 (exposed upwards) only receives T_N,o, and point 3 (downwards), T_N,u(na)', () => {
    const c = calculation(project());
    expect(c(P4(), G1, 'inside')).toMatchObject({ up: T.No, down: 0 });
    expect(c(P3(), G1, 'inside')).toMatchObject({ up: 0, down: T.Nu_na });
  });

  it('vertical at the PT, nominal and inside: T_N,o, oscillations with T_osc,a, T_D (the geometric part is limited to 0) and the dissymmetries', () => {
    const b = 0.525;
    const expected = T.No + b * (s0 / L) * T.oscA + (0 + s0 * b * (T.D / L)) + ptDissymmetries.charge + ptDissymmetries.susp;
    expect(calculation(project())(PT(), G1, 'inside').up).toBeCloseTo(expected, 12);
  });

  it('vertical at the PT, limit: quadratic sum times K of the PT (1,2); the geometric part of T_D on the outside is no longer limited', () => {
    const b = 0.525;
    const terms = [T.No, b * (s0 / L) * T.oscI, (b + L / 2) * (T.D / L) + s0 * b * (T.D / L), ptDissymmetries.charge, ptDissymmetries.susp];
    expect(calculation(project((p) => changeMethod(p, 'limit')))(PT(), G1, 'outside').up).toBeCloseTo(1.2 * quadraticSum(terms), 12);
  });

  it('vertical at the PT, verification: only T_osc and the two dissymmetries, without T_N,o or T_D, with the vertical K of the PT (1,2)', () => {
    const b = 0.525;
    const v = calculation(project((p) => changeMethod(p, 'verification')))(PT(), G1, 'inside');
    expect(v.up).toBeCloseTo(1.2 * quadraticSum([b * (s0 / L) * T.oscA, ptDissymmetries.charge, ptDissymmetries.susp]), 12);
  });

  it('with negative cant, the inside of the PT receives the formula with + L/2', () => {
    const b = 0.525;
    const p = project((x) => writeNumber(x, 0, 'cant', -80));
    const expected = T.No + b * (s0 / L) * T.oscA + (b + L / 2) * (T.D / L) + s0 * b * (T.D / L) + ptDissymmetries.charge + ptDissymmetries.susp;
    expect(calculation(p)(PT(), G1, 'inside').up).toBeCloseTo(expected, 12);
  });

  it('on a straight (no side), T_osc,a and the maximum of the T_D formulas, on both sides', () => {
    const b = 0.525;
    const expected = T.No + b * (s0 / L) * T.oscA + (b + L / 2) * (T.D / L) + s0 * b * (T.D / L) + ptDissymmetries.charge + ptDissymmetries.susp;
    expect(calculation(project())(PT(), G1, null).up).toBeCloseTo(expected, 12);
  });

  it('in the lower parts, obstacles attached to the track use T_N,u(a), and in the upper ones always T_N,u(na)', () => {
    const low = rulesAtPoints(GI1)[0]!;
    expect(calculation(project())(low, GI1, 'inside').down).toBeCloseTo(T.Nu_na, 12);
    const attached = project((p) => changeAttachedObstacles(p, true));
    expect(calculation(attached)(low, GI1, 'inside').down).toBeCloseTo(T.Nu_a, 12);
    expect(calculation(attached)(P3(), G1, 'inside').down).toBeCloseTo(T.Nu_na, 12);
  });
});

describe('installation contour with random phenomena', () => {
  const input = (radius: number | null) => sectionInput({ ...project().sections[0]!, horizontal_radius: radius, vertical_radius: null });
  const sin = installationContour(G1, input(null), 0);

  it('the random increments are added to the projections: lateral outwards on each side, upwards in those exposed upwards and downwards in the others', () => {
    const fixed: RandomCalculation = (point) => ({ lateral: 0.01, up: point.exposedUp ? 0.02 : 0, down: point.exposedDown ? 0.03 : 0 });
    const having = installationContour(G1, input(null), 0, fixed);
    expect(having).toHaveLength(sin.length);
    having.forEach((c, k) => {
      const s = sin[k]!;
      expect(Math.abs(c.installation.x) - Math.abs(s.installation.x)).toBeCloseTo(s.reference.x === 0 ? 0 : 0.01, 12);
    });
    const right = having.filter((c) => c.reference.x > 0);
    expect(right.find((c) => c.reference.h === 3.25)!.installation.h).toBeCloseTo(3.25 + 0.02, 12);
    expect(right.find((c) => c.reference.h === 1.17 && c.reference.x === 1.645)!.installation.h).toBeCloseTo(1.17 - 0.03, 12);
  });

  it('with the parameters of group `standard`, the nominal contour is wider and taller than without random phenomena', () => {
    const p = project();
    const having = installationContour(G1, input(null), 0, calculation(p));
    having.forEach((c, k) => {
      expect(Math.abs(c.installation.x)).toBeGreaterThanOrEqual(Math.abs(sin[k]!.installation.x) - 1e-12);
    });
    const prime = (xs: typeof having) => Math.max(...xs.map((c) => c.installation.h));
    expect(prime(having)).toBeGreaterThan(prime(sin));
  });
});

describe('project options', () => {
  const fresh = () => newProject(gauges, group, 'S', NEW_PROJECT_OPTIONS);

  it('a new project expresses T_osc as cant deficiency, does not override T_voie and has no attached obstacles', () => {
    expect(fresh()).toMatchObject({ oscillations_expression: 'cant', manual_track_displacement: null, attached_obstacles: false });
  });

  it('they are changed, and what is not in the list is not valid', () => {
    expect(changeOscillationExpression(fresh(), 'angle').oscillations_expression).toBe('angle');
    expect(changeTrackDisplacement(fresh(), 40).manual_track_displacement).toBe(40);
    expect(changeTrackDisplacement(changeTrackDisplacement(fresh(), 40), null).manual_track_displacement).toBeNull();
    expect(changeAttachedObstacles(fresh(), true).attached_obstacles).toBe(true);
    expect(() => changeOscillationExpression(fresh(), 'other' as never)).toThrow(InfrastructureEditError);
    expect(() => changeTrackDisplacement(fresh(), 'yes' as never)).toThrow(InfrastructureEditError);
    expect(() => changeTrackDisplacement(fresh(), -1)).toThrow(InfrastructureEditError);
    expect(() => changeTrackDisplacement(fresh(), Number.NaN)).toThrow(InfrastructureEditError);
    expect(() => changeAttachedObstacles(fresh(), 1 as never)).toThrow(InfrastructureEditError);
  });

  it('the file stores and reads them, and the validation flags values that are not in the list', () => {
    const p = changeAttachedObstacles(changeTrackDisplacement(changeOscillationExpression(fresh(), 'angle'), 25), true);
    expect(readProject(serializeProject(p))).toEqual({ ok: true, project: p });
    const poor = { ...p, oscillations_expression: 'other' as never, manual_track_displacement: 'no' as never };
    expect(projectProblems(poor, gauges).map((q) => q.code)).toEqual(['unknown_expression', 'invalid_value']);
  });

  it('the validation flags an overridden T_voie that is negative, and the file stores it with its value or with null', () => {
    const p = changeTrackDisplacement(fresh(), 40);
    expect(projectProblems({ ...p, manual_track_displacement: -5 }, gauges).map((q) => [q.code, q.where.field])).toEqual([['negative_value', 'track_displacement']]);
    expect(serializeProject(p)).toContain('"manual_track_displacement": 40');
    expect(serializeProject(fresh())).toContain('"manual_track_displacement": null');
    expect(readProject(serializeProject(fresh()))).toEqual({ ok: true, project: fresh() });
  });

  it('the radius and the cant of a section go through the edit: a negative cant is valid', () => {
    const p = writeRadius(addSection(fresh(), 'B'), 1, 'horizontal_radius', -300);
    expect(projectProblems(writeNumber(p, 1, 'cant', -60), gauges)).toEqual([]);
  });
});

describe('scale of the rotation angles with s₀ at a point', () => {
  const GA = gauge('upper_parts', 'GA');
  // GA: s₀ = 0,4 − 0,1·k_h; at 3,88 m, k_h = 1 and s₀ = 0,3 (the point with coordinates 1,36; 3,88)
  const point = rulesAtPoints(GA).find((r) => r.b === 1.36 && r.elevation === 3.88)!;

  it('the dissymmetries in GA at 3,88 m are worth 75 % of what they give with s₀ = 0,4: tan(T) · (h − h_c0) · 0,3 / 0,4', () => {
    expect(point.s0).toBeCloseTo(0.3, 12);
    const lateral = calculation(project())(point, GA, 'inside').detail!.lateral;
    const h = 3.88;
    const hc0 = GA.data.hc0;
    expect(lateral.find((t) => t.phenomenon === 'T_charge')!.value).toBeCloseTo(0.75 * Math.tan(T.charge * degree) * (h - hc0), 12);
    expect(lateral.find((t) => t.phenomenon === 'T_susp')!.value).toBeCloseTo(0.75 * Math.tan(T.susp * degree) * (h - hc0), 12);
  });

  it('T_osc as an angle is also scaled; as cant deficiency, it uses its own s₀ / L', () => {
    const h = 3.88;
    const hc0 = GA.data.hc0;
    const angle = calculation(project((p) => changeOscillationExpression(p, 'angle')))(point, GA, 'inside').detail!.lateral.find((t) => t.phenomenon === 'T_osc')!;
    expect(angle.value).toBeCloseTo(0.75 * Math.tan(T.oscAlfaI * degree) * (h - hc0), 12);
    const cant = calculation(project())(point, GA, 'inside').detail!.lateral.find((t) => t.phenomenon === 'T_osc')!;
    expect(cant.value).toBeCloseTo((0.3 / GA.data.L) * T.oscI * (h - hc0), 12);
  });
});

describe('detail of the random phenomena of a point', () => {
  const pt4 = () => calculation(project())(P4(), G1, 'inside');

  it('it gives the lateral terms with their value, and their sum is the lateral increment', () => {
    const d = pt4().detail!;
    expect(d.lateral.map((t) => t.phenomenon)).toEqual(['T_osc', 'T_voie', 'T_D', 'T_charge', 'T_susp']);
    expect(d.lateral.every((t) => t.counts)).toBe(true);
    expect(d.lateral.reduce((total, t) => total + t.value, 0)).toBeCloseTo(pt4().lateral, 12);
  });

  it('the nominal one does not use K; the limit one gives the K of each direction for the class of the point', () => {
    expect(pt4().detail!.K).toEqual({ lateral: null, vertical: null });
    const l = calculation(project((p) => changeMethod(p, 'limit')))(P4(), G1, 'inside').detail!;
    expect(l.method).toBe('limit');
    expect(l.K).toEqual({ lateral: 1.2, vertical: 1 }); // other points with h > h_c0
  });

  it('in verification, the track displacements (T_voie and T_D) are in the detail but do not count', () => {
    const d = calculation(project((p) => changeMethod(p, 'verification')))(P4(), G1, 'inside').detail!;
    expect(d.lateral.map((t) => [t.phenomenon, t.counts])).toEqual([['T_osc', true], ['T_voie', false], ['T_D', false], ['T_charge', true], ['T_susp', true]]);
  });

  it('the vertical terms are those of each direction: the PT goes up with T_N,o, T_osc, T_D and the two dissymmetries, and point 3 goes down with T_N,u', () => {
    const c = calculation(project());
    expect(c(PT(), G1, 'inside').detail!.up.map((t) => t.phenomenon)).toEqual(['T_No', 'T_osc', 'T_D', 'T_charge', 'T_susp']);
    expect(c(P3(), G1, 'inside').detail!.down.map((t) => [t.phenomenon, t.value])).toEqual([['T_Nu', T.Nu_na]]);
  });

  it('it gives the terms of both sides of the curve; on a straight, the vertical ones are the same on both', () => {
    const c = calculation(project());
    const own = c(PT(), G1, 'inside').detail!;
    expect(own.sides.inside).toEqual({ lateral: own.lateral, up: own.up, down: own.down });
    expect(own.sides.outside.lateral).toEqual(c(PT(), G1, 'outside').detail!.lateral);
    expect(own.sides.outside.up).toEqual(c(PT(), G1, 'outside').detail!.up);
    const straight = c(PT(), G1, null).detail!;
    expect(straight.sides.inside.up).toEqual(straight.up);
    expect(straight.sides.outside.up).toEqual(straight.up);
  });

  it('an axis point has no lateral terms', () => {
    expect(calculation(project())(points(G1)[7]!, G1, 'inside').detail!.lateral).toEqual([]);
  });
});
