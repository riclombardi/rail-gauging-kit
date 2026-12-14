// Ranges of the coordinates of a gauge (SPEC.md, section 6). They are fixed and depend on the type: the heights of the upper-parts gauges go from 0,1
// to 5 m (BE1 goes down to 0,1 m and overlaps with the lower-parts ones), those of the lower parts from 0 to 0,4 m, and those of the pantograph are
// greater than 4 m and smaller than 6,5 m; the widths of all go from 0 to 2 m. The ends of closed ranges are valid.
import type { Coordinate, GaugeType } from './model';

export interface Range {
  min: number;
  max: number;
  minIncluded: boolean;
  maxIncluded: boolean;
}

const closed = (min: number, max: number): Range => ({ min, max, minIncluded: true, maxIncluded: true });

/** The height that separates the lower parts (below) from the upper ones (above), in metres. */
export const PARTS_SEPARATION_HEIGHT = 0.4;

/** The width `b` of any gauge, in metres. */
export const B_RANGE: Range = closed(0, 2);

/** The height `h` of each type of gauge, in metres. */
export const H_RANGES: Readonly<Record<GaugeType, Range>> = {
  upper_parts: closed(0.1, 5),
  lower_parts: closed(0, PARTS_SEPARATION_HEIGHT),
  pantograph: { min: 4, max: 6.5, minIncluded: false, maxIncluded: false },
};

/** The range of a coordinate of a gauge of the given type. */
export function rangeOf(type: GaugeType, coordinate: Coordinate): Range {
  return coordinate === 'b' ? B_RANGE : H_RANGES[type];
}

/** Is the value inside the range? A value that is not a number is in none. */
export function inRange(value: number, range: Range): boolean {
  if (!Number.isFinite(value)) return false;
  const above = range.minIncluded ? value >= range.min : value > range.min;
  const below = range.maxIncluded ? value <= range.max : value < range.max;
  return above && below;
}
