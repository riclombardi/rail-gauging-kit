import { describe, expect, it } from 'vitest';
import { contornoEngranaje } from '../src/web/secciones/iconos';

describe('settings icon', () => {
  it('the wheel has one trapezoid per tooth and a central hole, inside the 24 × 24 box', () => {
    const d = contornoEngranaje(8);
    expect(d.match(/L/g)).toHaveLength(8 * 3);
    expect(d.match(/Z/g)).toHaveLength(2);
    const coordenadas = [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
    expect(Math.min(...coordenadas)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...coordenadas)).toBeLessThanOrEqual(24);
  });
});
