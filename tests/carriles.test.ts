import { describe, expect, it } from 'vitest';
import { carrilesDeAyuda, type Segmento } from '../src/web/infraestructura/carriles';

const CASOS = [null, 'derecha', 'izquierda'] as const;
const centro = (s: Segmento) => (s.desde.x + s.hasta.x) / 2;
const espejo = (s: Segmento): Segmento => ({ ...s, desde: { x: -s.desde.x, h: s.desde.h }, hasta: { x: -s.hasta.x, h: s.hasta.h } });
/** The segments of a rail, the left one (the first ones) or the right one (the last ones). */
const tramos = (lado: 'izquierdo' | 'derecho', segmentos: readonly Segmento[]) => (lado === 'izquierdo' ? segmentos.slice(0, segmentos.length / 2) : segmentos.slice(segmentos.length / 2));

describe('helper rails of the infrastructure drawing', () => {
  it('the sleepers are strictly horizontal: their two ends are exactly at the same height, on a straight and in the two curves', () => {
    for (const lado of CASOS) {
      const { traviesas } = carrilesDeAyuda(lado);
      expect(traviesas.length).toBeGreaterThan(5);
      for (const t of traviesas) expect(t.desde.h).toBe(t.hasta.h);
    }
  });

  it('the figure of a curve is always the same: it does not depend on the radius, because the function receives nothing but the side of the inside', () => {
    expect(carrilesDeAyuda.length).toBe(1);
    expect(carrilesDeAyuda('derecha')).toEqual(carrilesDeAyuda('derecha'));
  });

  it('on a straight, everything is symmetric about the axis: the sleepers are centred and the rails are mirror images of each other', () => {
    const { carriles, traviesas } = carrilesDeAyuda(null);
    for (const t of traviesas) expect(centro(t)).toBeCloseTo(0, 12);
    expect(tramos('derecho', carriles)).toEqual(tramos('izquierdo', carriles).map(espejo));
  });

  it('on a straight, the rails converge upwards and the sleepers shorten and come closer together', () => {
    const { carriles, traviesas } = carrilesDeAyuda(null);
    const izq = tramos('izquierdo', carriles);
    expect(izq[0]!.desde.x).toBeCloseTo(-0.78, 12);
    expect(izq[0]!.desde.h).toBeCloseTo(0.06, 12);
    expect(Math.abs(izq.at(-1)!.hasta.x)).toBeLessThan(Math.abs(izq[0]!.desde.x) / 3);
    const largos = traviesas.map((t) => t.hasta.x - t.desde.x);
    const alturas = traviesas.map((t) => t.desde.h);
    for (let i = 1; i < traviesas.length; i++) {
      expect(largos[i]!).toBeLessThan(largos[i - 1]!);
      expect(alturas[i]!).toBeGreaterThan(alturas[i - 1]!);
      if (i > 1) expect(alturas[i]! - alturas[i - 1]!).toBeLessThan(alturas[i - 1]! - alturas[i - 2]!); // increasingly close together
    }
  });

  it('the thickness of the rails and of the sleepers decreases with distance', () => {
    const { carriles, traviesas } = carrilesDeAyuda(null);
    const izq = tramos('izquierdo', carriles);
    expect(izq[0]!.grosor).toBeGreaterThan(izq.at(-1)!.grosor);
    expect(traviesas[0]!.grosor).toBeGreaterThan(traviesas.at(-1)!.grosor);
    expect(traviesas[0]!.opacidad).toBeGreaterThan(traviesas.at(-1)!.opacidad);
  });

  it('in a curve to the right, the sleepers shift to the right the farther away they are, and the first one hardly moves with respect to the straight', () => {
    const recta = carrilesDeAyuda(null).traviesas;
    const curva = carrilesDeAyuda('derecha').traviesas;
    const desplazamientos = curva.map((t, i) => centro(t) - centro(recta[i]!));
    expect(desplazamientos[0]!).toBeGreaterThanOrEqual(0);
    expect(desplazamientos[0]!).toBeLessThan(0.02);
    for (let i = 1; i < desplazamientos.length; i++) expect(desplazamientos[i]!).toBeGreaterThan(desplazamientos[i - 1]!);
    expect(desplazamientos.at(-1)!).toBeGreaterThan(0.3);
  });

  it('in a curve to the right, the rails also bend to the right, and the left one ends up crossing the axis', () => {
    const { carriles } = carrilesDeAyuda('derecha');
    const izq = tramos('izquierdo', carriles);
    const der = tramos('derecho', carriles);
    expect(izq.at(-1)!.hasta.x).toBeGreaterThan(0);
    expect(der.at(-1)!.hasta.x).toBeGreaterThan(0);
    // they start the same as on the straight
    expect(izq[0]!.desde.x).toBeCloseTo(-0.78, 12);
    expect(der[0]!.desde.x).toBeCloseTo(0.78, 12);
  });

  it('in a curve to the left, the exact mirror image of that to the right', () => {
    const der = carrilesDeAyuda('derecha');
    const izq = carrilesDeAyuda('izquierda');
    expect(izq.carriles).toEqual(der.carriles.map(espejo));
    expect(izq.traviesas).toEqual(der.traviesas.map(espejo));
  });

  it('everything stays in the lower zone of the drawing: from the running table to under 0,6 m', () => {
    for (const lado of CASOS) {
      const { carriles, traviesas } = carrilesDeAyuda(lado);
      for (const s of [...carriles, ...traviesas]) {
        for (const p of [s.desde, s.hasta]) {
          expect(p.h).toBeGreaterThanOrEqual(0);
          expect(p.h).toBeLessThan(0.6);
        }
      }
    }
  });
});
