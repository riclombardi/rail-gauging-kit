// The helper rails drawn at the back of the infrastructure gauge (SPEC.md, section 6): an ornament that does not represent the real geometry of the
// track. It is a track seen in perspective, with its sleepers, to see at a glance whether the section is a straight or a curve and on which side the
// inside lies. The rails and the sleepers move away upwards and converge towards a vanishing point; in a curve to the right, besides, everything
// shifts to the right the farther away it is. The figure of a curve is always the same, whatever the radius. The sleepers are strictly horizontal.
// Everything is (b, h) points in metres, without DOM. Pure functions.
import type { PlanePoint } from '../../core/gauges/geometry';
import type { InsideSide } from '../../core/infrastructure/input';

/** A straight piece of a stroke: its ends, its thickness in screen pixels and its opacity. */
export interface Segment {
  readonly from: PlanePoint;
  readonly upTo: PlanePoint;
  readonly thickness: number;
  readonly opacity: number;
}

export interface Rails {
  /** The two rails, each in pieces whose thickness decreases with distance. */
  readonly rails: readonly Segment[];
  /** The sleepers: each one joins its two ends at the same height. */
  readonly sleepers: readonly Segment[];
}

// The drawn track, in metres of an invented space: the first sleeper at 3 m from the observer and the last at 13,7 m.
const Z_NEAR = 3;
const Z_FAR = 13.7;
const HALF_TRACK = 0.75;
const SLEEPER_SPACING = 1;
const SLEEPER_HALF_LENGTH = 1.15;
// What is seen in the drawing: the rails start at 0,06 m height and 0,78 m from the axis, and end at 0,58 m.
const BASE = 0.06;
const BASE_HALF_WIDTH = 0.78;
const FINAL_HEIGHT = 0.58;
/** The horizon, at the height that makes the last point reach `FINAL_HEIGHT`. */
const HORIZON = (FINAL_HEIGHT - (BASE * Z_NEAR) / Z_FAR) / (1 - Z_NEAR / Z_FAR);
const LATERAL_SCALE = BASE_HALF_WIDTH / HALF_TRACK;
// The turn of a curve: an arc of 80 m radius, plus an extra shift towards the inside that grows with the square of the distance and is 0 at the first
// sleeper.
const ORNAMENT_RADIUS = 80;
const FINAL_SHIFT = 0.22;
const SEGMENTS_PER_RAIL = 40;
// Thickness (px) and opacity of the nearest and the farthest.
const RAIL_THICKNESS = { near: 6.5, far: 1.6 };
const SLEEPER_THICKNESS = { near: 4, far: 0.8 };
const RAIL_OPACITY = 0.85;
const SLEEPER_OPACITY = 0.75;

/** Which part of the way between the first sleeper (0) and the last (1) is the distance z. */
const advance = (z: number): number => (z - Z_NEAR) / (Z_FAR - Z_NEAR);
const between = (near: number, far: number, t: number): number => near + (far - near) * t;

/** A point of the track, at a distance z and with a lateral position x with respect to the axis, seen in perspective; in a curve, shifted to the right. */
function toPerspective(x: number, z: number, curve: boolean): PlanePoint {
  const axis = curve ? (z * z - Z_NEAR * Z_NEAR) / (2 * ORNAMENT_RADIUS) : 0;
  const shift = curve ? FINAL_SHIFT * advance(z) ** 2 : 0;
  return { x: (LATERAL_SCALE * (x + axis) * Z_NEAR) / z + shift, h: HORIZON - ((HORIZON - BASE) * Z_NEAR) / z };
}

/** The rails and sleepers of a straight track or a curve to the right. */
function trackInPerspective(curve: boolean): Rails {
  const rails: Segment[] = [];
  for (const side of [-1, 1]) {
    const points = Array.from({ length: SEGMENTS_PER_RAIL + 1 }, (_, i) => toPerspective(side * HALF_TRACK, between(Z_NEAR, Z_FAR, i / SEGMENTS_PER_RAIL), curve));
    for (let i = 0; i < SEGMENTS_PER_RAIL; i++) {
      rails.push({ from: points[i]!, upTo: points[i + 1]!, thickness: between(RAIL_THICKNESS.near, RAIL_THICKNESS.far, i / SEGMENTS_PER_RAIL), opacity: RAIL_OPACITY });
    }
  }
  const sleepers: Segment[] = [];
  for (let z = Z_NEAR + 0.4; z < Z_FAR; z += SLEEPER_SPACING) {
    const a = toPerspective(-SLEEPER_HALF_LENGTH, z, curve);
    const b = toPerspective(SLEEPER_HALF_LENGTH, z, curve);
    const t = advance(z);
    // the two ends of a sleeper have the same z and therefore the same height: it is strictly horizontal
    sleepers.push({ from: a, upTo: { x: b.x, h: a.h }, thickness: between(SLEEPER_THICKNESS.near, SLEEPER_THICKNESS.far, t), opacity: SLEEPER_OPACITY * (1 - 0.6 * t) });
  }
  return { rails, sleepers };
}

const mirror = (s: Segment): Segment => ({ ...s, from: { x: -s.from.x, h: s.from.h }, upTo: { x: -s.upTo.x, h: s.upTo.h } });

/** The helper track. On a straight (`inside` null), symmetric. In a curve, bent towards the inside, and always with the same figure: it does not depend on the radius. */
export function helperRails(inside: InsideSide | null): Rails {
  const via = trackInPerspective(inside !== null);
  return inside === 'left' ? { rails: via.rails.map(mirror), sleepers: via.sleepers.map(mirror) } : via;
}
