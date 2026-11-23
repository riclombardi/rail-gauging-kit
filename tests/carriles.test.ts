import { describe, expect, it } from 'vitest';
import { carrilesDeAyuda } from '../src/web/infraestructura/carriles';

describe('carriles de ayuda del dibujo de infraestructura', () => {
  it('en una recta, dos rectas simétricas respecto del eje que convergen hacia arriba', () => {
    const { izquierdo, derecho } = carrilesDeAyuda(null);
    expect(izquierdo).toHaveLength(2);
    expect(derecho).toHaveLength(2);
    expect(derecho).toEqual(izquierdo.map((p) => ({ x: -p.x, h: p.h })));
    expect(Math.abs(izquierdo[1]!.x)).toBeLessThan(Math.abs(izquierdo[0]!.x)); // más juntos arriba
    expect(izquierdo[1]!.h).toBeGreaterThan(izquierdo[0]!.h);
  });

  it('en una curva a la derecha, dos curvas de Bézier que se doblan hacia la derecha, el lado del interior', () => {
    const { izquierdo, derecho } = carrilesDeAyuda('derecha');
    expect(izquierdo).toHaveLength(4);
    expect(derecho).toHaveLength(4);
    expect(izquierdo.at(-1)!.x).toBeGreaterThan(izquierdo[0]!.x);
    expect(derecho.at(-1)!.x).toBeGreaterThan(derecho[0]!.x);
    // empiezan a la misma distancia del eje a cada lado
    expect(izquierdo[0]!.x).toBe(-derecho[0]!.x);
  });

  it('en una curva a la izquierda, el espejo de la de la derecha', () => {
    const der = carrilesDeAyuda('derecha');
    const izq = carrilesDeAyuda('izquierda');
    expect(izq.izquierdo).toEqual(der.derecho.map((p) => ({ x: -p.x, h: p.h })));
    expect(izq.derecho).toEqual(der.izquierdo.map((p) => ({ x: -p.x, h: p.h })));
    expect(izq.izquierdo.at(-1)!.x).toBeLessThan(izq.izquierdo[0]!.x); // se doblan hacia la izquierda
  });

  it('los carriles quedan en la zona baja del dibujo: entre el plano de rodadura y algo más de medio metro', () => {
    for (const lado of [null, 'derecha', 'izquierda'] as const) {
      const { izquierdo, derecho } = carrilesDeAyuda(lado);
      for (const p of [...izquierdo, ...derecho]) {
        expect(p.h).toBeGreaterThanOrEqual(0);
        expect(p.h).toBeLessThanOrEqual(0.6);
      }
    }
  });
});
