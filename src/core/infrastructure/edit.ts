// Edits of an infrastructure project (SPEC.md, section 6). Each one returns a new project without touching the old one and fails with a code from
// `InfrastructureEditError`, which the interface translates. Those that change the gauges leave them consistent (`correctGauges`): the
// lower-parts one is always compatible with the upper-parts one.
import { defaultClearance, defaultLine, widestHead, type CountryData, type ElectricalClearance, type OverheadLine, type PantographHead } from '../overhead/model';
import type { ResolvedGauge } from '../gauges/resolved';
import type { TrackParameterGroup } from '../trackParameters/model';
import { findGauge, correctGauges, compatibleLowerPartsGauges, upperPartsGauges } from './gauges';
import { maxTrackGaugeWidening } from './installation';
import type { NewProjectOptions } from './newProjectOptions';
import {
  NUMERIC_FIELDS,
  RADIUS_FIELDS,
  COMBINATIONS,
  OSCILLATION_EXPRESSIONS,
  OVERHEAD_POSITIONS,
  METHODS,
  TRACK_TYPES,
  SCHEMA_VERSION,
  type NumericField,
  type RadiusField,
  type Combination,
  type OscillationExpression,
  type OverheadPosition,
  type PantographOptions,
  type Method,
  type InfrastructureProject,
  type InfrastructureSection,
} from './model';

export type InfrastructureEditCode =
  | 'unknown_method'
  | 'unknown_combination'
  | 'unknown_expression'
  | 'negative_displacement'
  | 'unknown_position'
  | 'non_positive_value'
  | 'gauge_missing'
  | 'gauge_not_compatible'
  | 'section_missing'
  | 'section_without_name'
  | 'section_repeated'
  | 'last_section'
  | 'unknown_track_type'
  | 'unknown_field'
  | 'invalid_value'
  | 'track_gauge_widening_out_of_range';

export class InfrastructureEditError extends Error {
  constructor(
    readonly code: InfrastructureEditCode,
    readonly detail?: string,
  ) {
    super(detail === undefined ? code : `${code}: ${detail}`);
  }
}

/** A section with everything at its starting value: the first track, with no speed or cant, straight and with an infinite vertical radius; the height of the contact wire is that of the overhead library, or null. */
export function blankSection(name: string, wireHeight: number | null = null): InfrastructureSection {
  return { name, track_type: TRACK_TYPES[0]!, speed: 0, horizontal_radius: null, cant: 0, cant_deficiency: 0, vertical_radius: null, contact_wire_height: wireHeight, overhead_position: 'worst_case' };
}

/** The data of the pantograph gauge a project starts with: the defaults of a country, the widest head and no insulated horns. Nothing chosen without a country. */
function pantographDefaults(data: CountryData | undefined): PantographOptions {
  if (!data) return { country: '', pantograph_head: null, overhead_line: null, electrical_clearance: null, insulated_horns: false };
  return { country: data.country, pantograph_head: widestHead(data), overhead_line: defaultLine(data), electrical_clearance: defaultClearance(data), insulated_horns: false };
}

/** The project with the starting data of a country for the pantograph gauge: its own ones (`pantographDefaults`) and the height of the contact wire of its sections. */
export function withOverheadDefaults(p: InfrastructureProject, data: CountryData | undefined): InfrastructureProject {
  const contact_wire_height = data?.default_contact_wire_height ?? null;
  return { ...p, pantograph_data: pantographDefaults(data), sections: p.sections.map((section) => ({ ...section, contact_wire_height })) };
}

/**
 * A new project with one section: the nominal method, the first upper-parts gauge, the first lower-parts one compatible with it and the given track
 * parameters, and the data of the pantograph gauge of a country (`overhead`). The track gauge widening is the starting one
 * of the method (`defaultTrackGaugeWidening`).
 */
export function newProject(gauges: readonly ResolvedGauge[], trackParameters: TrackParameterGroup, sectionName: string, options: NewProjectOptions, overhead?: CountryData): InfrastructureProject {
  const p = correctGauges(
    {
      schema_version: SCHEMA_VERSION, method: options.method, upper_parts_gauge: '', lower_parts_gauge: '', track_parameters: trackParameters, track_gauge_widening: 0, pantograph: options.pantograph,
      pantograph_data: pantographDefaults(overhead),
      oscillations_expression: options.oscillations_expression, manual_track_displacement: null, attached_obstacles: options.attached_obstacles,
      effects_combination: options.effects_combination, sections: [blankSection(sectionName, overhead?.default_contact_wire_height)],
    },
    gauges,
  );
  return { ...p, track_gauge_widening: trackGaugeWideningOf(p, gauges, defaultTrackGaugeWidening(p.method)) };
}

