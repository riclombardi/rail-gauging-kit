// Pantograph gauge in the infrastructure environment (EN 15273-3, 5.8; SPEC.md, section 6): the half width and the height that have to be free for the
// pantograph, mechanically and electrically. The gauge is studied in the two situations of the vehicle: **stopped**, with the static values (the cant,
// the raising of the wire at V = 0 and the static electrical clearance), and **running**, with those of the maximum speed (the cant deficiency and the
// dynamic values). Each one has its own contours, and the space to keep free is that of both. Pure functions: they receive everything in metres.
import { evaluateValue } from '../formula';
import { trackGaugeWideningProjection } from '../gauges/kinematics';
import type { PlanePoint } from '../gauges/geometry';
import type { PantographGauge } from '../gauges/model';
import { RADIUS_VARIABLE } from '../gauges/projections';
import type { ResolvedGauge } from '../gauges/resolved';
import type { OverheadLine, Speed, ElectricalClearance } from '../overhead/model';
import { halfWidth, POSITIONS } from '../overhead/model';
import { insideCombination, outsideCombination, tiltFactor, withoutSecondSigma, type CombinationEdition, type CombinationTerms, type SideCombination } from '../quasiStaticEffects/combination';
import { lateralOfOneCause } from '../quasiStaticEffects/effects';
import { lateralPhenomena } from '../randomPhenomena/horizontals';
import type { Side } from '../randomPhenomena/model';
import type { CalculationInput, InsideSide } from './input';
import type { Combination, InfrastructureProject, InfrastructureSection, OverheadPosition } from './model';
import { combineTerms, countedTerms, lateralTrackValues, type CountedTerm, type RandomConfiguration } from './randomPhenomena';

/** The two gauges: the mechanical one, for everything, and the electrical one, for what is not at the potential of the contact line. */
export const PANTOGRAPH_KINDS = ['mechanical', 'electrical'] as const;
export type PantographKind = (typeof PANTOGRAPH_KINDS)[number];

/** The situations of the vehicle, by the speed of the values each one uses: stopped (`v0`) and running (`vmax`). */
const PANTOGRAPH_SITUATIONS: readonly Speed[] = ['v0', 'vmax'];

// --- Input ---

/** What the calculation needs, in metres. */
export interface PantographInput {
  readonly gauge: PantographGauge;
  /** L and l_nom, of the upper-parts gauge: the pantograph gauge does not have its own. */
  readonly L: number;
  readonly lnom: number;
  /** b_w, half of the width of the pantograph head. */
  readonly bw: number;
  /** c_w, the width of the insulated horns; 0 if they are not insulated. */
  readonly cw: number;
  /** h_f, the height of the contact wire above the running plane. */
  readonly hf: number;
  /** f_s in each situation, already at the point of analysis. */
  readonly fs: Readonly<Record<Speed, number>>;
  /** f_ws + f_wa. */
  readonly fwsFwa: number;
  /** M_elec in each situation; null if the electrical gauge is not calculated. */
  readonly clearance: Readonly<Record<Speed, number>> | null;
  /** l − l_nom. */
  readonly trackGaugeWidening: number;
  /** k', the safety coefficient of the pantograph gauge. */
  readonly k: number;
  readonly combination: Combination;
  readonly random: RandomConfiguration;
  readonly section: CalculationInput;
}

/** What prevents calculating the pantograph gauge, or its electrical part. */
export type PantographMissing =
  | 'not_admitted' | 'unassigned' | 'pantograph_missing' | 'pantograph_invalid'
  | 'head_width' | 'overhead_line' | 'overhead_line_incomplete' | 'contact_wire_height' | 'electrical_clearance' | 'electrical_clearance_incomplete' | 'insulated_horn_width';

export type PantographPreparation = { ok: true; input: PantographInput; missing: PantographMissing[] } | { ok: false; missing: PantographMissing[] };

