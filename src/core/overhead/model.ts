// Model of a collection of overhead contact line data (SPEC.md, section 6): what the pantograph gauge needs from the electrification of each country. The
// types of overhead contact line give the raising of the wire (EN 15273-3, clause 5.8.2, h_eff = h_f + f_s + f_ws + f_wa), the widths of the pantograph
// heads, b_w, and the electrical clearances, M_elec (clause 5.8.3). All the values are in metres.
import schemaVersions from '../schemaVersions.json';

export const SCHEMA_VERSION = schemaVersions.overhead;

/** Where along the line: halfway between two consecutive supports, or at a support (the cantilever or the mast). */
export const POSITIONS = ['midspan', 'support'] as const;
export type Position = (typeof POSITIONS)[number];

/** The speed of the vehicle: the maximum one, for the calculation with the cant deficiency, or stopped (V = 0), for that with the cant. */
export const SPEEDS = ['vmax', 'v0'] as const;
export type Speed = (typeof SPEEDS)[number];

/** A value in metres, or null while it has not been written. */
export type Metres = number | null;

/** f_s, the uplift of the contact wire by the pantograph, at each position and speed. */
export type Uplift = Record<Position, Record<Speed, Metres>>;

/** A type of overhead contact line, identified by its name within its country. */
export interface OverheadLine {
  name: string;
  fs: Uplift;
  /** f_ws + f_wa, the encroachment of the pantograph head over the contact wire by its offset contact point and the wear of the strip. Only the sum is used. */
  fws_fwa: Metres;
}

/** The electrification systems of the energy TSI (Regulation (EU) 1301/2014, 4.2.3), the only ones that can be chosen. */
export const ELECTRIFICATION_SYSTEMS = ['ac_25kv_50hz', 'ac_15kv_16_7hz', 'dc_3kv', 'dc_1_5kv'] as const;
export type ElectrificationSystem = (typeof ELECTRIFICATION_SYSTEMS)[number];

/** The electrical clearance M_elec (EN 50119) of a system, with the vehicle stopped (V = 0) and running (V ≠ 0). */
export const CLEARANCE_SITUATIONS = ['v0', 'running'] as const;
export type ClearanceSituation = (typeof CLEARANCE_SITUATIONS)[number];
export type ElectricalClearance = { system: ElectrificationSystem } & Record<ClearanceSituation, Metres>;

/** A pantograph head accepted in a country. b_w is half of its width (`halfWidth`). */
export interface PantographHead {
  width: Metres;
  /** c_w, the width of its insulated horns; null if it has none or it is not known. */
  insulated_horn_width: Metres;
}

/** The data of a country. Any of its lists can be empty. */
export interface CountryData {
  /** ISO 3166-1 alpha-2 code. */
  country: string;
  overhead_lines: OverheadLine[];
  /** The accepted pantograph heads, in the order in which they are written. */
  pantograph_heads: PantographHead[];
  /** One per electrification system. */
  electrical_clearances: ElectricalClearance[];
  /** The name of the type a new project starts with; null if none was chosen (`defaultLine`). */
  default_overhead_line: string | null;
  /** The electrification system a new project starts with; null if none was chosen (`defaultClearance`). */
  default_system: ElectrificationSystem | null;
  /** The height of the contact wire the sections start with; null if it is not written. */
  default_contact_wire_height: Metres;
}

/** The file: the countries, each once. */
export interface OverheadCollection {
  schema_version: number;
  countries: CountryData[];
}

/** Which value of a line: f_s at a position and a speed, or the sum f_ws + f_wa. */
export type ValueId = `${Position}.${Speed}` | 'fws_fwa';

/** The values of a line, in the order of the table. */
export const VALUE_IDS: readonly ValueId[] = [...POSITIONS.flatMap((position) => SPEEDS.map((speed): ValueId => `${position}.${speed}`)), 'fws_fwa'];

/** The position and the speed of a value of f_s. */
export const upliftOf = (id: Exclude<ValueId, 'fws_fwa'>) => id.split('.') as [Position, Speed];

export function valueOf(line: OverheadLine, id: ValueId): Metres {
  if (id === 'fws_fwa') return line.fws_fwa;
  const [position, speed] = upliftOf(id);
  return line.fs[position][speed];
}

/** b_w, half of the width of the pantograph head. */
export function halfWidth(width: number): number {
  return width / 2;
}

export function countryData(c: OverheadCollection, country: string): CountryData | undefined {
  return c.countries.find((d) => d.country === country);
}

/** The type a new project starts with: the chosen one or, without it, the first. */
export function defaultLine(d: CountryData): OverheadLine | null {
  return d.overhead_lines.find((line) => line.name === d.default_overhead_line) ?? d.overhead_lines[0] ?? null;
}

/** The electrification system a new project starts with, with its clearances: the chosen one or, without it, the first. */
export function defaultClearance(d: CountryData): ElectricalClearance | null {
  return d.electrical_clearances.find((x) => x.system === d.default_system) ?? d.electrical_clearances[0] ?? null;
}

/** The pantograph head a new project starts with: the widest one. */
export function widestHead(d: CountryData): PantographHead | null {
  return d.pantograph_heads.reduce<PantographHead | null>((widest, head) => (head.width !== null && head.width > (widest?.width ?? 0) ? head : widest), null);
}
