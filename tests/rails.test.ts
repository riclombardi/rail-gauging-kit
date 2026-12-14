import { describe, expect, it } from 'vitest';
import { helperRails, type Segment } from '../src/web/infrastructure/rails';

const CASES = [null, 'right', 'left'] as const;
const center = (s: Segment) => (s.from.x + s.upTo.x) / 2;
const mirror = (s: Segment): Segment => ({ ...s, from: { x: -s.from.x, h: s.from.h }, upTo: { x: -s.upTo.x, h: s.upTo.h } });
/** The segments of a rail, the left one (the first ones) or the right one (the last ones). */
const segments = (side: 'left' | 'right', pieces: readonly Segment[]) => (side === 'left' ? pieces.slice(0, pieces.length / 2) : pieces.slice(pieces.length / 2));

describe('helper rails of the infrastructure drawing', () => {
  it('the sleepers are strictly horizontal: their two ends are exactly at the same height, on a straight and in the two curves', () => {
    for (const side of CASES) {
      const { sleepers } = helperRails(side);
      expect(sleepers.length).toBeGreaterThan(5);
      for (const t of sleepers) expect(t.from.h).toBe(t.upTo.h);
    }
  });

  it('the figure of a curve is always the same: it does not depend on the radius, because the function receives nothing but the side of the inside', () => {
    expect(helperRails.length).toBe(1);
    expect(helperRails('right')).toEqual(helperRails('right'));
  });

  it('on a straight, everything is symmetric about the axis: the sleepers are centred and the rails are mirror images of each other', () => {
    const { rails, sleepers } = helperRails(null);
    for (const t of sleepers) expect(center(t)).toBeCloseTo(0, 12);
    expect(segments('right', rails)).toEqual(segments('left', rails).map(mirror));
  });

  it('on a straight, the rails converge upwards and the sleepers shorten and come closer together', () => {
    const { rails, sleepers } = helperRails(null);
    const left = segments('left', rails);
    expect(left[0]!.from.x).toBeCloseTo(-0.78, 12);
    expect(left[0]!.from.h).toBeCloseTo(0.06, 12);
    expect(Math.abs(left.at(-1)!.upTo.x)).toBeLessThan(Math.abs(left[0]!.from.x) / 3);
    const long = sleepers.map((t) => t.upTo.x - t.from.x);
    const heights = sleepers.map((t) => t.from.h);
    for (let i = 1; i < sleepers.length; i++) {
      expect(long[i]!).toBeLessThan(long[i - 1]!);
      expect(heights[i]!).toBeGreaterThan(heights[i - 1]!);
      if (i > 1) expect(heights[i]! - heights[i - 1]!).toBeLessThan(heights[i - 1]! - heights[i - 2]!); // increasingly close together
    }
  });

  it('the thickness of the rails and of the sleepers decreases with distance', () => {
    const { rails, sleepers } = helperRails(null);
    const left = segments('left', rails);
    expect(left[0]!.thickness).toBeGreaterThan(left.at(-1)!.thickness);
    expect(sleepers[0]!.thickness).toBeGreaterThan(sleepers.at(-1)!.thickness);
    expect(sleepers[0]!.opacity).toBeGreaterThan(sleepers.at(-1)!.opacity);
  });

  it('in a curve to the right, the sleepers shift to the right the farther away they are, and the first one hardly moves with respect to the straight', () => {
    const straight = helperRails(null).sleepers;
    const curve = helperRails('right').sleepers;
    const displacements = curve.map((t, i) => center(t) - center(straight[i]!));
    expect(displacements[0]!).toBeGreaterThanOrEqual(0);
    expect(displacements[0]!).toBeLessThan(0.02);
    for (let i = 1; i < displacements.length; i++) expect(displacements[i]!).toBeGreaterThan(displacements[i - 1]!);
    expect(displacements.at(-1)!).toBeGreaterThan(0.3);
  });

  it('in a curve to the right, the rails also bend to the right, and the left one ends up crossing the axis', () => {
    const { rails } = helperRails('right');
    const left = segments('left', rails);
    const der = segments('right', rails);
    expect(left.at(-1)!.upTo.x).toBeGreaterThan(0);
    expect(der.at(-1)!.upTo.x).toBeGreaterThan(0);
    // they start the same as on the straight
    expect(left[0]!.from.x).toBeCloseTo(-0.78, 12);
    expect(der[0]!.from.x).toBeCloseTo(0.78, 12);
  });

  it('in a curve to the left, the exact mirror image of that to the right', () => {
    const der = helperRails('right');
    const left = helperRails('left');
    expect(left.rails).toEqual(der.rails.map(mirror));
    expect(left.sleepers).toEqual(der.sleepers.map(mirror));
  });

  it('everything stays in the lower zone of the drawing: from the running table to under 0,6 m', () => {
    for (const side of CASES) {
      const { rails, sleepers } = helperRails(side);
      for (const s of [...rails, ...sleepers]) {
        for (const p of [s.from, s.upTo]) {
          expect(p.h).toBeGreaterThanOrEqual(0);
          expect(p.h).toBeLessThan(0.6);
        }
      }
    }
  });
});
