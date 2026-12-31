import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_PROJECT_OPTIONS, STANDARD } from './defaultFiles';
import { readGaugeCollection } from '../src/core/gauges/file';
import { resolveGauge } from '../src/core/gauges/resolved';
import {
  changeCombination, changeInsulatedHorns, changeMethod, changeOscillationExpression, changeOverheadPosition, changeTrackGaugeWidening, addSection, chooseElectricalClearance, chooseOverheadLine, withOverheadDefaults, choosePantographCountry, choosePantographHead,
  chooseUpperPartsGauge, InfrastructureEditError, newProject, writeContactWireHeight, writeNumber, writeRadius, writeTrackType,
} from '../src/core/infrastructure/edit';
import { appliedCombination } from '../src/core/infrastructure/effectsCombination';
import { readProject, serializeProject } from '../src/core/infrastructure/file';
import { findGauge } from '../src/core/infrastructure/gauges';
import { sectionInput } from '../src/core/infrastructure/input';
import type { InfrastructureProject } from '../src/core/infrastructure/model';
import {
  pantographContours, pantographHeight, pantographReference, pantographWarnings, pantographWidth, preparePantograph, totalWidth, upliftAt, type PantographInput, type PantographKind,
} from '../src/core/infrastructure/pantograph';
import { lateralPhenomena } from '../src/core/randomPhenomena/horizontals';
import { randomConfiguration } from '../src/core/infrastructure/randomPhenomena';
import { projectProblems } from '../src/core/infrastructure/validation';
import { readOverheadCollection } from '../src/core/overhead/file';
import { countryData, type OverheadLine, type Speed } from '../src/core/overhead/model';

const text = (name: string) => readFileSync(new URL(`../DefaultData/${name}`, import.meta.url), 'utf8');
const g = readGaugeCollection(text('default.gauge.json'));
const o = readOverheadCollection(text('default.overhead.json'));
if (!g.ok || !o.ok) throw new Error('invalid default libraries');
const gauges = g.collection.gauges.flatMap((_, i) => resolveGauge(g.collection, i) ?? []);
const SPAIN = countryData(o.collection, 'ES')!;

/** A line with round values: f_s of 0,1 and 0,04 m at midspan, 0,08 and 0,05 at the support, and f_ws + f_wa of 0,06. */
const LINE: OverheadLine = { name: 'L', fs: { midspan: { vmax: 0.1, v0: 0.04 }, support: { vmax: 0.08, v0: 0.05 } }, fws_fwa: 0.06 };

const HEAD = { width: 1.6, insulated_horn_width: 0.2 };

/**
 * The project of the solved example of CEN/TR 15273-5, 8.2.4: G1, limit gauge, ballasted track of good quality at 70 km/h, straight, without cant, track
 * gauge of 1,445 m, a head of 1,6 m with insulated horns of 0,2 m, and M_elec of 0,27 and 0,15 m.
 */
function example(): InfrastructureProject {
  let p = newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS);
  p = changeTrackGaugeWidening(changeMethod(p, 'limit'), gauges, 10);
  p = writeTrackType(writeNumber(p, 0, 'speed', 70), 0, 'ballast_good');
  p = chooseOverheadLine(choosePantographHead(p, 'ES', HEAD), 'ES', LINE);
  p = chooseElectricalClearance(p, 'ES', { system: 'ac_25kv_50hz', v0: 0.27, running: 0.15 });
  return writeContactWireHeight(changeInsulatedHorns(p, true), 0, 5.3);
}

const curve = (p: InfrastructureProject, radius: number, cant: number, deficiency: number) =>
  writeNumber(writeNumber(writeRadius(p, 0, 'horizontal_radius', radius), 0, 'cant', cant), 0, 'cant_deficiency', deficiency);

