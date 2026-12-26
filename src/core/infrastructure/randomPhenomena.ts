// Random phenomena in the installation gauge (SPEC.md, section 6): the wrapper of the formulas of `randomPhenomena`. It obtains the values of the
// track parameters of a section, decides which terms count according to the project options and combines them according to the calculation method:
// arithmetic sum in the nominal one; quadratic sum multiplied by the safety coefficient K in the limit one; and like the limit one, without the track
// displacements (T_voie, T_N and T_D), in verification. Pure functions.
import { lateralPhenomena } from '../randomPhenomena/horizontals';
import type { OscillationExpression, Side, Term } from '../randomPhenomena/model';
import { verticalPhenomena } from '../randomPhenomena/verticals';
import type { RulesAtPoint } from '../gauges/rulesAtPoints';
import type { ResolvedGauge } from '../gauges/resolved';
import { prepareQuery } from '../trackParameters/query';
import type { KDirection, TrackParameterGroup, KPoint } from '../trackParameters/model';
import type { CombinationDetail } from './effectsCombination';
import type { Method, InfrastructureProject, InfrastructureSection } from './model';

/** The track parameters used by the random phenomena. */
const PARAMETERS = ['T_voie', 'T_No', 'T_Nu_a', 'T_Nu_na', 'T_D', 'T_osc', 'T_osc_alfa', 'T_charge', 'T_susp'] as const;

export type TrackValues = Readonly<Record<string, number>>;

/**
 * The track parameters resolved for a section, with the side of the curve on the inside and on the outside (only T_osc and T_osc_alfa depend on it in
 * the example groups).
 */
export interface SectionTrack {
  readonly inside: TrackValues;
  readonly outside: TrackValues;
}

export type TrackResolution = { ok: true; via: SectionTrack } | { ok: false; parameter: string };

/**
 * The track parameters of a section, according to its track type and its speed. Fails with the first parameter that does not resolve. If the project
 * overrides T_voie (`overridesTvoie`), the group does not have to provide it.
 */
export function resolveTrack(group: TrackParameterGroup, section: InfrastructureSection, overridesTvoie = false): TrackResolution {
  const query = prepareQuery(group);
  const resolver = (side: Side) => query.resolveScenario({ track_type: section.track_type, V: section.speed, side }).values;
  const via = { inside: resolver('inside'), outside: resolver('outside') };
  const lacking = PARAMETERS.find((p) => !(overridesTvoie && p === 'T_voie') && (via.inside[p] === undefined || via.outside[p] === undefined));
  return lacking === undefined ? { ok: true, via } : { ok: false, parameter: lacking };
}

/** Everything the calculation of the random phenomena needs from a project and one of its sections. */
export interface RandomConfiguration {
  readonly method: Method;
  readonly oscillationExpression: OscillationExpression;
  /** T_voie in metres, if the project overrides it in all sections (whatever their track type), or null if it is taken from the track parameters. */
  readonly manualTrackDisplacement: number | null;
  readonly attachedObstacles: boolean;
  /** Whether the cant of the section is negative (the body tilted towards the outside). */
  readonly negativeCant: boolean;
  readonly via: SectionTrack;
  readonly K: TrackParameterGroup['safety']['K'];
}

export function randomConfiguration(p: InfrastructureProject, group: TrackParameterGroup, section: InfrastructureSection): { ok: true; settings: RandomConfiguration } | { ok: false; parameter: string } {
  const via = resolveTrack(group, section, p.manual_track_displacement !== null);
  if (!via.ok) return via;
  return {
    ok: true,
    settings: {
      method: p.method,
      oscillationExpression: p.oscillations_expression,
      manualTrackDisplacement: p.manual_track_displacement === null ? null : p.manual_track_displacement / 1000,
      attachedObstacles: p.attached_obstacles,
      negativeCant: section.cant < 0,
      via: via.via,
      K: group.safety.K,
    },
  };
}

const sum = (terms: readonly Term[]): number => terms.reduce((total, t) => total + t.value, 0);
const quadraticSum = (terms: readonly Term[]): number => Math.sqrt(terms.reduce((total, t) => total + t.value * t.value, 0));

/** Which terms enter the combination of each method: all of them, except in verification, which does not take track displacements into account. */
const COUNTS: Readonly<Record<Method, (t: Term) => boolean>> = {
  nominal: () => true,
  limit: () => true,
  verification: (t) => !t.isTrackDisplacement,
};

/** How the terms that count in one direction are combined in each method, with the safety coefficient K of that direction and that point. */
const COMBINATION: Readonly<Record<Method, (terms: readonly Term[], K: number) => number>> = {
  nominal: (terms) => sum(terms),
  limit: (terms, K) => K * quadraticSum(terms),
  verification: (terms, K) => K * quadraticSum(terms),
};

/** A term with the flag of whether it counts in the combination of the method (in verification, track displacements do not count). */
export interface CountedTerm extends Term {
  readonly counts: boolean;
}

