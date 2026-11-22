import { describe, expect, it } from 'vitest';
import { factorDeFlexibilidad, S0_DE_REFERENCIA } from '../src/core/fenomenosAleatorios/modelo';
import {
  desviacionPeralteLateral,
  disimetriaLateral,
  fenomenosLaterales,
  oscilacionDelLado,
  oscilacionLateral,
  peralteGeometricoLateral,
  peralteSuspensionLateral,
} from '../src/core/fenomenosAleatorios/horizontales';
import {
  desviacionPeralteVertical,
  disimetriaVertical,
  fenomenosVerticales,
  oscilacionVertical,
  peralteGeometricoVertical,
  peralteSuspensionVertical,
} from '../src/core/fenomenosAleatorios/verticales';

// Casos resueltos a mano con L = 1,5 m, s0 = 0,4 y h_c0 = 0,5 m
const caja = { L: 1.5, s0: 0.4, hc0: 0.5 };
const grado = Math.PI / 180;

describe('fenómenos aleatorios laterales', () => {
  it('oscilaciones, fórmula (1) con T_osc = 0,05 m a h = 3,5 m: (0,4 / 1,5) · 0,05 · 3 = 0,04 m', () => {
    expect(oscilacionLateral(3.5, caja, 'peralte', 0.05)).toBeCloseTo(0.04, 12);
  });

  it('oscilaciones con T_osc como ángulo de giro de la caja, como las disimetrías: tan(1°) · (h − h_c0)', () => {
    expect(oscilacionLateral(3.5, caja, 'angulo', 1)).toBeCloseTo(Math.tan(grado) * 3, 12);
  });

  it('por debajo del centro de balanceo, los términos con (h − h_c0)>0 valen 0', () => {
    expect(oscilacionLateral(0.3, caja, 'peralte', 0.05)).toBe(0);
    expect(peralteSuspensionLateral(0.5, caja, 0.02)).toBe(0);
    expect(disimetriaLateral(0.2, caja, 0.5)).toBe(0);
  });

  it('desviación del peralte con T_D = 0,02 m a h = 3 m: Δb₂ = 0,02/1,5 · 3 = 0,04 y Δb₃ = 0,4/1,5 · 0,02 · 2,5 = 0,01333; juntos, un solo término', () => {
    expect(peralteGeometricoLateral(3, caja, 0.02)).toBeCloseTo(0.04, 12);
    expect(peralteSuspensionLateral(3, caja, 0.02)).toBeCloseTo(0.4 / 1.5 * 0.02 * 2.5, 12);
    expect(desviacionPeralteLateral(3, caja, 0.02)).toBeCloseTo(0.04 + 0.4 / 1.5 * 0.02 * 2.5, 12);
  });

  it('disimetrías, fórmulas (5) y (6): tan(T) · (h − h_c0), con T en grados', () => {
    expect(disimetriaLateral(3.5, caja, 0.5)).toBeCloseTo(Math.tan(0.5 * grado) * 3, 12);
  });

  it('T_osc: en lateral el exterior usa T_osc,a y el interior T_osc,i; en vertical, al revés; en recta, T_osc,a siempre', () => {
    const v = { a: 5, i: 3 };
    expect(oscilacionDelLado(v, 'lateral', 'exterior')).toBe(5);
    expect(oscilacionDelLado(v, 'lateral', 'interior')).toBe(3);
    expect(oscilacionDelLado(v, 'vertical', 'interior')).toBe(5);
    expect(oscilacionDelLado(v, 'vertical', 'exterior')).toBe(3);
    expect(oscilacionDelLado(v, 'lateral', null)).toBe(5);
    expect(oscilacionDelLado(v, 'vertical', null)).toBe(5);
  });

  it('un punto lleva cinco términos: T_osc, T_voie, T_D (los dos efectos juntos), T_charge y T_susp, con los desplazamientos de la vía marcados', () => {
    const t = fenomenosLaterales({ h: 3.5, caja, lado: 'exterior', expresionOscilacion: 'peralte', oscilacion: { a: 0.05, i: 0.03 }, Tvoie: 0.01, TD: 0.02, Tcharge: 0.5, Tsusp: 0.3 });
    expect(t.map((x) => [x.fenomeno, x.deVia])).toEqual([['T_osc', false], ['T_voie', true], ['T_D', true], ['T_charge', false], ['T_susp', false]]);
    expect(t[0]!.valor).toBeCloseTo(0.04, 12);
    expect(t[1]!.valor).toBe(0.01);
  });
});