function prepare(p: InfrastructureProject) {
  const s = p.sections[0]!;
  const random = randomConfiguration(p, p.track_parameters, s);
  if (!random.ok) throw new Error(random.parameter);
  return preparePantograph(p, s, findGauge(gauges, 'upper_parts', p.upper_parts_gauge)!, appliedCombination(p), random.settings, sectionInput(s));
}
function input(p: InfrastructureProject): PantographInput {
  const r = prepare(p);
  if (!r.ok) throw new Error(r.missing.join());
  return r.input;
}
const addends = (e: PantographInput, kind: PantographKind, situation: Speed, h: number, side: 'left' | 'right' = 'right') => pantographWidth(e, kind, situation, h, side).result.addends;
const width = (e: PantographInput, kind: PantographKind, situation: Speed, h: number, side: 'left' | 'right' = 'right') => totalWidth(addends(e, kind, situation, h, side));

const tangent = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
/** s'₀ / 0,4, by which T_osc_alfa is multiplied. */
const FLEXIBILITY = 0.225 / 0.4;
/** Σ by hand: √(T_osc² + T_voie² + T_D² + T_charge² + T_susp²), with L = 1,5, s'₀ = 0,225 and h'_c0 = 0,5. */
const quadratic = (h: number, Tosc: number, Tcharge: number, Tsusp: number) => Math.hypot(0.15 * Tosc * (h - 0.5), 0.025, (0.02 / 1.5) * h + 0.15 * 0.02 * (h - 0.5), Tcharge, Tsusp);
/** That of the application: without T_susp. */
const sigma = (h: number, Tosc: number) => quadratic(h, Tosc, tangent(0.77) * (h - 0.5), 0);
/** That of the example: with the two dissymmetries. */
const sigmaOfExample = (h: number, Tosc: number) => quadratic(h, Tosc, tangent(0.77) * (h - 0.5), tangent(0.23) * (h - 0.5));

describe('solved example of CEN/TR 15273-5, 8.2.4', () => {
  const combined = changeCombination(example(), 'en_15273_3_2025');

  it("Σ′₂,i and Σ′₂,a at h'_o and h'_u are those of table 108 if the two dissymmetries are counted, like in it", () => {
    for (const [h, Tosc, expected] of [[6.5, 0.007, 0.137], [6.5, 0.039, 0.141], [5, 0.007, 0.105], [5, 0.039, 0.108]] as const) expect(sigmaOfExample(h, Tosc)).toBeCloseTo(expected, 3);
  });

  it('Σ₂ on a straight is Σ′₂,i, as in table 111, without T_susp, which is already in e_p', () => {
    const e = input(combined);
    expect(addends(e, 'mechanical', 'v0', 6.5).random).toBeCloseTo(sigma(6.5, 0.007), 12);
    expect(addends(e, 'mechanical', 'v0', 5).random).toBeCloseTo(sigma(5, 0.007), 12);
  });

  it("b'_o and b'_u, mechanical and electrical, are those of the example except for its T_susp", () => {
    const e = input(combined);
    for (const [kind, h, expected] of [['mechanical', 6.5, 1.112], ['mechanical', 5, 1.02], ['electrical', 6.5, 1.182], ['electrical', 5, 1.09]] as const) {
      expect(Math.abs(width(e, kind, 'v0', h) - sigma(h, 0.007) + sigmaOfExample(h, 0.007) - expected), `${kind} ${h}`).toBeLessThan(0.001);
    }
  });

  it('its addends: b_w, e_p, S′_l, no quasi-static effect and, in the electrical one, −c_w and the static M_elec', () => {
    const e = input(combined);
    expect(addends(e, 'mechanical', 'v0', 6.5)).toMatchObject({ bw: 0.8, clearance: 0, ep: 0.17, projection: 0, quasiStatic: 0 });
    expect(addends(e, 'mechanical', 'v0', 6.5).trackGaugeWidening).toBeCloseTo(0.005, 12);
    expect(addends(e, 'electrical', 'v0', 5)).toMatchObject({ bw: 0.8, horns: -0.2, clearance: 0.27, ep: 0.11 });
  });
});