/** The terms of a point in each direction. */
export interface DirectionTerms {
  readonly lateral: readonly CountedTerm[];
  readonly up: readonly CountedTerm[];
  readonly down: readonly CountedTerm[];
}

/** What the random increment of a point comes from: the method, K in each direction (null in the nominal one, which does not use it) and the terms of each direction. */
export interface RandomDetail extends DirectionTerms {
  readonly method: Method;
  /** The side of the curve whose values were used; null on a straight, which uses those of the outside. */
  readonly side: Side | null;
  readonly K: { readonly lateral: number | null; readonly vertical: number | null };
  /** The terms the point would have on each side of the curve, to compare them. On a straight, the vertical ones are the same on both. */
  readonly sides: Readonly<Record<Side, DirectionTerms>>;
  /** The terms of the combination with the quasi-static effects, if the lateral increment comes from it. */
  readonly combination?: CombinationDetail;
}

/** The random increments of a point: the lateral one (outwards, on each side) and the vertical one upwards and downwards, in metres, with their detail if any. */
export interface RandomIncrements {
  readonly lateral: number;
  readonly up: number;
  readonly down: number;
  readonly detail?: RandomDetail;
}

export const NO_INCREMENTS: RandomIncrements = { lateral: 0, up: 0, down: 0 };

/** Calculates the random increments of a point of the contour of a gauge, on the given side of the curve (null on a straight). */
export type RandomCalculation = (point: RulesAtPoint, gauge: ResolvedGauge, side: Side | null) => RandomIncrements;

/** The class of the point for K: the PT, the others with h > h_c0 and the others with h ≤ h_c0. */
function kPointClass(point: RulesAtPoint, hc0: number): KPoint {
  if (point.isPT) return 'pt';
  return point.elevation > hc0 ? 'other_upper' : 'other_lower';
}

/** T_voie and T_D on one side of the curve, in metres. If the project overrides T_voie, its value takes precedence over that of the track type. */
export function lateralTrackValues(c: RandomConfiguration, side: Side | null): { readonly Tvoie: number; readonly TD: number } {
  const via = c.via[side ?? 'outside'];
  return { Tvoie: c.manualTrackDisplacement ?? via.T_voie!, TD: via.T_D! };
}

export function randomCalculation(c: RandomConfiguration): RandomCalculation {
  const oscillationParameter = c.oscillationExpression === 'cant' ? 'T_osc' : 'T_osc_alfa';
  const oscillation = { a: c.via.outside[oscillationParameter]!, i: c.via.inside[oscillationParameter]! };

  const counted = (terms: readonly Term[]): CountedTerm[] => terms.map((t) => ({ ...t, counts: COUNTS[c.method](t) }));

  const termsOf = (point: RulesAtPoint, gauge: ResolvedGauge, side: Side | null): DirectionTerms => {
    const carbody = { L: gauge.data.L, s0: point.s0, hc0: gauge.data.hc0 };
    const via = c.via[side ?? 'outside'];
    const lateral = point.b === 0 ? [] : lateralPhenomena({
      h: point.elevation, carbody, side, oscillationExpression: c.oscillationExpression, oscillation,
      ...lateralTrackValues(c, side), Tcharge: via.T_charge!, Tsusp: via.T_susp!,
    });
    const vertical = verticalPhenomena({
      carbody, side, exposedUp: point.exposedUp, exposedDown: point.exposedDown, isPT: point.isPT, b: Math.abs(point.b),
      negativeCant: c.negativeCant, oscillationExpression: c.oscillationExpression, oscillation,
      TD: via.T_D!, Tcharge: via.T_charge!, Tsusp: via.T_susp!, TNo: via.T_No!,
      // obstacles attached to the track only exist in the lower parts
      TNu: gauge.type === 'lower_parts' && c.attachedObstacles ? via.T_Nu_a! : via.T_Nu_na!,
    });
    return { lateral: counted(lateral), up: counted(vertical.up), down: counted(vertical.down) };
  };

  return (point, gauge, side) => {
    const styleClass = kPointClass(point, gauge.data.hc0);
    const K = (direction: KDirection) => c.K[direction][styleClass];
    const combine = (direction: KDirection, terms: readonly CountedTerm[]) => COMBINATION[c.method](terms.filter((t) => t.counts), K(direction));
    const own = termsOf(point, gauge, side);
    const ofSide = (s: Side): DirectionTerms => {
      if (s === side) return own;
      const terms = termsOf(point, gauge, s);
      return side === null ? { ...terms, up: own.up, down: own.down } : terms;
    };
    return {
      lateral: combine('lateral', own.lateral),
      up: combine('vertical', own.up),
      down: combine('vertical', own.down),
      detail: {
        method: c.method, side, K: c.method === 'nominal' ? { lateral: null, vertical: null } : { lateral: K('lateral'), vertical: K('vertical') },
        ...own, sides: { inside: ofSide('inside'), outside: ofSide('outside') },
      },
    };
  };
}