/** f_s at the point of analysis; in the worst case, the larger of the two. null if a value it needs is not written. */
export function upliftAt(line: OverheadLine, position: OverheadPosition, speed: Speed): number | null {
  const values = (position === 'worst_case' ? POSITIONS : [position]).map((p) => line.fs[p][speed]);
  return values.every((v) => v !== null) ? Math.max(...values) : null;
}

/** M_elec in each situation; null if it is not chosen or a value is not written. */
function clearanceOf(c: ElectricalClearance | null): Record<Speed, number> | null {
  return c && c.v0 !== null && c.running !== null ? { v0: c.v0, vmax: c.running } : null;
}

function missingOfElectrical(electrical: ElectricalClearance | null, withoutHorn: boolean): PantographMissing[] {
  if (!electrical) return ['electrical_clearance'];
  if (!clearanceOf(electrical)) return ['electrical_clearance_incomplete'];
  return withoutHorn ? ['insulated_horn_width'] : [];
}

/** Gathers the data of a project and one of its sections, or says what is missing. Without the electrical clearance, only the mechanical gauge is calculated. */
export function preparePantograph(p: InfrastructureProject, s: InfrastructureSection, upper: ResolvedGauge, combination: Combination, random: RandomConfiguration, section: CalculationInput): PantographPreparation {
  const own = upper.pantograph;
  if (!own?.ok) return { ok: false, missing: [own?.reason ?? 'unassigned'] };
  const { pantograph_head: head, overhead_line: line, electrical_clearance: electrical, insulated_horns } = p.pantograph_data;
  const width = head?.width ?? null;
  const horn = insulated_horns ? (head?.insulated_horn_width ?? null) : 0;
  const v0 = line && upliftAt(line, s.overhead_position, 'v0');
  const vmax = line && upliftAt(line, s.overhead_position, 'vmax');
  const fwsFwa = line?.fws_fwa ?? null;
  const hf = s.contact_wire_height;
  // without c_w, a head with insulated horns has no electrical gauge
  const clearance = horn === null ? null : clearanceOf(electrical);
  const ofElectrical = missingOfElectrical(electrical, head !== null && horn === null);
  if (width === null || hf === null || v0 === null || vmax === null || fwsFwa === null) {
    const ofLine: PantographMissing[] = !line ? ['overhead_line'] : v0 === null || vmax === null || fwsFwa === null ? ['overhead_line_incomplete'] : [];
    return { ok: false, missing: [...(width === null ? ['head_width' as const] : []), ...ofLine, ...(hf === null ? ['contact_wire_height' as const] : []), ...ofElectrical] };
  }
  return {
    ok: true,
    missing: ofElectrical,
    input: {
      gauge: own.gauge, L: upper.data.L, lnom: upper.data.lnom, bw: halfWidth(width), cw: horn ?? 0, hf, fs: { v0, vmax }, fwsFwa, clearance,
      trackGaugeWidening: p.track_gauge_widening / 1000, k: p.track_parameters.safety.pantograph_k, combination, random, section,
    },
  };
}

// --- Width ---

/** The addends of the half width b', in metres; those of the mechanical gauge have no clearance nor horns. */
export interface WidthAddends {
  readonly bw: number;
  /** −c_w. */
  readonly horns: number;
  readonly clearance: number;
  readonly ep: number;
  /** S'_R. */
  readonly projection: number;
  /** S'_l. */
  readonly trackGaugeWidening: number;
  readonly quasiStatic: number;
  /** Σ_j. */
  readonly random: number;
}

export const totalWidth = (a: WidthAddends): number => a.bw + a.horns + a.clearance + a.ep + a.projection + a.trackGaugeWidening + a.quasiStatic + a.random;

/** The steps of Σ₂ at a height, if the quasi-static and random effects are combined, with the random phenomena Σ′₂,i and Σ′₂,a come from. */
export interface PantographCombination {
  readonly K: number;
  readonly primes: Readonly<Record<Side, number>>;
  readonly phenomena: Readonly<Record<Side, readonly CountedTerm[]>>;
  readonly result: SideCombination;
}