describe('width of the pantograph gauge', () => {
  it('without combination, Σ is that of the method, with k′: the outside of the curve governs on a straight', () => {
    expect(addends(input(example()), 'mechanical', 'v0', 5).random).toBeCloseTo(sigma(5, 0.039), 12);
    const nominal = addends(input(changeMethod(example(), 'nominal')), 'mechanical', 'v0', 5).random;
    expect(nominal).toBeCloseTo(0.15 * 0.039 * 4.5 + 0.025 + (0.02 / 1.5) * 5 + 0.15 * 0.02 * 4.5 + tangent(0.77) * 4.5, 12);
    const verification = addends(input(changeMethod(example(), 'verification')), 'mechanical', 'v0', 5).random;
    expect(verification).toBeCloseTo(Math.hypot(0.15 * 0.039 * 4.5, tangent(0.77) * 4.5), 12);
  });

  it('k′ multiplies the quadratic sum in the limit and verification methods, and does not enter the nominal one', () => {
    const doubled = (p: InfrastructureProject) => ({ ...p, track_parameters: { ...p.track_parameters, safety: { ...p.track_parameters.safety, pantograph_k: 2 } } });
    expect(addends(input(doubled(example())), 'mechanical', 'v0', 5).random).toBeCloseTo(2 * sigma(5, 0.039), 12);
    const nominal = changeMethod(example(), 'nominal');
    expect(addends(input(doubled(nominal)), 'mechanical', 'v0', 5).random).toBe(addends(input(nominal), 'mechanical', 'v0', 5).random);
  });

  it('T_osc_alfa is scaled with s′₀ / 0,4, T_charge is not and T_susp is zero', () => {
    const e = input(changeOscillationExpression(example(), 'angle'));
    const { phenomena } = pantographWidth(e, 'mechanical', 'v0', 5, 'right').result;
    expect(phenomena.map((x) => x.phenomenon)).toEqual(['T_osc', 'T_voie', 'T_D', 'T_charge', 'T_susp']);
    expect(phenomena[0]!.value).toBeCloseTo(FLEXIBILITY * tangent(e.random.via.outside.T_osc_alfa!) * 4.5, 12);
    expect(phenomena[3]!.value).toBeCloseTo(tangent(0.77) * 4.5, 12);
    expect(phenomena[4]!.value).toBe(0); // it is already in e_po and e_pu
  });

  it('at the same height, T_charge is worth the same as in the upper-parts gauge: at the PT of G1, 4,31 m, tan(0,77°) · 3,81 = 0,0512', () => {
    const p = example();
    const upper = findGauge(gauges, 'upper_parts', p.upper_parts_gauge)!;
    const e = input(p);
    const ofPantograph = pantographWidth(e, 'mechanical', 'v0', 4.31, 'right').result.phenomena.find((x) => x.phenomenon === 'T_charge')!.value;
    const ofGauge = lateralPhenomena({
      h: 4.31, side: 'outside', carbody: { L: upper.data.L, s0: 0.4, hc0: upper.data.hc0 }, oscillationExpression: 'cant', oscillation: { a: 0, i: 0 }, Tvoie: 0, TD: 0, Tcharge: e.random.via.outside.T_charge!, Tsusp: 0,
    }).find((x) => x.phenomenon === 'T_charge')!.value;
    expect(ofPantograph).toBe(ofGauge);
    expect(ofPantograph).toBeCloseTo(0.0512, 4);
  });

  // a curve to the right of 500 m with D = 0,15 and I = 0,1: K = 0,15 · 4,5 = 0,675 at 5 m
  const inCurve = curve(example(), 500, 150, 100);

  it('in a curve: S′_R = 2,5 / R, qs′_i with the cant stopped (90) and qs′_a with the deficiency at speed (91)', () => {
    const e = input(inCurve);
    const inner = pantographWidth(e, 'mechanical', 'v0', 5, 'right').result;
    const outer = pantographWidth(e, 'mechanical', 'vmax', 5, 'left').result;
    expect(inner).toMatchObject({ side: 'inside', situation: 'v0' });
    expect(outer).toMatchObject({ side: 'outside', situation: 'vmax' });
    expect(inner.addends.projection).toBeCloseTo(0.005, 12);
    expect(inner.addends.quasiStatic).toBeCloseTo(0.675 * (0.15 - 0.066), 12);
    expect(outer.addends.quasiStatic).toBeCloseTo(0.675 * (0.1 - 0.066), 12);
    expect(inner.addends.random).toBeCloseTo(sigma(5, 0.007), 12);
    expect(outer.addends.random).toBeCloseTo(sigma(5, 0.039), 12);
  });

  it('each situation has only its own quasi-static effect: stopped, that of the cant on the inside; running, that of the deficiency on the outside', () => {
    const e = input(inCurve);
    expect(addends(e, 'mechanical', 'v0', 5, 'left').quasiStatic).toBe(0);
    expect(addends(e, 'mechanical', 'vmax', 5, 'right').quasiStatic).toBe(0);
  });

  it('the electrical one takes on the outside M_elec = 0,27 stopped, and 0,15 and qs′_a = 0,675 · 0,034 running', () => {
    const e = input(inCurve);
    expect(addends(e, 'electrical', 'v0', 5, 'left')).toMatchObject({ clearance: 0.27, quasiStatic: 0 });
    expect(addends(e, 'electrical', 'vmax', 5, 'left').clearance).toBe(0.15);
    expect(addends(e, 'electrical', 'vmax', 5, 'left').quasiStatic).toBeCloseTo(0.675 * 0.034, 12);
  });

  it('with negative cant the excess acts on the outside, and nothing on the inside', () => {
    const e = input(curve(example(), 500, -150, 0));
    expect(addends(e, 'mechanical', 'v0', 5, 'left').quasiStatic).toBeCloseTo(0.675 * 0.084, 12);
    expect(addends(e, 'mechanical', 'v0', 5, 'right').quasiStatic).toBe(0);
  });

  it('on a straight, both sides take the larger of the inside and the outside', () => {
    const e = input(writeNumber(example(), 0, 'cant', 150));
    expect(width(e, 'mechanical', 'v0', 5, 'left')).toBe(width(e, 'mechanical', 'v0', 5, 'right'));
    expect(addends(e, 'mechanical', 'v0', 5).quasiStatic).toBeCloseTo(0.675 * 0.084, 12);
  });

  it('combined in a curve, qs + Σ₂ is the Max of (22) and (23) without Σ″₂', () => {
    const e = input(curve(changeCombination(example(), 'en_15273_3_2025'), 500, 150, 100));
    const inner = addends(e, 'mechanical', 'v0', 5, 'right');
    const outer = addends(e, 'mechanical', 'vmax', 5, 'left');
    expect(inner.quasiStatic + inner.random).toBeCloseTo(Math.max(sigma(5, 0.007) + 0.675 * 0.084, sigma(5, 0.039) - 0.675 * 0.066), 12);
    expect(outer.quasiStatic + outer.random).toBeCloseTo(Math.max(sigma(5, 0.039) + 0.675 * 0.034, sigma(5, 0.007)), 12);
    // without cant, Σ″₂ = √(0,025² + (0,02 / 1,5 · 5)²) = 0,0712 would govern on the inside if it counted
    const flat = addends(input(curve(changeCombination(example(), 'en_15273_3_2025'), 500, 0, 100)), 'mechanical', 'v0', 5, 'right');
    expect(flat.random).toBeCloseTo(sigma(5, 0.039) - 0.675 * 0.066, 12);
    expect(flat.random).toBeLessThan(0.0712);
  });

  it("between h'_u and h'_o it is interpolated (94), and below h'_u it is calculated at its height with e_pu", () => {
    const e = input(inCurve);
    const middle = pantographWidth(e, 'mechanical', 'v0', 5.6, 'right');
    expect(totalWidth(middle.result.addends)).toBeCloseTo(width(e, 'mechanical', 'v0', 5) + (0.6 / 1.5) * (width(e, 'mechanical', 'v0', 6.5) - width(e, 'mechanical', 'v0', 5)), 12);
    expect(middle.verification!.lower.h).toBe(5);
    const low = pantographWidth(e, 'mechanical', 'v0', 4.7, 'right');
    expect(low.verification).toBeNull();
    expect(low.result.addends.ep).toBe(0.11);
    expect(low.result.addends.quasiStatic).toBeCloseTo(0.15 * 0.084 * 4.2, 12);
  });
});

