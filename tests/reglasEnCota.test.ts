import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { valorKh, valorS0, valorSaliente, valorSalienteVertical } from '../src/core/galibos/cinematica';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';
import { reglasEnCota, reglasEnCotas } from '../src/core/galibos/reglasEnCota';

const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');
const l = leerColeccionGalibos(TEXTO);
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;

const COTAS = [0.4, 1.17, 3.25, 3.5, 3.88, 4.08, 4.35];
const RADIOS = [150, 249.999, 250, 400, 1000, 5000];

describe('reglas de un gálibo en una cota', () => {
  it('k_h y s0 son un número a esa altura: en GA, k_h es 0 por debajo de 3,25 m, crece hasta 3,88 m y es 1 por encima, y s0 = 0,4 − 0,1·k_h', () => {
    const ga = galibo('partes_altas', 'GA');
    expect(reglasEnCota(ga, 3).kh).toBe(0);
    expect(reglasEnCota(ga, 3.565).kh).toBeCloseTo((3.565 - 3.25) / 0.63, 12);
    expect(reglasEnCota(ga, 4).kh).toBe(1);
    expect(reglasEnCota(ga, 3).s0).toBeCloseTo(0.4, 12);
    expect(reglasEnCota(ga, 4).s0).toBeCloseTo(0.3, 12);
  });

  it('un gálibo sin tabla de k_h tiene kh null y su s0 numérico', () => {
    const g1 = galibo('partes_altas', 'G1');
    const r = reglasEnCota(g1, 2);
    expect(r.kh).toBeNull();
    expect(r.s0).toBe(0.4);
    expect(r.cota).toBe(2);
  });

  it('los salientes laterales y verticales dan lo mismo que calcularlos con el gálibo, a cada cota y radio', () => {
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

  it('valores conocidos: en G1, el saliente lateral es 3,75/R para R ≥ 250 y 50/R − 0,185 por debajo; en GA, con k_h = 1, 3,75/R + 16,25/R', () => {
    expect(reglasEnCota(galibo('partes_altas', 'G1'), 3).lateral('interior', 1000)).toBeCloseTo(0.00375, 12);
    expect(reglasEnCota(galibo('partes_altas', 'G1'), 3).lateral('exterior', 200)).toBeCloseTo(0.075, 12);
    expect(reglasEnCota(galibo('partes_altas', 'GA'), 4).lateral('interior', 1000)).toBeCloseTo(0.02, 12);
    expect(reglasEnCota(galibo('partes_altas', 'GA'), 3).lateral('interior', 1000)).toBeCloseTo(0.00375, 12);
  });

  it('el saliente vertical inferior no pasa de la cota, y el superior no lo limita', () => {
    const r = reglasEnCota(galibo('partes_altas', 'G1'), 0.4);
    expect(r.vertical('inferior', 10)).toBe(0.4);
    expect(r.vertical('superior', 10)).toBeCloseTo(5, 12);
    expect(r.vertical('inferior', 1e6)).toBeCloseTo(0.00005, 12);
  });

  it('las partes bajas solo tienen el saliente vertical inferior: el superior es NaN', () => {
    const r = reglasEnCota(galibo('partes_bajas', 'GI1'), 0.2);
    expect(Number.isNaN(r.vertical('superior', 1000))).toBe(true);
    expect(Number.isNaN(r.vertical('inferior', 1000))).toBe(false);
  });

  it('con radio infinito no hay saliente por la curva', () => {
    const r = reglasEnCota(galibo('partes_altas', 'G1'), 3);
    expect(r.lateral('interior', Number.POSITIVE_INFINITY)).toBe(0);
    expect(r.vertical('inferior', Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('cotas con k_h muy pequeño', () => {
  it('a una altura casi en el límite de una horquilla de k_h, k_h es un número minúsculo y el saliente se calcula igual que sin sustituir', () => {
    const gb = galibo('partes_altas', 'GB');
    for (const h of [3.25 + 1e-9, 3.2500000000000004, 3.25 + 1e-12, 4.11 - 1e-12]) {
      const r = reglasEnCota(gb, h);
      expect(r.kh).toBeGreaterThan(0);
      for (const fila of r.salientes.filas) for (const formula of [fila.interior, fila.exterior]) expect(String(formula), `h=${h}`).not.toContain('kh');
      for (const radio of [150, 300, 1000]) {
        for (const curva of ['interior', 'exterior'] as const) expect(r.lateral(curva, radio), `h=${h} ${curva} R=${radio}`).toBe(valorSaliente(gb.salientes, gb.kh, curva, radio, h));
      }
    }
  });
});

describe('reglas en un vector de cotas', () => {
  it('una entrada por cota y en su orden, independientes entre sí, también con cotas repetidas o sin ninguna', () => {
    const ga = galibo('partes_altas', 'GA');
    const reglas = reglasEnCotas(ga, COTAS);
    expect(reglas.map((r) => r.cota)).toEqual(COTAS);
    expect(reglas[0]!.kh).toBe(0);
    expect(reglas[4]!.kh).toBe(1);
    expect(reglasEnCotas(ga, [])).toEqual([]);
    expect(reglasEnCotas(ga, [3.5, 3.5]).map((r) => r.kh)).toEqual([reglas[3]!.kh, reglas[3]!.kh]);
  });

  it('con las cotas de los vértices del gálibo, y el punto del eje a la altura de su último punto, sale una fila por punto', () => {
    const g1 = galibo('partes_altas', 'G1');
    const cotas = [...g1.puntos.map((p) => p.h), g1.puntos.at(-1)!.h];
    expect(reglasEnCotas(g1, cotas)).toHaveLength(g1.puntos.length + 1);
  });
});
