import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { valorKh, valorS0, valorSaliente, valorSalienteVertical } from '../src/core/galibos/cinematica';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';
import { reglasEnCota, reglasEnCotas } from '../src/core/galibos/reglasEnCota';

const TEXTO = readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8');
const l = leerColeccionGalibos(TEXTO);
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;

const COTAS = [0.4, 1.17, 3.25, 3.5, 3.88, 4.08, 4.35];
const RADIOS = [150, 249.999, 250, 400, 1000, 5000];

describe('rules of a gauge at a height', () => {
  it('k_h and s0 are a number at that height: in GA, k_h is 0 below 3,25 m, grows up to 3,88 m and is 1 above, and s0 = 0,4 − 0,1·k_h', () => {
    const ga = galibo('partes_altas', 'GA');
    expect(reglasEnCota(ga, 3).kh).toBe(0);
    expect(reglasEnCota(ga, 3.565).kh).toBeCloseTo((3.565 - 3.25) / 0.63, 12);
    expect(reglasEnCota(ga, 4).kh).toBe(1);
    expect(reglasEnCota(ga, 3).s0).toBeCloseTo(0.4, 12);
    expect(reglasEnCota(ga, 4).s0).toBeCloseTo(0.3, 12);
  });

  it('a gauge without a k_h table has kh null and its s0 numeric', () => {
    const g1 = galibo('partes_altas', 'G1');
    const r = reglasEnCota(g1, 2);
    expect(r.kh).toBeNull();
    expect(r.s0).toBe(0.4);
    expect(r.cota).toBe(2);
  });

  it('the lateral and vertical projections give the same as calculating them with the gauge, at each height and radius', () => {
    for (const [tipo, nombre] of [['partes_altas', 'GA'], ['partes_altas', 'G1'], ['partes_altas', 'GB'], ['partes_bajas', 'GI3'], ['partes_bajas', 'GEI3']] as const) {
      const g = galibo(tipo, nombre);
      for (const h of COTAS.map((x) => (tipo === 'partes_bajas' ? x / 10 : x))) {
        const r = reglasEnCota(g, h);
        expect(r.kh).toBe(g.kh ? valorKh(g.kh, h) : null);
        expect(r.s0).toBe(valorS0(g.datos, g.kh, h));
        for (const radio of RADIOS) {
          for (const curva of ['interior', 'exterior'] as const) expect(r.lateral(curva, radio), `${nombre} ${curva} R=${radio} h=${h}`).toBe(valorSaliente(g.salientes, g.kh, curva, radio, h));
          for (const cual of ['inferior', 'superior'] as const) {
            const esperado = g.salientes_verticales ? valorSalienteVertical(g.salientes_verticales, cual, radio, h) : Number.NaN;
            expect(r.vertical(cual, radio)).toBe(esperado);
          }
        }
      }
    }
  });

  it('known values: in G1, the lateral projection is 3,75/R for R ≥ 250 and 50/R − 0,185 below; in GA, with k_h = 1, 3,75/R + 16,25/R', () => {
    expect(reglasEnCota(galibo('partes_altas', 'G1'), 3).lateral('interior', 1000)).toBeCloseTo(0.00375, 12);
    expect(reglasEnCota(galibo('partes_altas', 'G1'), 3).lateral('exterior', 200)).toBeCloseTo(0.075, 12);
    expect(reglasEnCota(galibo('partes_altas', 'GA'), 4).lateral('interior', 1000)).toBeCloseTo(0.02, 12);
    expect(reglasEnCota(galibo('partes_altas', 'GA'), 3).lateral('interior', 1000)).toBeCloseTo(0.00375, 12);
  });

  it('the lower vertical projection does not exceed the height, and the upper one does not limit it', () => {
    const r = reglasEnCota(galibo('partes_altas', 'G1'), 0.4);
    expect(r.vertical('inferior', 10)).toBe(0.4);
    expect(r.vertical('superior', 10)).toBeCloseTo(5, 12);
    expect(r.vertical('inferior', 1e6)).toBeCloseTo(0.00005, 12);
  });

  it('the lower parts only have the lower vertical projection: the upper one is NaN', () => {
    const r = reglasEnCota(galibo('partes_bajas', 'GI1'), 0.2);
    expect(Number.isNaN(r.vertical('superior', 1000))).toBe(true);
    expect(Number.isNaN(r.vertical('inferior', 1000))).toBe(false);
  });

  it('with infinite radius there is no projection by the curve', () => {
    const r = reglasEnCota(galibo('partes_altas', 'G1'), 3);
    expect(r.lateral('interior', Number.POSITIVE_INFINITY)).toBe(0);
    expect(r.vertical('inferior', Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('heights with a very small k_h', () => {
  it('in GB, at 3,25 m + 1e-9 (k_h in scientific notation) the projections are evaluated, without NaN', () => {
    const r = reglasEnCota(galibo('partes_altas', 'GB'), 3.25 + 1e-9);
    expect(r.kh).toBeGreaterThan(0);
    expect(r.kh).toBeLessThan(1e-6);
    for (const R of [150, 400, 5000]) {
      expect(Number.isNaN(r.lateral('interior', R))).toBe(false);
      expect(Number.isNaN(r.lateral('exterior', R))).toBe(false);
    }
  });
});

describe('rules in a vector of heights', () => {
  it('one entry per height and in its order, independent of each other, also with repeated heights or none', () => {
    const ga = galibo('partes_altas', 'GA');
    const reglas = reglasEnCotas(ga, COTAS);
    expect(reglas.map((r) => r.cota)).toEqual(COTAS);
    expect(reglas[0]!.kh).toBe(0);
    expect(reglas[4]!.kh).toBe(1);
    expect(reglasEnCotas(ga, [])).toEqual([]);
    expect(reglasEnCotas(ga, [3.5, 3.5]).map((r) => r.kh)).toEqual([reglas[3]!.kh, reglas[3]!.kh]);
  });

  it('with the heights of the gauge vertices, and the axis point at the height of its last point, one row per point comes out', () => {
    const g1 = galibo('partes_altas', 'G1');
    const cotas = [...g1.puntos.map((p) => p.h), g1.puntos.at(-1)!.h];
    expect(reglasEnCotas(g1, cotas)).toHaveLength(g1.puntos.length + 1);
  });
});