/** The half width at a height, with where it comes from: the side of the curve, the situation and the steps of the calculation. */
export interface WidthAt {
  readonly h: number;
  readonly addends: WidthAddends;
  readonly side: Side;
  readonly situation: Speed;
  readonly phenomena: readonly CountedTerm[];
  readonly combination: PantographCombination | null;
}

const INTERPOLATED = ['bw', 'horns', 'clearance', 'ep', 'projection', 'trackGaugeWidening', 'quasiStatic', 'random'] as const satisfies readonly (keyof WidthAddends)[];

/**
 * The random phenomena at a height: those of the infrastructure gauge with the flexibility s'₀ and the roll centre h'_c0 of the pantograph gauge.
 * T_susp is zero, because it is already in e_po and e_pu.
 */
function phenomenaAt(e: PantographInput, h: number, side: Side): CountedTerm[] {
  const { random: c, gauge: { data } } = e;
  const parameter = c.oscillationExpression === 'cant' ? 'T_osc' : 'T_osc_alfa';
  const terms = lateralPhenomena({
    h, side, carbody: { L: e.L, s0: data.s0, hc0: data.hc0 },
    oscillationExpression: c.oscillationExpression, oscillation: { a: c.via.outside[parameter]!, i: c.via.inside[parameter]! },
    ...lateralTrackValues(c, side), Tcharge: c.via[side].T_charge!, Tsusp: 0,
  });
  return countedTerms(terms, c.method);
}

/** D − D'₀ and I − I'₀ that act on one side of the curve in one situation, with their sign: stopped there is no deficiency, and running, no excess. */
function causes(e: PantographInput, side: Side, situation: Speed): { excess: number | null; deficiency: number } {
  const { D0, I0 } = e.gauge.data;
  const D = situation === 'v0' ? Math.abs(e.section.cant) / 1000 : 0;
  const I = situation === 'vmax' ? e.section.cantDeficiency / 1000 : 0;
  const tiltsOutwards = e.section.cant < 0; // with negative cant the excess acts on the outside
  if (side === 'inside') return { excess: (tiltsOutwards ? 0 : D) - D0, deficiency: -I0 };
  return { excess: tiltsOutwards ? D - D0 : null, deficiency: I - I0 };
}

/** qs' of a side of the curve in a situation, formulas (90) and (91). */
function quasiStaticAt(e: PantographInput, h: number, side: Side, situation: Speed): number {
  const { s0, hc0, D0, I0 } = e.gauge.data;
  const { excess, deficiency } = causes(e, side, situation);
  return lateralOfOneCause(h, { L: e.L, s0, hc0, D0, I0 }, Math.max(excess ?? -D0, deficiency), 0);
}

/** Σ₂ and its steps on a side of the curve, without Σ″₂ (5.8.2.1.6). */
function combinationAt(e: PantographInput, edition: CombinationEdition, h: number, side: Side, situation: Speed): PantographCombination {
  const { data } = e.gauge;
  const phenomena = { inside: phenomenaAt(e, h, 'inside'), outside: phenomenaAt(e, h, 'outside') };
  const prime = (x: Side) => combineTerms(phenomena[x], e.random.method, e.k);
  const primes = { inside: prime('inside'), outside: prime('outside') };
  const K = tiltFactor(h, { L: e.L, s0: data.s0, hc0: data.hc0 });
  const terms: CombinationTerms = { primeInside: primes.inside, primeOutside: primes.outside, second: 0, K };
  const { excess, deficiency } = causes(e, side, situation);
  return { K, primes, phenomena, result: withoutSecondSigma(side === 'inside' ? insideCombination(terms, excess!, data.I0) : outsideCombination(terms, deficiency, excess, edition)) };
}