/**
 * The track gauge widening (mm) a method starts with: the maximum of the upper-parts gauge (l_max − l_nom) in the nominal and limit methods, which
 * count on the most unfavourable track gauge, and 0 in verification, which is done with the measured gauge. It is then bounded to the maximum of the
 * gauge (`trackGaugeWideningOf`).
 */
export function defaultTrackGaugeWidening(method: Method): number {
  return method === 'verification' ? 0 : Number.POSITIVE_INFINITY;
}

/** The track gauge widening (mm) without exceeding the maximum of the project's upper-parts gauge; 0 if there is no gauge. */
function trackGaugeWideningOf(p: InfrastructureProject, gauges: readonly ResolvedGauge[], desired: number): number {
  const gauge = findGauge(gauges, 'upper_parts', p.upper_parts_gauge);
  return gauge ? Math.min(desired, maxTrackGaugeWidening(gauge)) : 0;
}

// --- What all the sections share ---

export function changeMethod(p: InfrastructureProject, method: Method): InfrastructureProject {
  if (!METHODS.includes(method)) throw new InfrastructureEditError('unknown_method', method);
  return { ...p, method };
}

/**
 * Chooses the method and sets the starting track gauge widening of that method (`defaultTrackGaugeWidening`), bounded to the maximum of the upper-parts
 * gauge; whatever was written before is replaced.
 */
export function changeMethodWithTrackGaugeWidening(p: InfrastructureProject, gauges: readonly ResolvedGauge[], method: Method): InfrastructureProject {
  const fresh = changeMethod(p, method);
  return { ...fresh, track_gauge_widening: trackGaugeWideningOf(fresh, gauges, defaultTrackGaugeWidening(method)) };
}

/** Chooses whether the pantograph gauge is also calculated. */
export function changePantograph(p: InfrastructureProject, pantograph: boolean): InfrastructureProject {
  if (typeof pantograph !== 'boolean') throw new InfrastructureEditError('invalid_value');
  return { ...p, pantograph };
}

const withPantographData = (p: InfrastructureProject, change: Partial<PantographOptions>): InfrastructureProject => ({ ...p, pantograph_data: { ...p.pantograph_data, ...change } });

/**
 * Chooses the country of the pantograph data. The pantograph head and the electrification system are kept if the new country also has them, with its
 * values; otherwise, and always for the type of overhead contact line, they are the defaults of the new country.
 */
export function choosePantographCountry(p: InfrastructureProject, data: CountryData): InfrastructureProject {
  const { pantograph_head: head, electrical_clearance: clearance } = p.pantograph_data;
  const defaults = pantographDefaults(data);
  return withPantographData(p, {
    country: data.country,
    pantograph_head: data.pantograph_heads.find((x) => x.width !== null && x.width === head?.width) ?? defaults.pantograph_head,
    overhead_line: defaults.overhead_line,
    electrical_clearance: data.electrical_clearances.find((x) => x.system === clearance?.system) ?? defaults.electrical_clearance,
  });
}

/** The project calculates from now on with a copy of this pantograph head. */
export function choosePantographHead(p: InfrastructureProject, country: string, head: PantographHead): InfrastructureProject {
  return withPantographData(p, { country, pantograph_head: head });
}

/** The project calculates from now on with a copy of this type of overhead contact line. */
export function chooseOverheadLine(p: InfrastructureProject, country: string, line: OverheadLine): InfrastructureProject {
  return withPantographData(p, { country, overhead_line: line });
}

/** The project calculates from now on with a copy of this electrification system and its clearances; null if the electrical gauge is not calculated. */
export function chooseElectricalClearance(p: InfrastructureProject, country: string, clearance: ElectricalClearance | null): InfrastructureProject {
  return withPantographData(p, { country, electrical_clearance: clearance });
}