describe('steps of the calculation, for its breakdown', () => {
  const inCurve = curve(example(), 500, 150, 100);
  const combinedInCurve = curve(changeCombination(example(), 'en_15273_3_2025'), 500, 150, 100);

  it('without combination, k′ and the phenomena give Σ; there are no steps of Σ₂', () => {
    const { result } = pantographWidth(input(inCurve), 'mechanical', 'v0', 5, 'left');
    expect(result.combination).toBeNull();
    expect(Math.hypot(...result.phenomena.map((x) => x.value))).toBeCloseTo(result.addends.random, 12);
  });

  it('with combination, Σ₂ is the largest term of the Max minus qs′, and its phenomena give each Σ′₂', () => {
    const { result } = pantographWidth(input(combinedInCurve), 'mechanical', 'vmax', 5, 'left');
    const c = result.combination!;
    expect(c.K).toBeCloseTo(0.675, 12);
    expect(c.result.terms.map((x) => x.kind)).toEqual(['outside_deficiency', 'inside']);
    expect(Math.max(...c.result.terms.map((x) => x.value)) - c.result.quasiStatic).toBeCloseTo(result.addends.random, 12);
    expect(c.result.quasiStatic).toBeCloseTo(result.addends.quasiStatic, 12);
    for (const side of ['inside', 'outside'] as const) expect(Math.hypot(...c.phenomena[side].map((x) => x.value))).toBeCloseTo(c.primes[side], 12);
  });
});

