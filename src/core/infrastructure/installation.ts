// Installation gauge of obstacles, horizontal and vertical projections (SPEC.md, section 6): the reference contour of a gauge, widened at each point
// by the lateral projections (which depend on the horizontal radius), the projection due to track gauge widening and, at the points exposed upwards
// or downwards, the vertical projections (which depend on the vertical radius). Lateral and vertical happen at the same time: an exposed point moves
// diagonally. The installation formulas will be added to these. Pure functions: they receive the resolved gauge and the already processed section
// data (`sectionInput`: absolute values and side of the inside), without signs or collections.
import { trackGaugeWideningProjection } from '../gauges/kinematics';
import type { PlanePoint } from '../gauges/geometry';
import type { ResolvedGauge } from '../gauges/resolved';
import { rulesAtPoints, type RulesAtPoint } from '../gauges/rulesAtPoints';
import type { Side } from '../randomPhenomena/model';
import type { CalculationInput, InsideSide } from './input';
import type { CombinationDetail } from './effectsCombination';
import { NO_INCREMENTS, type RandomCalculation, type RandomDetail, type RandomIncrements, type CountedTerm, type DirectionTerms } from './randomPhenomena';
import { NO_QUASI_STATIC, type QuasiStaticCalculation, type QuasiStaticIncrements } from './quasiStaticEffects';

/**
 * What the displacement of a vertex is made of, in metres and signed (in the direction of the b axis or the h axis, so that each direction adds up
 * what the vertex moved): lateral, the projection due to track gauge widening, the projection due to the radius, the quasi-static effects and the
 * random phenomena; vertical, the same minus the track gauge widening.
 */
export interface DisplacementBreakdown {
  readonly lateral: { readonly trackGaugeWidening: number; readonly projection: number; readonly quasiStatic: number; readonly random: number };
  readonly vertical: { readonly projection: number; readonly quasiStatic: number; readonly random: number };
  /** The values the formulas come from at that vertex. */
  readonly data: VertexData;
  /** Which terms the random increment of each direction comes from (vertically, those of the direction in which the vertex moves); null if they are not calculated. */
  readonly randomPhenomena: VertexRandomDetail | null;
}

/**
 * The basic values at a vertex, in metres: the height h_CR and the coordinate b of the point, k_h (null if the gauge has no table), s₀, L, h_c0, D₀,
 * I₀ of the gauge, and D and I of the section.
 */
export interface VertexData {
  readonly h: number;
  readonly b: number;
  readonly kh: number | null;
  readonly s0: number;
  readonly L: number;
  readonly hc0: number;
  readonly D0: number;
  readonly I0: number;
  /** Cant excess, the absolute value of the cant (vehicle stopped). */
  readonly D: number;
  /** Cant deficiency (at maximum speed). */
  readonly I: number;
}

export interface VertexRandomDetail {
  readonly method: RandomDetail['method'];
  readonly side: RandomDetail['side'];
  readonly K: RandomDetail['K'];
  readonly lateral: readonly CountedTerm[];
  /** The vertical terms of the direction in which this vertex moves (upwards or downwards); empty if it does not move vertically. */
  readonly vertical: readonly CountedTerm[];
  readonly sense: 'up' | 'down' | null;
  /** The same terms on each side of the curve. */
  readonly sides: Readonly<Record<Side, { readonly lateral: readonly CountedTerm[]; readonly vertical: readonly CountedTerm[] }>>;
  /** The terms of the combination of quasi-static and random effects; null if they are not combined. */
  readonly combination: CombinationDetail | null;
}

/** A vertex of the reference contour and that of the installation contour that comes from it (at the same height h), with the breakdown of its displacement. */
export interface InstallationVertex {
  reference: PlanePoint;
  installation: PlanePoint;
  breakdown: DisplacementBreakdown;
}

/**
 * Two quantities that must not be confused: the **track gauge widening** is l − l_nom (how much wider than the nominal one the track is) and the
 * **projection due to the widening** is (l − l_nom) / 2 (how much the contour widens on each side of the axis, `trackGaugeWideningProjection`). The maximum
 * track gauge widening, in millimetres: l_max − l_nom from the basic data of the gauge.
 */
export function maxTrackGaugeWidening(gauge: ResolvedGauge): number {
  return Math.round((gauge.data.lmax - gauge.data.lnom) * 1e6) / 1e3;
}

/**
 * The lateral projection by the curve on one side of the track axis: the inside one on the inside of the curve and the outside one on the other. On a
 * straight, which has no inside, the larger of the two.
 */
function sideProjection(rules: RulesAtPoint, side: InsideSide, inside: InsideSide | null, radius: number): number {
  if (inside === null) return Math.max(rules.lateral('inside', radius), rules.lateral('outside', radius));
  return rules.lateral(side === inside ? 'inside' : 'outside', radius);
}

/** The side of the curve on which one side of the axis lies: the inside if it is the inside of the curve, and the outside if not; null on a straight. */
function curveSide(side: InsideSide, inside: InsideSide | null): Side | null {
  if (inside === null) return null;
  return side === inside ? 'inside' : 'outside';
}

