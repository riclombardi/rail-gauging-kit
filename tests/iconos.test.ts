import { describe, expect, it } from 'vitest';
import { contornoEngranaje } from '../src/web/secciones/iconos';

describe('icono de configuración', () => {
  it('la rueda tiene un trapecio por diente y un agujero central, dentro de la caja de 24 × 24', () => {
    const d = contornoEngranaje(8);
    expect(d.match(/L/g)).toHaveLength(8 * 3);
    expect(d.match(/Z/g)).toHaveLength(2);
    const coordenadas = [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
    expect(Math.min(...coordenadas)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...coordenadas)).toBeLessThanOrEqual(24);
  });
});