describe('height of the pantograph gauge', () => {
  it('f_s is that of the point of analysis; in the worst case, the larger one at each speed', () => {
    expect((['midspan', 'support', 'worst_case'] as const).map((x) => [upliftAt(LINE, x, 'v0'), upliftAt(LINE, x, 'vmax')])).toEqual([[0.04, 0.1], [0.05, 0.08], [0.05, 0.1]]);
    expect(upliftAt({ ...LINE, fs: { ...LINE.fs, support: { vmax: 0.08, v0: null } } }, 'worst_case', 'v0')).toBeNull();
  });

  it('h_eff,mec (95) and h_eff,elec (99) take f_s and M_elec of the situation', () => {
    const e = input(changeOverheadPosition(example(), 0, 'midspan'));
    expect(pantographHeight(e, 'mechanical', 'v0').total).toBeCloseTo(5.3 + 0.04 + 0.06, 12);
    expect(pantographHeight(e, 'mechanical', 'vmax').total).toBeCloseTo(5.3 + 0.1 + 0.06, 12);
    expect(pantographHeight(e, 'electrical', 'v0').total).toBeCloseTo(5.3 + 0.04 + 0.06 + 0.27, 12);
    expect(pantographHeight(e, 'electrical', 'vmax').total).toBeCloseTo(5.3 + 0.1 + 0.06 + 0.15, 12);
  });
});

