// Problems of an infrastructure project. They are codes with their location, and the interface translates them. A project with problems is not
// calculated. The gauges (already resolved) are checked against what is passed in.
import type { ResolvedGauge } from '../gauges/resolved';
import { findGauge, areCompatible } from './gauges';
import { maxTrackGaugeWidening } from './installation';
import { COMBINATIONS, OSCILLATION_EXPRESSIONS, METHODS, TRACK_TYPES, type SectionField, type InfrastructureProject } from './model';

export type InfrastructureProblemCode =
  | 'unknown_method'
  | 'unknown_combination'
  | 'unknown_expression'
  | 'upper_gauge_missing'
  | 'lower_gauge_missing'
  | 'no_upper_gauge'
  | 'no_compatible_lower_gauge'
  | 'gauges_not_compatible'
  | 'no_sections'
  | 'section_without_name'
  | 'section_repeated'
  | 'unknown_track_type'
  | 'invalid_value'
  | 'negative_value'
  | 'zero_radius'
  | 'non_positive_value'
  | 'track_gauge_widening_out_of_range';

export interface InfrastructureLocation {
  /** Position of the section; missing if the problem is of the project. */
  section?: number;
  field?: SectionField | 'track_gauge_widening' | 'pantograph' | 'head_width' | 'insulated_horn_width' | 'track_displacement' | 'attached_obstacles';
}

export interface InfrastructureProblem {
  code: InfrastructureProblemCode;
  where: InfrastructureLocation;
  /** The name or value concerned, if any. */
  detail?: string;
}

function projectLevelProblems(p: InfrastructureProject, gauges: readonly ResolvedGauge[]): InfrastructureProblem[] {
  const problems: InfrastructureProblem[] = [];
  if (!METHODS.includes(p.method)) problems.push({ code: 'unknown_method', where: {}, detail: p.method });
  if (!COMBINATIONS.includes(p.effects_combination)) problems.push({ code: 'unknown_combination', where: {}, detail: String(p.effects_combination) });
  if (typeof p.pantograph !== 'boolean') problems.push({ code: 'invalid_value', where: { field: 'pantograph' } });
  const { head_width: width, insulated_horn_width: horn } = p.pantograph_data;
  if (width !== null && width <= 0) problems.push({ code: 'non_positive_value', where: { field: 'head_width' } });
  if (horn < 0) problems.push({ code: 'negative_value', where: { field: 'insulated_horn_width' } });
  if (!OSCILLATION_EXPRESSIONS.includes(p.oscillations_expression)) problems.push({ code: 'unknown_expression', where: {}, detail: String(p.oscillations_expression) });
  if (p.manual_track_displacement !== null) {
    if (typeof p.manual_track_displacement !== 'number' || !Number.isFinite(p.manual_track_displacement)) problems.push({ code: 'invalid_value', where: { field: 'track_displacement' } });
    else if (p.manual_track_displacement < 0) problems.push({ code: 'negative_value', where: { field: 'track_displacement' } });
  }
  if (typeof p.attached_obstacles !== 'boolean') problems.push({ code: 'invalid_value', where: { field: 'attached_obstacles' } });
  const upper = findGauge(gauges, 'upper_parts', p.upper_parts_gauge) !== undefined;
  const lower = findGauge(gauges, 'lower_parts', p.lower_parts_gauge) !== undefined;
  // without a name means there was none to correct (`correctGauges`): there are no upper-parts gauges, or no compatible lower-parts one
  if (!upper) problems.push(p.upper_parts_gauge === '' ? { code: 'no_upper_gauge', where: {} } : { code: 'upper_gauge_missing', where: {}, detail: p.upper_parts_gauge });
  if (!lower) problems.push(p.lower_parts_gauge === '' ? { code: 'no_compatible_lower_gauge', where: {}, detail: p.upper_parts_gauge } : { code: 'lower_gauge_missing', where: {}, detail: p.lower_parts_gauge });
  if (upper && lower && !areCompatible(gauges, p.upper_parts_gauge, p.lower_parts_gauge)) {
    problems.push({ code: 'gauges_not_compatible', where: {}, detail: `${p.upper_parts_gauge}/${p.lower_parts_gauge}` });
  }
  const upperPartsGauge = findGauge(gauges, 'upper_parts', p.upper_parts_gauge);
  if (!Number.isFinite(p.track_gauge_widening)) problems.push({ code: 'invalid_value', where: { field: 'track_gauge_widening' } });
  else if (upperPartsGauge && (p.track_gauge_widening < 0 || p.track_gauge_widening > maxTrackGaugeWidening(upperPartsGauge))) problems.push({ code: 'track_gauge_widening_out_of_range', where: {}, detail: String(maxTrackGaugeWidening(upperPartsGauge)) });
  if (p.sections.length === 0) problems.push({ code: 'no_sections', where: {} });
  return problems;
}

