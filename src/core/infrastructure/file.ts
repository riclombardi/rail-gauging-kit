// File of an infrastructure project: JSON with `schema_version` and the project data, user data only. Like those of the libraries, reading checks
// the shape (types and keys), rejects unknown keys and gives each error with its path; content problems are given separately by `validation.ts`, so
// that a half-finished project can be opened.
import { openFormat, withExtension, Reader, type FileError } from '../jsonFile';
import { readClearance, readLine } from '../overhead/file';
import { readGroup } from '../trackParameters/file';
import { COMBINATIONS, OSCILLATION_EXPRESSIONS, METHODS, OVERHEAD_POSITIONS, SCHEMA_VERSION, type Combination, type OscillationExpression, type Method, type InfrastructureProject, type InfrastructureSection, type OverheadPosition, type PantographOptions } from './model';

export type ProjectReading = { ok: true; project: InfrastructureProject } | { ok: false; errors: FileError[] };

/** A number, or null (an infinite radius, a value that is not overridden): undefined if it is neither. */
function readNumberOrNull(l: Reader, x: unknown, jsonPath: string): number | null | undefined {
  if (x === null) return null;
  const num = l.num(x, jsonPath);
  return num === null ? undefined : num;
}

/** The data of the pantograph gauge; what is not chosen is null. */
function readPantographOptions(l: Reader, x: unknown, jsonPath: string): PantographOptions | null {
  const o = l.object(x, jsonPath, ['country', 'head_width', 'overhead_line', 'electrical_clearance', 'insulated_horns', 'insulated_horn_width']);
  if (!o) return null;
  const country = l.text(o.country, `${jsonPath}.country`);
  const width = readNumberOrNull(l, o.head_width, `${jsonPath}.head_width`);
  const line = o.overhead_line === null ? null : readLine(l, o.overhead_line, `${jsonPath}.overhead_line`);
  const clearance = o.electrical_clearance === null ? null : readClearance(l, o.electrical_clearance, `${jsonPath}.electrical_clearance`);
  const insulated = l.logical(o.insulated_horns, `${jsonPath}.insulated_horns`);
  const horn = l.num(o.insulated_horn_width, `${jsonPath}.insulated_horn_width`);
  if (country === null || width === undefined || insulated === null || horn === null) return null;
  return { country, head_width: width, overhead_line: line, electrical_clearance: clearance, insulated_horns: insulated, insulated_horn_width: horn };
}

function readSection(l: Reader, x: unknown, jsonPath: string): InfrastructureSection | null {
  const o = l.object(x, jsonPath, ['name', 'track_type', 'speed', 'horizontal_radius', 'cant', 'cant_deficiency', 'vertical_radius', 'contact_wire_height', 'overhead_position']);
  if (!o) return null;
  const name = l.text(o.name, `${jsonPath}.name`);
  const trackType = l.text(o.track_type, `${jsonPath}.track_type`);
  const speed = l.num(o.speed, `${jsonPath}.speed`);
  const horizontal = readNumberOrNull(l, o.horizontal_radius, `${jsonPath}.horizontal_radius`);
  const cant = l.num(o.cant, `${jsonPath}.cant`);
  const deficiency = l.num(o.cant_deficiency, `${jsonPath}.cant_deficiency`);
  const vertical = readNumberOrNull(l, o.vertical_radius, `${jsonPath}.vertical_radius`);
  const wire = readNumberOrNull(l, o.contact_wire_height, `${jsonPath}.contact_wire_height`);
  const position = OVERHEAD_POSITIONS.find((x): x is OverheadPosition => x === o.overhead_position) ?? (l.shape(`${jsonPath}.overhead_position`, OVERHEAD_POSITIONS.map((x) => `"${x}"`).join(', ')) as null);
  if (wire === undefined || !position || name === null || trackType === null || speed === null || horizontal === undefined || cant === null || deficiency === null || vertical === undefined) return null;
  return { name, track_type: trackType, speed, horizontal_radius: horizontal, cant, cant_deficiency: deficiency, vertical_radius: vertical, contact_wire_height: wire, overhead_position: position };
}

export function readProject(text: string): ProjectReading {
  const file = openFormat(text, SCHEMA_VERSION, 'sections');
  if (!file.ok) return file;
  const l = new Reader();
  const o = l.object(file.contents, '$', ['schema_version', 'method', 'upper_parts_gauge', 'lower_parts_gauge', 'track_parameters', 'track_gauge_widening', 'pantograph', 'pantograph_data', 'oscillations_expression', 'manual_track_displacement', 'attached_obstacles', 'effects_combination', 'sections']);
  if (!o) return { ok: false, errors: l.errors };
  const method = METHODS.find((m): m is Method => m === o.method) ?? (l.shape('$.method', METHODS.map((m) => `"${m}"`).join(', ')) as null);
  const upper = l.text(o.upper_parts_gauge, '$.upper_parts_gauge');
  const lower = l.text(o.lower_parts_gauge, '$.lower_parts_gauge');
  const group = readGroup(l, o.track_parameters, '$.track_parameters');
  const track_gauge_widening = l.num(o.track_gauge_widening, '$.track_gauge_widening');
  const pantograph = l.logical(o.pantograph, '$.pantograph');
  const pantographData = readPantographOptions(l, o.pantograph_data, '$.pantograph_data');
  const expression = OSCILLATION_EXPRESSIONS.find((x): x is OscillationExpression => x === o.oscillations_expression) ?? (l.shape('$.oscillations_expression', OSCILLATION_EXPRESSIONS.map((x) => `"${x}"`).join(', ')) as null);
  const trackDisplacement = readNumberOrNull(l, o.manual_track_displacement, '$.manual_track_displacement');
  const attached = l.logical(o.attached_obstacles, '$.attached_obstacles');
  const combination = COMBINATIONS.find((c): c is Combination => c === o.effects_combination) ?? (l.shape('$.effects_combination', COMBINATIONS.map((c) => `"${c}"`).join(', ')) as null);
  const sections = l.list(o.sections, '$.sections', (e, r) => readSection(l, e, r));
  if (l.errors.length > 0 || !method || upper === null || lower === null || group === null || track_gauge_widening === null || pantograph === null || !pantographData || !expression || trackDisplacement === undefined || attached === null || !combination || !sections) return { ok: false, errors: l.errors };
  return { ok: true, project: { schema_version: SCHEMA_VERSION, method, upper_parts_gauge: upper, lower_parts_gauge: lower, track_parameters: group, track_gauge_widening, pantograph, pantograph_data: pantographData, oscillations_expression: expression, manual_track_displacement: trackDisplacement, attached_obstacles: attached, effects_combination: combination, sections } };
}

/** The file of a project: readable JSON, with two-space indentation. */
export function serializeProject(p: InfrastructureProject): string {
  return JSON.stringify(p, null, 2) + '\n';
}

/** Double extension of infrastructure project files. */
export const INFRASTRUCTURE_EXTENSION = 'infra.json';

/** Save path with the `.infra.json` double extension (see `withExtension`). */
export function withInfrastructureExtension(filePath: string): string {
  return withExtension(filePath, INFRASTRUCTURE_EXTENSION);
}