describe('contour of the pantograph gauge', () => {
  it('there are four: the mechanical and the electrical one, each with the vehicle stopped and running, with its own height', () => {
    const contours = pantographContours(input(example()), 4.31);
    expect(contours.map((c) => [c.kind, c.situation, Math.round(c.height.total * 1e6) / 1e6])).toEqual([
      ['mechanical', 'v0', 5.41], ['mechanical', 'vmax', 5.46], ['electrical', 'v0', 5.68], ['electrical', 'vmax', 5.61],
    ]);
  });

  it("goes from the PT of the upper-parts gauge to h_eff, with a vertex at h'_u, on both sides", () => {
    const contour = pantographContours(input(example()), 4.31)[1]!;
    const heights = [4.31, 5, 5.46];
    expect(contour.vertices.map((v) => Math.round(v.point.h * 1e6) / 1e6)).toEqual([...heights, ...[...heights].reverse()]);
    expect(contour.vertices[0]!.point.x).toBeCloseTo(-contour.vertices.at(-1)!.point.x, 12);
  });

  it("the reference contour is two open sides: 0,8 + 0,11 up to h'_u = 5 m, 0,8 + 0,17 from h'_o = 6,5 m, and interpolated in between", () => {
    const e = input(example());
    const check = (top: number, right: readonly (readonly [number, number])[]) => {
      const reference = pantographReference(e, 4.31, top);
      const expected = [...right.map(([x, h]) => [-x, h] as const), ...[...right].reverse()];
      expect(reference).toHaveLength(expected.length);
      expected.forEach(([x, h], i) => {
        expect(reference[i]!.x).toBeCloseTo(x, 12);
        expect(reference[i]!.h).toBeCloseTo(h, 12);
      });
    };
    check(6, [[0.91, 4.31], [0.91, 5], [0.95, 6]]); // 0,11 + (1 / 1,5) · 0,06 = 0,15
    check(7, [[0.91, 4.31], [0.91, 5], [0.97, 6.5], [0.97, 7]]);
  });

  it('each vertex is compared with the reference at its height', () => {
    const [mechanical] = pantographContours(input(example()), 4.31);
    // the top, at 5,41 m: 0,8 + 0,11 + (0,41 / 1,5) · 0,06 = 0,9264
    expect(mechanical!.vertices[2]!.reference.h).toBeCloseTo(5.41, 12);
    expect(mechanical!.vertices[2]!.reference.x).toBeCloseTo(-0.9264, 12);
  });

  it("warns if it goes over h'_o, where it is extrapolated, or if the wire does not clear the upper-parts gauge", () => {
    expect(pantographWarnings(input(example()), 4.31)).toEqual([]);
    expect(pantographWarnings(input(writeContactWireHeight(example(), 0, 6.3)), 4.31)).toEqual(['above_upper_height']);
    expect(pantographWarnings(input(writeContactWireHeight(example(), 0, 4.2)), 4.31)).toEqual(['wire_below_gauge']);
  });
});