export function changeInsulatedHorns(p: InfrastructureProject, insulated: boolean): InfrastructureProject {
  if (typeof insulated !== 'boolean') throw new InfrastructureEditError('invalid_value');
  return withPantographData(p, { insulated_horns: insulated });
}

/** Chooses how T_osc is given: as cant deficiency or as an angle. */
export function changeOscillationExpression(p: InfrastructureProject, expression: OscillationExpression): InfrastructureProject {
  if (!OSCILLATION_EXPRESSIONS.includes(expression)) throw new InfrastructureEditError('unknown_expression', expression);
  return { ...p, oscillations_expression: expression };
}

/** Overrides T_voie (mm) in all sections with a project value, or stops overriding it (`null`). The value is a non-negative number. */
export function changeTrackDisplacement(p: InfrastructureProject, millimetres: number | null): InfrastructureProject {
  if (millimetres !== null && (typeof millimetres !== 'number' || !Number.isFinite(millimetres))) throw new InfrastructureEditError('invalid_value');
  if (millimetres !== null && millimetres < 0) throw new InfrastructureEditError('negative_displacement');
  return { ...p, manual_track_displacement: millimetres };
}

/** Chooses whether the lower-parts obstacles are attached to the track. */
export function changeAttachedObstacles(p: InfrastructureProject, attached: boolean): InfrastructureProject {
  if (typeof attached !== 'boolean') throw new InfrastructureEditError('invalid_value');
  return { ...p, attached_obstacles: attached };
}

export function changeCombination(p: InfrastructureProject, combination: Combination): InfrastructureProject {
  if (!COMBINATIONS.includes(combination)) throw new InfrastructureEditError('unknown_combination', combination);
  return { ...p, effects_combination: combination };
}

/**
 * Chooses the upper-parts gauge; if the lower-parts one is no longer compatible, it moves to the first one that is, and if the track gauge widening
 * no longer fits in the maximum of the new gauge, it moves to that maximum.
 */
export function chooseUpperPartsGauge(p: InfrastructureProject, gauges: readonly ResolvedGauge[], name: string): InfrastructureProject {
  if (!upperPartsGauges(gauges).includes(name)) throw new InfrastructureEditError('gauge_missing', name);
  const corrected = correctGauges({ ...p, upper_parts_gauge: name }, gauges);
  return { ...corrected, track_gauge_widening: trackGaugeWideningOf(corrected, gauges, p.track_gauge_widening) };
}

/** Chooses the lower-parts gauge, among those compatible with the upper-parts one. */
export function chooseLowerPartsGauge(p: InfrastructureProject, gauges: readonly ResolvedGauge[], name: string): InfrastructureProject {
  if (!compatibleLowerPartsGauges(gauges, p.upper_parts_gauge).includes(name)) throw new InfrastructureEditError('gauge_not_compatible', name);
  return { ...p, lower_parts_gauge: name };
}

/** The project calculates from now on with a copy of this group. */
export function changeTrackParameters(p: InfrastructureProject, group: TrackParameterGroup): InfrastructureProject {
  return { ...p, track_parameters: group };
}

/** The gauges that changed on correcting those of a project (`correctGauges`): the name it had and the one it has. */
export function replacedGauges(before: InfrastructureProject, after: InfrastructureProject): { from: string; to: string }[] {
  return (['upper_parts_gauge', 'lower_parts_gauge'] as const)
    .filter((field) => before[field] !== after[field])
    .map((field) => ({ from: before[field], to: after[field] }));
}

/** Writes the track gauge widening (mm): a number from 0 to l_max − l_nom of the upper-parts gauge. */
export function changeTrackGaugeWidening(p: InfrastructureProject, gauges: readonly ResolvedGauge[], value: number): InfrastructureProject {
  if (!Number.isFinite(value)) throw new InfrastructureEditError('invalid_value');
  const gauge = findGauge(gauges, 'upper_parts', p.upper_parts_gauge);
  const maximum = gauge ? maxTrackGaugeWidening(gauge) : 0;
  if (value < 0 || value > maximum) throw new InfrastructureEditError('track_gauge_widening_out_of_range', String(maximum));
  return { ...p, track_gauge_widening: value };
}

// --- Sections ---

function sectionAt(p: InfrastructureProject, i: number): InfrastructureSection {
  const s = p.sections[i];
  if (!s) throw new InfrastructureEditError('section_missing', String(i));
  return s;
}

