// Ranges of the coordinates of a gauge (SPEC.md, section 6). They are fixed and depend on the type: the heights of the upper-parts gauges go from 0,1
// to 5 m (BE1 goes down to 0,1 m and overlaps with the lower-parts ones) and those of the lower parts from 0 to 0,4 m; the widths of all go from 0
// to 2 m. The ends are valid.
import type { Coordinate, GaugeType } from './model';

export interface Range {
  min: number;
  max: number;
}

/** The height that separates the lower parts (below) from the upper ones (above), in metres. */
export const PARTS_SEPARATION_HEIGHT = 0.4;

/** The width `b` of any gauge, in metres. */
export const B_RANGE: Range = { min: 0, max: 2 };

/** The height `h` of each type of gauge, in metres. */
export const H_RANGES: Readonly<Record<GaugeType, Range>> = {
  upper_parts: { min: 0.1, max: 5 },
  lower_parts: { min: 0, max: PARTS_SEPARATION_HEIGHT },
};

/** The range of a coordinate of a gauge of the given type. */
export function rangeOf(type: GaugeType, coordinate: Coordinate): Range {
  return coordinate === 'b' ? B_RANGE : H_RANGES[type];
}

/** Is the value inside the range? A value that is not a number is in none. */
export function inRange(value: number, range: Range): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}
