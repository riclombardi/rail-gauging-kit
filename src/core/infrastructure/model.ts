// Model of the infrastructure environment (SPEC.md, section 6): a project of installation gauges. A project has a calculation method, an upper-parts
// gauge, a lower-parts one and a track parameter group, common to all its sections, and a list of sections (there can be a hundred), each with its
// track and dynamics data. User data only: never calculated results.
import schemaVersions from '../schemaVersions.json';
import { POSITIONS, type ElectricalClearance, type Metres, type OverheadLine, type PantographHead } from '../overhead/model';
import { OSCILLATION_EXPRESSIONS, type OscillationExpression } from '../randomPhenomena/model';
import { criterionOf } from '../trackParameters/catalog';
import type { TrackParameterGroup } from '../trackParameters/model';

export { OSCILLATION_EXPRESSIONS, type OscillationExpression };

export const SCHEMA_VERSION = schemaVersions.infrastructure;

/** Calculation method: the nominal installation gauge, the limit one (which carries the safety factors K) or verification. */
export const METHODS = ['nominal', 'limit', 'verification'] as const;
export type Method = (typeof METHODS)[number];

/** Combination of the quasi-static and random effects: none, that of EN 15273-3:2025 or that of EN 15273-3:2014. */
export const COMBINATIONS = ['no_combination', 'en_15273_3_2025', 'en_15273_3_2014'] as const;
export type Combination = (typeof COMBINATIONS)[number];

/** The track types, those of the `track_type` criterion of the track parameters. */
export const TRACK_TYPES: readonly string[] = (criterionOf('track_type') as { values: readonly string[] }).values;

/** The point of the overhead contact line that is studied: the midspan, the support or, in the worst case, the one with the larger uplift f_s. */
export const OVERHEAD_POSITIONS = [...POSITIONS, 'worst_case'] as const;
export type OverheadPosition = (typeof OVERHEAD_POSITIONS)[number];

/**
 * The data of the pantograph gauge common to all the sections. Those of the overhead library are a copy, with which the project always calculates: the
 * collection is only the catalogue they are taken from. Those not chosen yet are null.
 */
export interface PantographOptions {
  /** The country the data were chosen from, by its code; '' if none was yet. */
  country: string;
  /** Its width is 2 · b_w, and that of its insulated horns, c_w. */
  pantograph_head: PantographHead | null;
  overhead_line: OverheadLine | null;
  /** The electrification system with its M_elec, only for the electrical gauge. */
  electrical_clearance: ElectricalClearance | null;
  /** Whether the horns are insulated: then the electrical gauge is reduced by the c_w of the head. */
  insulated_horns: boolean;
}

/**
 * A section of the project. The radii are signed as given by the person or a geometry import: a positive horizontal radius is a curve to the right
 * (the inside is on the right) and a negative one, to the left; `null` is a straight (infinite radius). The vertical radius is always an absolute
 * value, and `null` is infinity. The cant is positive if the outer rail of the curve is raised.
 */
export interface InfrastructureSection {
  name: string;
  track_type: string;
  /** km/h. */
  speed: number;
  /** m, signed; null if it is a straight. */
  horizontal_radius: number | null;
  /** mm. */
  cant: number;
  /** mm. */
  cant_deficiency: number;
  /** m, unsigned; null if it is infinite. */
  vertical_radius: number | null;
  /** h_f, the height of the contact wire above the running plane, in metres; null if it is not written. Only for the pantograph gauge. */
  contact_wire_height: Metres;
  overhead_position: OverheadPosition;
}

export interface InfrastructureProject {
  schema_version: number;
  method: Method;
  /** Name of the upper-parts gauge, from the gauge collection. */
  upper_parts_gauge: string;
  /** Name of the lower-parts gauge: it has the same nominal track gauge (`lnom`) as the upper-parts one. */
  lower_parts_gauge: string;
  /**
   * The project's own copy of its group of track parameters, with which it always calculates. The collection it was taken from is only a catalogue:
   * changing it does not change the project (`trackGroup.ts`).
   */
  track_parameters: TrackParameterGroup;
  /** Track gauge widening (mm), common to all sections: from 0 to l_max − l_nom of the gauge. */
  track_gauge_widening: number;
  /** Whether the pantograph gauge is also calculated. Which one is given by the upper-parts gauge. */
  pantograph: boolean;
  pantograph_data: PantographOptions;
  /** How T_osc is given in the track parameters: as cant deficiency (T_osc) or as the rotation angle of the body (T_osc_alfa). */
  oscillations_expression: OscillationExpression;
  /**
   * Value of T_voie (mm) that overrides that of the track parameters in all sections, whatever their track type, or `null` if it is not overridden.
   * It is for studies of specific situations; a 0 is equivalent to not taking the lateral track displacement into account.
   */
  manual_track_displacement: number | null;
  /** Whether the lower-parts obstacles are attached to the track (T_N,u(a)) or not (T_N,u(na)). The upper parts have none. */
  attached_obstacles: boolean;
  /** How the quasi-static and random effects are combined. Only used in the limit method; the others keep it without using it. */
  effects_combination: Combination;
  sections: InfrastructureSection[];
}

/** The fields of a section that are a number. */
export const NUMERIC_FIELDS = ['speed', 'cant', 'cant_deficiency'] as const;
export type NumericField = (typeof NUMERIC_FIELDS)[number];

/** The radii, which can be infinite (null). */
export const RADIUS_FIELDS = ['horizontal_radius', 'vertical_radius'] as const;
export type RadiusField = (typeof RADIUS_FIELDS)[number];

export type SectionField = 'contact_wire_height' | 'overhead_position' | 'name' | 'track_type' | NumericField | RadiusField;
