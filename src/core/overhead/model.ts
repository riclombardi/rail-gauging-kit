// Model of a collection of overhead contact lines (SPEC.md, section 6): the data of each type that the height of the pantograph gauge needs (EN 15273-3,
// clause 5.8.2, h_eff = h_f + f_s + f_ws + f_wa). All the values are in millimetres.
import schemaVersions from '../schemaVersions.json';

export const SCHEMA_VERSION = schemaVersions.overhead;

/** Where along the line: halfway between two consecutive supports, or at a support (the cantilever or the mast). */
export const POSITIONS = ['midspan', 'support'] as const;
export type Position = (typeof POSITIONS)[number];

/** The speed of the vehicle: the maximum one, for the calculation with the cant deficiency, or stopped (V = 0), for that with the cant. */
export const SPEEDS = ['vmax', 'v0'] as const;
export type Speed = (typeof SPEEDS)[number];

/** A value in millimetres, or null while it has not been written. */
export type Millimetres = number | null;

/** f_s, the uplift of the contact wire by the pantograph, at each position and speed. */
export type Uplift = Record<Position, Record<Speed, Millimetres>>;

/** A type of overhead contact line. It is identified by its country and its name together. */
export interface OverheadLine {
  /** ISO 3166-1 alpha-2 code. */
  country: string;
  name: string;
  fs: Uplift;
  /** f_ws + f_wa, the encroachment of the pantograph head over the contact wire by its offset contact point and the wear of the strip. Only the sum is used. */
  fws_fwa: Millimetres;
}

export interface OverheadCollection {
  schema_version: number;
  overhead_lines: OverheadLine[];
}

/** Which value of a line: f_s at a position and a speed, or the sum f_ws + f_wa. */
export type ValueId = { position: Position; speed: Speed } | 'fws_fwa';

/** The values of a line, in the order of the table. */
export const VALUE_IDS: readonly ValueId[] = [...POSITIONS.flatMap((position) => SPEEDS.map((speed) => ({ position, speed }))), 'fws_fwa'];

export function valueOf(line: OverheadLine, id: ValueId): Millimetres {
  return id === 'fws_fwa' ? line.fws_fwa : line.fs[id.position][id.speed];
}