/** The half width at a height on a side of the curve and in a situation, formulas (92), (93), (96) and (97), with the given e_p. */
function directWidth(e: PantographInput, kind: PantographKind, h: number, ep: number, side: Side, situation: Speed): WidthAt {
  const electrical = kind === 'electrical';
  const phenomena = phenomenaAt(e, h, side);
  const combination = e.combination === 'no_combination' ? null : combinationAt(e, e.combination, h, side, situation);
  return {
    h, side, situation, phenomena, combination,
    addends: {
      bw: e.bw,
      horns: electrical ? -e.cw : 0,
      clearance: electrical ? e.clearance![situation] : 0,
      ep,
      projection: evaluateValue(e.gauge.projection, { [RADIUS_VARIABLE]: e.section.horizontalRadius }),
      trackGaugeWidening: trackGaugeWideningProjection(e.lnom + e.trackGaugeWidening, e.lnom),
      quasiStatic: quasiStaticAt(e, h, side, situation),
      // Σ_j: that of the method, with k' instead of k, or Σ₂
      random: combination ? combination.result.sigma : combineTerms(phenomena, e.random.method, e.k),
    },
  };
}

function interpolated(low: WidthAt, high: WidthAt, h: number): WidthAt {
  const t = (h - low.h) / (high.h - low.h);
  const addends = Object.fromEntries(INTERPOLATED.map((key) => [key, low.addends[key] + t * (high.addends[key] - low.addends[key])])) as unknown as WidthAddends;
  return { ...low, h, addends };
}

/** The half width at a height with the widths at h'_u and h'_o it is interpolated from (94, 98); below h'_u it is calculated directly, with e_pu, and there are none. */
export interface PantographWidth {
  readonly result: WidthAt;
  readonly verification: { readonly lower: WidthAt; readonly upper: WidthAt } | null;
}

function widthOnSide(e: PantographInput, kind: PantographKind, situation: Speed, h: number, side: Side): PantographWidth {
  const { hu, ho, epu, epo } = e.gauge.data;
  if (h < hu) return { result: directWidth(e, kind, h, epu, side, situation), verification: null };
  const lower = directWidth(e, kind, hu, epu, side, situation);
  const upper = directWidth(e, kind, ho, epo, side, situation);
  return { result: interpolated(lower, upper, h), verification: { lower, upper } };
}

const widest = (widths: readonly PantographWidth[]): PantographWidth => widths.reduce((a, b) => (totalWidth(b.result.addends) > totalWidth(a.result.addends) ? b : a));

/** The half width at a height on one side of the track axis, in a situation; on a straight, the larger of the inside and the outside of the curve. */
export function pantographWidth(e: PantographInput, kind: PantographKind, situation: Speed, h: number, axisSide: InsideSide): PantographWidth {
  const { inside } = e.section;
  const sides: readonly Side[] = inside === null ? ['inside', 'outside'] : [axisSide === inside ? 'inside' : 'outside'];
  return widest(sides.map((side) => widthOnSide(e, kind, situation, h, side)));
}

// --- Height ---

/** The addends of h_eff in a situation, formulas (95) and (99). */
export interface HeightAddends {
  readonly hf: number;
  readonly fs: number;
  readonly fwsFwa: number;
  readonly clearance: number;
  readonly total: number;
}

export function pantographHeight(e: PantographInput, kind: PantographKind, situation: Speed): HeightAddends {
  const clearance = kind === 'electrical' ? e.clearance![situation] : 0;
  return { hf: e.hf, fs: e.fs[situation], fwsFwa: e.fwsFwa, clearance, total: e.hf + e.fs[situation] + e.fwsFwa + clearance };
}

// --- Contour ---

export interface PantographVertex {
  /** The point of the reference profile it comes from: at the same height or, above the wire, at the top. */
  readonly reference: PlanePoint;
  readonly point: PlanePoint;
  readonly kind: PantographKind;
  readonly situation: Speed;
  readonly width: PantographWidth;
  readonly height: HeightAddends;
}