describe('fenómenos aleatorios verticales', () => {
  const bPT = 0.525; // el PT de G1
  const TD = 0.02;

  it('oscilaciones, fórmula (8) con T_osc = 0,05 m: 0,525 · (0,4 / 1,5) · 0,05 = 0,007 m, o b_PT · tan(T_osc_alfa) como ángulo', () => {
    expect(oscilacionVertical(bPT, caja, 'peralte', 0.05)).toBeCloseTo(0.007, 12);
    expect(oscilacionVertical(bPT, caja, 'angulo', 1)).toBeCloseTo(bPT * Math.tan(grado), 12);
  });

  it('efecto geométrico con peralte positivo: el exterior, (9): (0,525 + 0,75) · 0,02 / 1,5 = 0,017; el interior, (10), es negativo y se limita a 0', () => {
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'exterior', false)).toBeCloseTo(0.017, 12);
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'interior', false)).toBe(0);
  });

  it('el interior con b_PT > L/2 no se limita: (1 − 0,75) · 0,02 / 1,5 = 0,003333', () => {
    expect(peralteGeometricoVertical(1, 1.5, TD, 'interior', false)).toBeCloseTo(0.25 * TD / 1.5, 12);
  });

  it('con peralte negativo se intercambian: el interior, (11), vale 0,017 y el exterior, (12), se limita a 0', () => {
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'interior', true)).toBeCloseTo(0.017, 12);
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'exterior', true)).toBe(0);
  });

  it('en recta se toma el máximo de las dos fórmulas, a los dos lados y con cualquier peralte', () => {
    expect(peralteGeometricoVertical(bPT, 1.5, TD, null, false)).toBeCloseTo(0.017, 12);
    expect(peralteGeometricoVertical(bPT, 1.5, TD, null, true)).toBeCloseTo(0.017, 12);
  });

  it('efecto de la suspensión, fórmula (13): 0,4 · 0,525 · 0,02 / 1,5 = 0,0028', () => {
    expect(peralteSuspensionVertical(bPT, caja, TD)).toBeCloseTo(0.0028, 12);
  });

  it('T_D como un solo término: la limitación a 0 es solo de la parte geométrica, y la suspensión se suma siempre', () => {
    expect(desviacionPeralteVertical(bPT, caja, TD, 'interior', false)).toBeCloseTo(0.0028, 12);
    expect(desviacionPeralteVertical(bPT, caja, TD, 'exterior', false)).toBeCloseTo(0.017 + 0.0028, 12);
  });

  const base = { caja, lado: 'exterior' as const, b: bPT, peralteNegativo: false, expresionOscilacion: 'peralte' as const, oscilacion: { a: 0.05, i: 0.03 }, TD, Tcharge: 0.5, Tsusp: 0.3, TNo: 0.01, TNu: 0.02 };

  it('disimetrías en el PT, fórmulas (14) y (15): b_PT · tan(T); con T_charge = 0,5° y b_PT = 0,525, 0,525 · tan(0,5°) = 0,004581', () => {
    expect(disimetriaVertical(bPT, caja, 0.5)).toBeCloseTo(bPT * Math.tan(0.5 * grado), 12);
    expect(disimetriaVertical(bPT, caja, 0.3)).toBeCloseTo(bPT * Math.tan(0.3 * grado), 12);
  });

  it('las disimetrías verticales se escalan con s₀ / 0,4, como los demás ángulos de giro de la caja: con s₀ = 0,3, el 75 %', () => {
    expect(disimetriaVertical(bPT, { L: 1.5, s0: 0.3, hc0: 0.5 }, 0.5)).toBeCloseTo(0.75 * bPT * Math.tan(0.5 * grado), 12);
  });

  it('un punto expuesto hacia arriba lleva T_N,o; el PT añade las oscilaciones, T_D y las dos disimetrías; uno expuesto hacia abajo lleva T_N,u', () => {
    const noPT = fenomenosVerticales({ ...base, expuestoArriba: true, expuestoAbajo: false, esPT: false });
    expect(noPT.arriba.map((t) => t.fenomeno)).toEqual(['T_No']);
    expect(noPT.abajo).toEqual([]);
    const pt = fenomenosVerticales({ ...base, expuestoArriba: true, expuestoAbajo: false, esPT: true });
    expect(pt.arriba.map((t) => t.fenomeno)).toEqual(['T_No', 'T_osc', 'T_D', 'T_charge', 'T_susp']);
    expect(pt.arriba.slice(3).map((t) => [t.valor, t.deVia])).toEqual([[bPT * Math.tan(0.5 * grado), false], [bPT * Math.tan(0.3 * grado), false]]);
    const abajo = fenomenosVerticales({ ...base, expuestoArriba: false, expuestoAbajo: true, esPT: false });
    expect(abajo.arriba).toEqual([]);
    expect(abajo.abajo).toEqual([{ fenomeno: 'T_Nu', valor: 0.02, deVia: true }]);
  });

  it('en vertical, las oscilaciones usan el valor del otro lado: en el exterior de la curva, T_osc,i', () => {
    const pt = fenomenosVerticales({ ...base, expuestoArriba: true, expuestoAbajo: false, esPT: true });
    expect(pt.arriba[1]!.valor).toBeCloseTo(bPT * (0.4 / 1.5) * 0.03, 12);
  });

  it('un punto que no está expuesto no recibe ningún incremento vertical, aunque sea el PT', () => {
    const r = fenomenosVerticales({ ...base, expuestoArriba: false, expuestoAbajo: false, esPT: true });
    expect(r).toEqual({ arriba: [], abajo: [] });
  });
});