/**
 * The installation vertices of a point of the contour on one of its sides (`signo` +1 on the right, −1 on the left), from bottom to top: the one
 * moved downwards, if it is exposed downwards, and the one moved upwards, if it is exposed upwards. A point that is not exposed gives a single
 * vertex, at its height; one exposed on both sides gives two. The axis points (b = 0) do not move laterally. The increments of the random phenomena
 * of the point (`randomPhenomena`) and its quasi-static effects (`quasiStaticEffects`) are added to the projections.
 */
function pointVertices(rules: RulesAtPoint, h: number, signo: 1 | -1, lateral: { trackGaugeWidening: number; projection: number }, input: CalculationInput, randomPhenomena: RandomIncrements, quasiStaticEffects: QuasiStaticIncrements, gauge: ResolvedGauge): InstallationVertex[] {
  const reference: PlanePoint = { x: rules.b === 0 ? 0 : signo * rules.b, h };
  // the axis points do not move laterally; the others move outwards, with the sign of the side
  const out = rules.b === 0 ? 0 : signo;
  const lateralBreakdown = { trackGaugeWidening: out * lateral.trackGaugeWidening, projection: out * lateral.projection, quasiStatic: out * quasiStaticEffects.lateral, random: out * randomPhenomena.lateral };
  const lateralDisplacement = lateralBreakdown.trackGaugeWidening + lateralBreakdown.projection + lateralBreakdown.quasiStatic + lateralBreakdown.random;
  const copies: { vertical: DisplacementBreakdown['vertical']; sense: 'up' | 'down' | null }[] = [];
  if (rules.exposedDown) copies.push({ vertical: { projection: -rules.vertical('lower', input.verticalRadius), quasiStatic: 0, random: -randomPhenomena.down }, sense: 'down' });
  if (rules.exposedUp) copies.push({ vertical: { projection: rules.vertical('upper', input.verticalRadius), quasiStatic: quasiStaticEffects.up, random: randomPhenomena.up }, sense: 'up' });
  if (copies.length === 0) copies.push({ vertical: { projection: 0, quasiStatic: 0, random: 0 }, sense: null });
  const data: VertexData = {
    h, b: Math.abs(rules.b), kh: rules.kh, s0: rules.s0, L: gauge.data.L, hc0: gauge.data.hc0, D0: gauge.data.D0, I0: gauge.data.I0,
    D: Math.abs(input.cant) / 1000, I: input.cantDeficiency / 1000,
  };
  const detail = randomPhenomena.detail;
  const inDirection = (terms: DirectionTerms, sense: 'up' | 'down' | null) => ({ lateral: terms.lateral, vertical: sense === null ? [] : terms[sense] });
  return copies.map(({ vertical, sense }) => ({
    reference,
    installation: { x: reference.x + lateralDisplacement, h: h + vertical.projection + vertical.quasiStatic + vertical.random },
    breakdown: {
      lateral: lateralBreakdown,
      vertical,
      data,
      randomPhenomena: detail ? { method: detail.method, side: detail.side, K: detail.K, ...inDirection(detail, sense), sense, sides: { inside: inDirection(detail.sides.inside, sense), outside: inDirection(detail.sides.outside, sense) }, combination: detail.combination ?? null } : null,
    },
  }));
}

/**
 * The installation contour of the gauge, traversed like `fullContour`: it goes up the left side, reaches the axis and comes down the right side.
 * Each point of the reference contour moves laterally (the projection by the radius of its side plus that of the track gauge widening, S_l = [l −
 * l_nom]₍>0₎ / 2, with `trackGaugeWidening` = l − l_nom, in metres) and vertically (the downward or upward projection, according to whether it is exposed,
 * with its height h_CR). A point exposed on both sides is duplicated. NaN if a formula cannot be evaluated.
 */
export function installationContour(gauge: ResolvedGauge, input: CalculationInput, trackGaugeWidening: number, random?: RandomCalculation, quasiStatic?: QuasiStaticCalculation): InstallationVertex[] {
  const { lnom } = gauge.data;
  const ofTrackGaugeWidening = trackGaugeWideningProjection(lnom + trackGaugeWidening, lnom); // (l − l_nom) / 2, with l = l_nom + trackGaugeWidening
  const points = rulesAtPoints(gauge);
  const lateral = (side: InsideSide, r: RulesAtPoint) => ({ trackGaugeWidening: ofTrackGaugeWidening, projection: sideProjection(r, side, input.inside, input.horizontalRadius) });
  const randomPhenomena = (r: RulesAtPoint, side: InsideSide) => (random ? random(r, gauge, curveSide(side, input.inside)) : NO_INCREMENTS);
  const quasiStaticEffects = (r: RulesAtPoint, side: InsideSide) => (quasiStatic ? quasiStatic(r, gauge, side) : NO_QUASI_STATIC);
  const left = points.flatMap((r) => pointVertices(r, r.elevation, -1, lateral('left', r), input, randomPhenomena(r, 'left'), quasiStaticEffects(r, 'left'), gauge));
  // the axis point, if there is one, is the last one and is not repeated when coming down the right side
  const withoutAxis = points.at(-1)?.b === 0 ? points.slice(0, -1) : points;
  const right = [...withoutAxis].reverse().flatMap((r) => pointVertices(r, r.elevation, 1, lateral('right', r), input, randomPhenomena(r, 'right'), quasiStaticEffects(r, 'right'), gauge).reverse());
  return [...left, ...right];
}