function withSection(p: InfrastructureProject, i: number, change: (s: InfrastructureSection) => InfrastructureSection): InfrastructureProject {
  const newCollection = change(sectionAt(p, i));
  return { ...p, sections: p.sections.map((s, k) => (k === i ? newCollection : s)) };
}

const busy = (p: InfrastructureProject, name: string, except: number) => p.sections.some((s, k) => k !== except && s.name.trim() === name);

/** `base` if no section has that name; otherwise `base 2`, `base 3`... */
export function freeSectionName(p: InfrastructureProject, base: string): string {
  if (!busy(p, base, -1)) return base;
  let n = 2;
  while (busy(p, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Adds a section with the starting values at the end, with the contact wire at the given height. */
export function addSection(p: InfrastructureProject, name: string, wireHeight: number | null = null): InfrastructureProject {
  return { ...p, sections: [...p.sections, blankSection(freeSectionName(p, name), wireHeight)] };
}

/** Adds, right after section `i`, a copy of it with another name. */
export function duplicateSection(p: InfrastructureProject, i: number): InfrastructureProject {
  const original = sectionAt(p, i);
  const copy = { ...original, name: freeSectionName(p, original.name.trim()) };
  return { ...p, sections: [...p.sections.slice(0, i + 1), copy, ...p.sections.slice(i + 1)] };
}

/** Removes section `i`. A project always keeps at least one. */
export function removeSection(p: InfrastructureProject, i: number): InfrastructureProject {
  sectionAt(p, i);
  if (p.sections.length === 1) throw new InfrastructureEditError('last_section');
  return { ...p, sections: p.sections.filter((_, k) => k !== i) };
}

export function renameSection(p: InfrastructureProject, i: number, name: string): InfrastructureProject {
  const clean = name.trim();
  sectionAt(p, i);
  if (clean === '') throw new InfrastructureEditError('section_without_name');
  if (busy(p, clean, i)) throw new InfrastructureEditError('section_repeated', clean);
  return withSection(p, i, (s) => ({ ...s, name: clean }));
}

export function writeTrackType(p: InfrastructureProject, i: number, type: string): InfrastructureProject {
  if (!TRACK_TYPES.includes(type)) throw new InfrastructureEditError('unknown_track_type', type);
  return withSection(p, i, (s) => ({ ...s, track_type: type }));
}

/**
 * Writes the speed, the cant or the cant deficiency: a number (the validation flags those that make no sense, such as a negative speed; the cant can
 * indeed be negative).
 */
export function writeNumber(p: InfrastructureProject, i: number, field: NumericField, value: number): InfrastructureProject {
  if (!NUMERIC_FIELDS.includes(field)) throw new InfrastructureEditError('unknown_field', field);
  if (!Number.isFinite(value)) throw new InfrastructureEditError('invalid_value');
  return withSection(p, i, (s) => ({ ...s, [field]: value }));
}

/** Writes a radius: a number (signed for the horizontal one) or `null` for infinity. A radius of 0 becomes infinity. */
export function writeRadius(p: InfrastructureProject, i: number, field: RadiusField, value: number | null): InfrastructureProject {
  if (!RADIUS_FIELDS.includes(field)) throw new InfrastructureEditError('unknown_field', field);
  if (value !== null && !Number.isFinite(value)) throw new InfrastructureEditError('invalid_value');
  return withSection(p, i, (s) => ({ ...s, [field]: value === 0 ? null : value }));
}

/** Writes the height of the contact wire above the running plane (m), a positive number; null leaves it unwritten. */
export function writeContactWireHeight(p: InfrastructureProject, i: number, value: number | null): InfrastructureProject {
  if (value !== null && !Number.isFinite(value)) throw new InfrastructureEditError('invalid_value');
  if (value !== null && value <= 0) throw new InfrastructureEditError('non_positive_value');
  return withSection(p, i, (s) => ({ ...s, contact_wire_height: value }));
}

export function changeOverheadPosition(p: InfrastructureProject, i: number, position: OverheadPosition): InfrastructureProject {
  if (!OVERHEAD_POSITIONS.includes(position)) throw new InfrastructureEditError('unknown_position', position);
  return withSection(p, i, (s) => ({ ...s, overhead_position: position }));
}
