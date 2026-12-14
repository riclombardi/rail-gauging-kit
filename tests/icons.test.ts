import { describe, expect, it } from 'vitest';
import { gearOutline } from '../src/web/sections/icons';

describe('settings icon', () => {
  it('the wheel has one trapezoid per tooth and a central hole, inside the 24 × 24 box', () => {
    const d = gearOutline(8);
    expect(d.match(/L/g)).toHaveLength(8 * 3);
    expect(d.match(/Z/g)).toHaveLength(2);
    const coordinates = [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
    expect(Math.min(...coordinates)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...coordinates)).toBeLessThanOrEqual(24);
  });
});
