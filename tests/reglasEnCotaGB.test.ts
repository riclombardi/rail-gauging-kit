import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compilarFormula } from '../src/core/formula';
import { valorSaliente, valorSalienteVertical } from '../src/core/galibos/cinematica';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { puntosCompletos } from '../src/core/galibos/reglas';
import { reglasEnCotas } from '../src/core/galibos/reglasEnCota';
import { resolverGalibo } from '../src/core/galibos/resuelto';

// Las reglas asociadas de GB resueltas en las cotas de los puntos de su contorno de referencia (un punto, una fila) y en 3,50 y 3,70 m.
// GB toma de GA sus datos básicos y sus salientes laterales, de G1 sus salientes verticales, y tiene su propia tabla de k_h.
const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');
const lectura = leerColeccionGalibos(TEXTO);
if (!lectura.ok) throw new Error(JSON.stringify(lectura.errores));
const coleccion = lectura.coleccion;
const gb = resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === 'partes_altas' && g.nombre === 'GB'))!;

/** Los puntos del contorno: los seis guardados y el punto del eje, que se deduce (último de la tabla). */
const PUNTOS = puntosCompletos(gb.puntos, gb.tipo);
const COTAS = [...PUNTOS.map((p) => p.h), 3.5, 3.7];
const reglas = reglasEnCotas(gb, COTAS);

/** Cada fila: el punto (o las cotas añadidas) con k_h, s0 y las fórmulas de los salientes en esa cota, que solo llevan el radio. */
const filas = reglas.map((r, k) => ({
  punto: k < PUNTOS.length ? k + 1 : null,
  b: PUNTOS[k]?.b ?? null,
  h: r.cota,
  kh: r.kh,
  s0: r.s0,
  lateralDeRadioMenor: r.salientes.filas[0],
  lateralDeRadioMayor: r.salientes.filas[1],
  vertical: r.salientes_verticales,
}));