describe('data of the pantograph gauge', () => {
  it('a new project starts with the defaults of the country: a gauge is already calculated, without insulated horns and with the wire at its height', () => {
    const fresh = newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS, SPAIN);
    expect(fresh.pantograph).toBe(true);
    expect(fresh.pantograph_data).toMatchObject({ country: 'ES', pantograph_head: { width: 1.95 }, overhead_line: { name: 'C-350' }, electrical_clearance: { system: 'ac_25kv_50hz' }, insulated_horns: false });
    expect(prepare(fresh)).toMatchObject({ ok: true, missing: [], input: { bw: 0.975, cw: 0, hf: 5 } });
  });

  it('the height of the wire is that of the country, also in a new project that follows the library and in a section that is added', () => {
    const other = { ...SPAIN, default_contact_wire_height: 5.5 };
    const heights = (p: InfrastructureProject) => p.sections.map((x) => x.contact_wire_height);
    const fresh = newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS, SPAIN);
    expect(withOverheadDefaults(fresh, other)).toEqual(newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS, other));
    expect(heights(addSection(fresh, 'T', 5.5))).toEqual([5, 5.5]);
    expect(heights(withOverheadDefaults(fresh, undefined))).toEqual([null]);
  });

  it('without a country nothing is chosen, and it is said what is missing; without the system, only the mechanical one is calculated', () => {
    const fresh = newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS);
    expect(prepare(fresh)).toEqual({ ok: false, missing: ['head_width', 'overhead_line', 'contact_wire_height', 'electrical_clearance'] });
    expect(prepare(writeContactWireHeight(example(), 0, null))).toMatchObject({ ok: false, missing: ['contact_wire_height'] });
    const mechanical = prepare(chooseElectricalClearance(example(), 'ES', null));
    expect(mechanical).toMatchObject({ ok: true, missing: ['electrical_clearance'] });
    expect(mechanical.ok && pantographContours(mechanical.input, 4.31).map((c) => c.kind)).toEqual(['mechanical', 'mechanical']);
  });

  it('half-written library data are missing data', () => {
    expect(prepare(chooseOverheadLine(example(), 'ES', { ...LINE, fws_fwa: null }))).toMatchObject({ ok: false, missing: ['overhead_line_incomplete'] });
    expect(prepare(chooseElectricalClearance(example(), 'ES', { system: 'dc_3kv', v0: 0.15, running: null }))).toMatchObject({ ok: true, missing: ['electrical_clearance_incomplete'] });
  });

  it('GED10 does not admit a pantograph, and GEE10 has its own', () => {
    expect(prepare(chooseUpperPartsGauge(example(), gauges, 'GED10'))).toEqual({ ok: false, missing: ['not_admitted'] });
    expect(input(chooseUpperPartsGauge(example(), gauges, 'GEE10'))).toMatchObject({ L: 1.055, lnom: 1, gauge: { name: 'GEE10' } });
    expect(input(chooseUpperPartsGauge(example(), gauges, 'BE1')).gauge.name).toBe('belgium');
  });

  it('c_w is that of the chosen head if the horns are insulated, and 0 if not', () => {
    expect(input(example()).cw).toBe(0.2);
    expect(input(changeInsulatedHorns(example(), false)).cw).toBe(0);
    const unknown = choosePantographHead(example(), 'ES', { width: 1.7, insulated_horn_width: null });
    expect(prepare(unknown)).toMatchObject({ ok: true, missing: ['insulated_horn_width'], input: { bw: 0.85, clearance: null } });
    expect(prepare(changeInsulatedHorns(unknown, false))).toMatchObject({ ok: true, missing: [], input: { cw: 0 } });
  });

  it('changing the country keeps what the new one also has, with its values, and takes its defaults for the rest', () => {
    const p = choosePantographCountry(example(), { ...SPAIN, country: 'PT', electrical_clearances: [{ system: 'ac_25kv_50hz', v0: 0.3, running: 0.2 }] });
    expect(p.pantograph_data).toMatchObject({ country: 'PT', pantograph_head: { width: 1.6 }, overhead_line: { name: 'C-350' }, electrical_clearance: { v0: 0.3 } });
    expect(choosePantographCountry(example(), { country: 'IT', overhead_lines: [], pantograph_heads: [], electrical_clearances: [], default_overhead_line: null, default_system: null, default_contact_wire_height: null }).pantograph_data).toMatchObject({ pantograph_head: null, electrical_clearance: null });
  });

  it('the edits reject what is not valid, and the validation flags it in a file', () => {
    const codeOf = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        if (e instanceof InfrastructureEditError) return e.code;
        throw e;
      }
      return 'no_error';
    };
    expect(codeOf(() => writeContactWireHeight(example(), 0, 0))).toBe('non_positive_value');
    expect(codeOf(() => writeContactWireHeight(example(), 0, Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => changeOverheadPosition(example(), 0, 'other' as never))).toBe('unknown_position');
    const poor = example();
    const file = { ...poor, sections: [{ ...poor.sections[0]!, contact_wire_height: -5 }] };
    expect(projectProblems(file, gauges).map((x) => [x.code, x.where.field])).toEqual([['non_positive_value', 'contact_wire_height']]);
    expect(projectProblems(example(), gauges)).toEqual([]);
  });

  it('the project carries its own copy of the library data and is read again the same', () => {
    const p = example();
    expect(readProject(serializeProject(p))).toEqual({ ok: true, project: p });
    const fresh = newProject(gauges, STANDARD, 'S', NEW_PROJECT_OPTIONS);
    expect(readProject(serializeProject(fresh))).toEqual({ ok: true, project: fresh });
    const changed = (change: (j: any) => void) => {
      const j = JSON.parse(serializeProject(p));
      change(j);
      return readProject(JSON.stringify(j));
    };
    expect(changed((j) => (j.sections[0].overhead_position = 'x'))).toMatchObject({ ok: false, errors: [{ jsonPath: '$.sections[0].overhead_position' }] });
    expect(changed((j) => delete j.pantograph_data)).toMatchObject({ ok: false, errors: [{ jsonPath: '$.pantograph_data' }] });
    expect(changed((j) => (j.pantograph_data.overhead_line.fs.midspan.v0 = 'x'))).toMatchObject({ ok: false, errors: [{ jsonPath: '$.pantograph_data.overhead_line.fs.midspan.v0' }] });
  });
});