/** One of the two gauges in a situation: its height and its contour, open at the bottom, which goes up the left side and comes down the right one. */
export interface PantographContour {
  readonly kind: PantographKind;
  readonly situation: Speed;
  readonly height: HeightAddends;
  readonly vertices: readonly PantographVertex[];
}

/** The heights of the vertices of a side, between two: the ends and the verification heights in between, where the slope changes. */
function vertexHeights({ gauge: { data } }: PantographInput, bottom: number, top: number): number[] {
  const start = Math.min(bottom, top);
  return [start, ...[data.hu, data.ho].filter((h) => h > start && h < top), top];
}

/** The half width of the reference profile, b_w + e_p: e_p is interpolated between e_pu and e_po, and is e_pu below h'_u. */
function referenceWidth({ bw, gauge: { data: { hu, ho, epu, epo } } }: PantographInput, h: number): number {
  return bw + epu + (h < hu ? 0 : ((h - hu) / (ho - hu)) * (epo - epu));
}

/**
 * The reference profile, from the height `bottom` to that of the contact wire h_f, with the same shape as the contours of the gauge. It is one for all
 * of them, because it depends neither on the situation nor on the clearances.
 */
export function pantographReference(e: PantographInput, bottom: number): PlanePoint[] {
  const right = vertexHeights(e, bottom, e.hf).map((h) => ({ x: referenceWidth(e, h), h }));
  return [...right.map(({ x, h }) => ({ x: -x, h })), ...right.reverse()];
}

/**
 * The contour of a gauge in a situation, from the height `bottom`, over which the pantograph moves (that of the PT of the upper-parts gauge), to h_eff, with a vertex
 * at each verification height in between, where the slope of the sides changes.
 */
export function pantographContour(e: PantographInput, kind: PantographKind, situation: Speed, bottom: number): PantographContour {
  const height = pantographHeight(e, kind, situation);
  const heights = vertexHeights(e, bottom, height.total);
  const side = (axisSide: InsideSide, sign: 1 | -1) => heights.map((h): PantographVertex => {
    const width = pantographWidth(e, kind, situation, h, axisSide);
    const referenceHeight = Math.min(h, e.hf);
    return { kind, situation, height, width, reference: { x: sign * referenceWidth(e, referenceHeight), h: referenceHeight }, point: { x: sign * totalWidth(width.result.addends), h } };
  });
  return { kind, situation, height, vertices: [...side('left', -1), ...side('right', 1).reverse()] };
}

/** The kinds that can be calculated: the electrical one needs the electrical clearance. */
const kindsOf = (e: PantographInput): readonly PantographKind[] => PANTOGRAPH_KINDS.filter((kind) => kind === 'mechanical' || e.clearance !== null);

/** The contours of the pantograph gauge: the mechanical ones and, if there is an electrical clearance, the electrical ones, each with the vehicle stopped and running. */
export function pantographContours(e: PantographInput, bottom: number): PantographContour[] {
  return kindsOf(e).flatMap((kind) => PANTOGRAPH_SITUATIONS.map((situation) => pantographContour(e, kind, situation, bottom)));
}

/** What is unusual but does not prevent calculating: a gauge higher than h'_o, beyond which the width is extrapolated, or a wire that does not clear the upper-parts gauge. */
export type PantographWarning = 'above_upper_height' | 'wire_below_gauge';

export function pantographWarnings(e: PantographInput, bottom: number): PantographWarning[] {
  const highest = Math.max(...kindsOf(e).flatMap((kind) => PANTOGRAPH_SITUATIONS.map((situation) => pantographHeight(e, kind, situation).total)));
  return [...(highest > e.gauge.data.ho ? ['above_upper_height' as const] : []), ...(e.hf <= bottom ? ['wire_below_gauge' as const] : [])];
}