function sectionProblems(p: InfrastructureProject): InfrastructureProblem[] {
  const names = p.sections.map((s) => s.name.trim());
  return p.sections.flatMap((s, section): InfrastructureProblem[] => {
    const problems: InfrastructureProblem[] = [];
    if (names[section] === '') problems.push({ code: 'section_without_name', where: { section, field: 'name' } });
    else if (names.indexOf(names[section]!) !== section) problems.push({ code: 'section_repeated', where: { section, field: 'name' }, detail: names[section]! });
    if (!TRACK_TYPES.includes(s.track_type)) problems.push({ code: 'unknown_track_type', where: { section, field: 'track_type' }, detail: s.track_type });
    // the cant can be negative (the body tilted towards the outside); the speed and the cant deficiency, no
    for (const field of ['speed', 'cant', 'cant_deficiency'] as const) {
      const value = s[field];
      if (!Number.isFinite(value)) problems.push({ code: 'invalid_value', where: { section, field } });
      else if (value < 0 && field !== 'cant') problems.push({ code: 'negative_value', where: { section, field } });
    }
    for (const field of ['horizontal_radius', 'vertical_radius'] as const) {
      const value = s[field];
      if (value === null) continue;
      if (!Number.isFinite(value)) problems.push({ code: 'invalid_value', where: { section, field } });
      else if (value === 0) problems.push({ code: 'zero_radius', where: { section, field } });
    }
    if (s.contact_wire_height !== null && s.contact_wire_height <= 0) problems.push({ code: 'non_positive_value', where: { section, field: 'contact_wire_height' } });
    return problems;
  });
}

/** The problems of the project (method, gauges) and those of each of its sections. */
export function projectProblems(p: InfrastructureProject, gauges: readonly ResolvedGauge[]): InfrastructureProblem[] {
  return [...projectLevelProblems(p, gauges), ...sectionProblems(p)];
}

/** Warnings that do not prevent calculating, unlike problems: what the calculation accepts but is unusual. */
export type InfrastructureWarningCode = 'straight_without_equilibrium';

export interface InfrastructureWarning {
  code: InfrastructureWarningCode;
  where: InfrastructureLocation;
  /** The I + D value of the section, in mm. */
  detail?: string;
}

/**
 * The warnings of the project, which do not prevent calculating it. On a straight (infinite horizontal radius), the equilibrium of a vehicle requires
 * the cant deficiency I and the cant D to add up to zero (I + D = 0): if not, a warning is given. The calculation goes on, and since on a straight
 * there is no outside towards which the body tilts, the deficiency has no effect (`inclinacionesDeLaCaja`).
 */
export function projectWarnings(p: InfrastructureProject): InfrastructureWarning[] {
  return p.sections.flatMap((s, section): InfrastructureWarning[] => {
    if (s.horizontal_radius !== null || !Number.isFinite(s.cant_deficiency) || !Number.isFinite(s.cant)) return [];
    const sum = s.cant_deficiency + s.cant;
    return Math.abs(sum) > 1e-9 ? [{ code: 'straight_without_equilibrium', where: { section, field: 'cant_deficiency' }, detail: String(sum) }] : [];
  });
}
