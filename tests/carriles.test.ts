import { describe, expect, it } from 'vitest';
import { carrilesDeAyuda, type Segmento } from '../src/web/infraestructura/carriles';

const CASOS = [null, 'derecha', 'izquierda'] as const;
const centro = (s: Segmento) => (s.desde.x + s.hasta.x) / 2;
const espejo = (s: Segmento): Segmento => ({ ...s, desde: { x: -s.desde.x, h: s.desde.h }, hasta: { x: -s.hasta.x, h: s.hasta.h } });
/** Los tramos de un carril, el izquierdo (los primeros) o el derecho (los últimos). */
const tramos = (lado: 'izquierdo' | 'derecho', segmentos: readonly Segmento[]) => (lado === 'izquierdo' ? segmentos.slice(0, segmentos.length / 2) : segmentos.slice(segmentos.length / 2));

describe('carriles de ayuda del dibujo de infraestructura', () => {
  it('las traviesas son rigurosamente horizontales: sus dos extremos están exactamente a la misma altura, en una recta y en las dos curvas', () => {
    for (const lado of CASOS) {
      const { traviesas } = carrilesDeAyuda(lado);
      expect(traviesas.length).toBeGreaterThan(5);
      for (const t of traviesas) expect(t.desde.h).toBe(t.hasta.h);
    }
  });

  it('la figura de una curva es siempre la misma: no depende del radio, porque la función no recibe más que el lado del interior', () => {
    expect(carrilesDeAyuda.length).toBe(1);
    expect(carrilesDeAyuda('derecha')).toEqual(carrilesDeAyuda('derecha'));
  });

  it('en una recta, todo es simétrico respecto del eje: las traviesas están centradas y los carriles son el espejo uno del otro', () => {
    const { carriles, traviesas } = carrilesDeAyuda(null);
    for (const t of traviesas) expect(centro(t)).toBeCloseTo(0, 12);
    expect(tramos('derecho', carriles)).toEqual(tramos('izquierdo', carriles).map(espejo));
  });

  it('en una recta, los carriles convergen hacia arriba y las traviesas se acortan y se juntan', () => {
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
      if (i > 1) expect(alturas[i]! - alturas[i - 1]!).toBeLessThan(alturas[i - 1]! - alturas[i - 2]!); // cada vez más juntas
    }
  });

  it('el grosor de los carriles y de las traviesas disminuye con la distancia', () => {
    const { carriles, traviesas } = carrilesDeAyuda(null);
    const izq = tramos('izquierdo', carriles);
    expect(izq[0]!.grosor).toBeGreaterThan(izq.at(-1)!.grosor);
    expect(traviesas[0]!.grosor).toBeGreaterThan(traviesas.at(-1)!.grosor);
    expect(traviesas[0]!.opacidad).toBeGreaterThan(traviesas.at(-1)!.opacidad);
  });

  it('en una curva a la derecha, las traviesas se desplazan hacia la derecha cuanto más lejos están, y la primera casi no se mueve respecto de la recta', () => {
    const recta = carrilesDeAyuda(null).traviesas;
    const curva = carrilesDeAyuda('derecha').traviesas;
    const desplazamientos = curva.map((t, i) => centro(t) - centro(recta[i]!));
    expect(desplazamientos[0]!).toBeGreaterThanOrEqual(0);
    expect(desplazamientos[0]!).toBeLessThan(0.02);
    for (let i = 1; i < desplazamientos.length; i++) expect(desplazamientos[i]!).toBeGreaterThan(desplazamientos[i - 1]!);
    expect(desplazamientos.at(-1)!).toBeGreaterThan(0.3);
  });

  it('en una curva a la derecha, los carriles también se doblan a la derecha, y el izquierdo llega a cruzar el eje', () => {
    const { carriles } = carrilesDeAyuda('derecha');
    const izq = tramos('izquierdo', carriles);
    const der = tramos('derecho', carriles);
    expect(izq.at(-1)!.hasta.x).toBeGreaterThan(0);
    expect(der.at(-1)!.hasta.x).toBeGreaterThan(0);
    // empiezan igual que en la recta
    expect(izq[0]!.desde.x).toBeCloseTo(-0.78, 12);
    expect(der[0]!.desde.x).toBeCloseTo(0.78, 12);
  });

  it('en una curva a la izquierda, el espejo exacto de la de la derecha', () => {
    const der = carrilesDeAyuda('derecha');
    const izq = carrilesDeAyuda('izquierda');
    expect(izq.carriles).toEqual(der.carriles.map(espejo));
    expect(izq.traviesas).toEqual(der.traviesas.map(espejo));
  });

  it('todo queda en la zona baja del dibujo: del plano de rodadura a menos de 0,6 m', () => {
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