describe('reglas de GB en las cotas de su contorno de referencia y en 3,50 y 3,70 m', () => {
  it('los puntos del contorno son los seis guardados más el punto del eje, a la altura del PT; las cotas añadidas van detrás', () => {
    expect(PUNTOS).toEqual([
      { b: 1.62, h: 0.4 }, { b: 1.62, h: 1.17 }, { b: 1.645, h: 1.17 }, { b: 1.645, h: 3.25 }, { b: 1.36, h: 4.11 }, { b: 0.545, h: 4.35 }, { b: 0, h: 4.35 },
    ]);
    expect(COTAS).toEqual([0.4, 1.17, 1.17, 3.25, 4.11, 4.35, 4.35, 3.5, 3.7]);
    expect(filas).toHaveLength(9);
  });

  it('los datos básicos son los de GA y no dependen de la cota: solo s0 lleva k_h', () => {
    expect(gb.datos).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: '0.4-0.1*kh', eta0r: 1, Dmax: 0.2, Imax: 0.2, Ic: 0.18, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
  });

  it('k_h y s0 a cada cota: k_h es 0 hasta 3,25 m, (h − 3,25)/0,86 hasta 4,11 m y 1 desde ahí, y s0 = 0,4 − 0,1·k_h', () => {
    expect(filas.map((f) => [f.h, f.kh])).toEqual([
      [0.4, 0], [1.17, 0], [1.17, 0], [3.25, 0], [4.11, 1], [4.35, 1], [4.35, 1], [3.5, 0.29069767441860467], [3.7, 0.5232558139534886],
    ]);
    expect(filas[7]!.kh).toBeCloseTo(0.25 / 0.86, 12);
    expect(filas[8]!.kh).toBeCloseTo(0.45 / 0.86, 12);
    for (const f of filas) expect(f.s0).toBeCloseTo(0.4 - 0.1 * f.kh!, 12);
  });

  it('las fórmulas de los salientes laterales a cada cota, con k_h ya sustituido y lo que no hace nada ya quitado (con k_h = 0 son las de la norma sin k_h)', () => {
    const sinKh = { lateralDeRadioMenor: { interior: '50/R-0.185', exterior: '60/R-0.225' }, lateralDeRadioMayor: { interior: '3.75/R', exterior: '3.75/R' } };
    const conKh1 = { lateralDeRadioMenor: { interior: '50/R-0.185+0.065', exterior: '60/R-0.225+(0.105-10/R)' }, lateralDeRadioMayor: { interior: '3.75/R+16.25/R', exterior: '3.75/R+16.25/R' } };
    expect(filas.map(({ h, lateralDeRadioMenor, lateralDeRadioMayor }) => ({ h, lateralDeRadioMenor, lateralDeRadioMayor }))).toEqual([
      { h: 0.4, ...sinKh }, { h: 1.17, ...sinKh }, { h: 1.17, ...sinKh }, { h: 3.25, ...sinKh },
      { h: 4.11, ...conKh1 }, { h: 4.35, ...conKh1 }, { h: 4.35, ...conKh1 },
      { h: 3.5, lateralDeRadioMenor: { interior: '50/R-0.185+0.018895348837209305', exterior: '60/R-0.225+0.29069767441860467*(0.105-10/R)' }, lateralDeRadioMayor: { interior: '3.75/R+4.723837209302326/R', exterior: '3.75/R+4.723837209302326/R' } },
      { h: 3.7, lateralDeRadioMenor: { interior: '50/R-0.185+0.03401162790697676', exterior: '60/R-0.225+0.5232558139534886*(0.105-10/R)' }, lateralDeRadioMayor: { interior: '3.75/R+8.50290697674419/R', exterior: '3.75/R+8.50290697674419/R' } },
    ]);
    expect(reglas.every((r) => r.salientes.limites.length === 1 && r.salientes.limites[0] === 250)).toBe(true); // la horquilla es de R, no de la cota
  });

  it('las fórmulas de los salientes verticales a cada cota, con h_CR ya sustituida: el inferior lleva el mínimo con la cota y el superior no cambia', () => {
    expect(filas.map((f) => [f.h, f.vertical])).toEqual(COTAS.map((h) => [h, { inferior: `min(${h};50/Rv)`, superior: '50/Rv' }]));
  });

  it('en ninguna fórmula aparece k_h ni h_CR: en los salientes laterales solo queda R, y en los verticales solo Rv', () => {
    const variables = (texto: unknown) => {
      if (typeof texto === 'number') return [];
      const c = compilarFormula(texto as string, ['R', 'Rv', 'kh', 'hCR']);
      if (!c.ok) throw new Error(`no se lee: ${String(texto)}`);
      return [...c.variables];
    };
    for (const f of filas) {
      for (const fila of [f.lateralDeRadioMenor!, f.lateralDeRadioMayor!]) for (const texto of [fila.interior, fila.exterior]) expect(variables(texto).filter((v) => v !== 'R'), `${f.h} ${String(texto)}`).toEqual([]);
      for (const texto of [f.vertical!.inferior, f.vertical!.superior]) expect(variables(texto).filter((v) => v !== 'Rv'), `${f.h} ${String(texto)}`).toEqual([]);
    }
  });

  it('evaluar las fórmulas resueltas da exactamente lo mismo que calcular el gálibo con k_h y h_CR, a cada cota y radio', () => {
    for (const r of reglas) {
      for (const radio of [150, 200, 249.999, 250, 400, 1000, 1e6]) {
        for (const curva of ['interior', 'exterior'] as const) expect(r.lateral(curva, radio), `${r.cota} ${curva} R=${radio}`).toBe(valorSaliente(gb.salientes, gb.kh, curva, radio, r.cota));
      }
      for (const radio of [500, 2000, 1e5]) {
        for (const cual of ['inferior', 'superior'] as const) expect(r.vertical(cual, radio), `${r.cota} ${cual} Rv=${radio}`).toBe(valorSalienteVertical(gb.salientes_verticales!, cual, radio, r.cota));
      }
    }
  });
});