describe('los ángulos de giro de la caja están dados para s₀ = 0,4 y se escalan con s₀ / 0,4', () => {
  const blanda = { L: 1.5, s0: 0.3, hc0: 0.5 }; // un gálibo menos flexible: factor 0,3 / 0,4 = 0,75

  it('el factor es s₀ / 0,4, y vale 1 con s₀ = 0,4', () => {
    expect(S0_DE_REFERENCIA).toBe(0.4);
    expect(factorDeFlexibilidad(0.4)).toBe(1);
    expect(factorDeFlexibilidad(0.3)).toBeCloseTo(0.75, 12);
  });

  it('disimetrías (T_charge, T_susp): con s₀ = 0,3, el efecto es el 75 % del de s₀ = 0,4', () => {
    expect(disimetriaLateral(3.5, blanda, 0.5)).toBeCloseTo(0.75 * disimetriaLateral(3.5, caja, 0.5), 12);
    expect(disimetriaLateral(3.5, blanda, 0.5)).toBeCloseTo(0.75 * Math.tan(0.5 * grado) * 3, 12);
  });

  it('oscilaciones como ángulo, lateral y vertical: también el 75 %', () => {
    expect(oscilacionLateral(3.5, blanda, 'angulo', 1)).toBeCloseTo(0.75 * Math.tan(grado) * 3, 12);
    expect(oscilacionVertical(0.525, blanda, 'angulo', 1)).toBeCloseTo(0.75 * 0.525 * Math.tan(grado), 12);
  });

  it('oscilaciones como insuficiencia de peralte: ya llevan s₀ en su fórmula, y no se escalan otra vez', () => {
    expect(oscilacionLateral(3.5, blanda, 'peralte', 0.05)).toBeCloseTo((0.3 / 1.5) * 0.05 * 3, 12);
    expect(oscilacionVertical(0.525, blanda, 'peralte', 0.05)).toBeCloseTo(0.525 * (0.3 / 1.5) * 0.05, 12);
  });
});
