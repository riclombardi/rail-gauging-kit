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

// Cases solved by hand with L = 1,5 m, s0 = 0,4 and h_c0 = 0,5 m
const caja = { L: 1.5, s0: 0.4, hc0: 0.5 };
const grado = Math.PI / 180;

describe('lateral random phenomena', () => {
  it('oscillations, formula (1) with T_osc = 0,05 m at h = 3,5 m: (0,4 / 1,5) · 0,05 · 3 = 0,04 m', () => {
    expect(oscilacionLateral(3.5, caja, 'peralte', 0.05)).toBeCloseTo(0.04, 12);
  });

  it('oscillations with T_osc as body rotation angle, like the dissymmetries: tan(1°) · (h − h_c0)', () => {
    expect(oscilacionLateral(3.5, caja, 'angulo', 1)).toBeCloseTo(Math.tan(grado) * 3, 12);
  });

  it('below the roll centre, the terms with (h − h_c0)>0 are 0', () => {
    expect(oscilacionLateral(0.3, caja, 'peralte', 0.05)).toBe(0);
    expect(peralteSuspensionLateral(0.5, caja, 0.02)).toBe(0);
    expect(disimetriaLateral(0.2, caja, 0.5)).toBe(0);
  });

  it('cant deviation with T_D = 0,02 m at h = 3 m: Δb₂ = 0,02/1,5 · 3 = 0,04 and Δb₃ = 0,4/1,5 · 0,02 · 2,5 = 0,01333; together, a single term', () => {
    expect(peralteGeometricoLateral(3, caja, 0.02)).toBeCloseTo(0.04, 12);
    expect(peralteSuspensionLateral(3, caja, 0.02)).toBeCloseTo(0.4 / 1.5 * 0.02 * 2.5, 12);
    expect(desviacionPeralteLateral(3, caja, 0.02)).toBeCloseTo(0.04 + 0.4 / 1.5 * 0.02 * 2.5, 12);
  });

  it('dissymmetries, formulas (5) and (6): tan(T) · (h − h_c0), with T in degrees', () => {
    expect(disimetriaLateral(3.5, caja, 0.5)).toBeCloseTo(Math.tan(0.5 * grado) * 3, 12);
  });

  it('T_osc: laterally the outside uses T_osc,a and the inside T_osc,i; vertically, the other way round; on a straight, always T_osc,a', () => {
    const v = { a: 5, i: 3 };
    expect(oscilacionDelLado(v, 'lateral', 'exterior')).toBe(5);
    expect(oscilacionDelLado(v, 'lateral', 'interior')).toBe(3);
    expect(oscilacionDelLado(v, 'vertical', 'interior')).toBe(5);
    expect(oscilacionDelLado(v, 'vertical', 'exterior')).toBe(3);
    expect(oscilacionDelLado(v, 'lateral', null)).toBe(5);
    expect(oscilacionDelLado(v, 'vertical', null)).toBe(5);
  });

  it('a point carries five terms: T_osc, T_voie, T_D (the two effects together), T_charge and T_susp, with the track displacements flagged', () => {
    const t = fenomenosLaterales({ h: 3.5, caja, lado: 'exterior', expresionOscilacion: 'peralte', oscilacion: { a: 0.05, i: 0.03 }, Tvoie: 0.01, TD: 0.02, Tcharge: 0.5, Tsusp: 0.3 });
    expect(t.map((x) => [x.fenomeno, x.deVia])).toEqual([['T_osc', false], ['T_voie', true], ['T_D', true], ['T_charge', false], ['T_susp', false]]);
    expect(t[0]!.valor).toBeCloseTo(0.04, 12);
    expect(t[1]!.valor).toBe(0.01);
  });
});

describe('vertical random phenomena', () => {
  const bPT = 0.525; // the PT of G1
  const TD = 0.02;

  it('oscillations, formula (8) with T_osc = 0,05 m: 0,525 · (0,4 / 1,5) · 0,05 = 0,007 m, or b_PT · tan(T_osc_alfa) as an angle', () => {
    expect(oscilacionVertical(bPT, caja, 'peralte', 0.05)).toBeCloseTo(0.007, 12);
    expect(oscilacionVertical(bPT, caja, 'angulo', 1)).toBeCloseTo(bPT * Math.tan(grado), 12);
  });

  it('geometric effect with positive cant: the outside, (9): (0,525 + 0,75) · 0,02 / 1,5 = 0,017; the inside, (10), is negative and is limited to 0', () => {
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'exterior', false)).toBeCloseTo(0.017, 12);
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'interior', false)).toBe(0);
  });

  it('the inside with b_PT > L/2 is not limited: (1 − 0,75) · 0,02 / 1,5 = 0,003333', () => {
    expect(peralteGeometricoVertical(1, 1.5, TD, 'interior', false)).toBeCloseTo(0.25 * TD / 1.5, 12);
  });

  it('with negative cant they swap: the inside, (11), is 0,017 and the outside, (12), is limited to 0', () => {
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'interior', true)).toBeCloseTo(0.017, 12);
    expect(peralteGeometricoVertical(bPT, 1.5, TD, 'exterior', true)).toBe(0);
  });

  it('on a straight the maximum of the two formulas is taken, on both sides and with any cant', () => {
    expect(peralteGeometricoVertical(bPT, 1.5, TD, null, false)).toBeCloseTo(0.017, 12);
    expect(peralteGeometricoVertical(bPT, 1.5, TD, null, true)).toBeCloseTo(0.017, 12);
  });

  it('suspension effect, formula (13): 0,4 · 0,525 · 0,02 / 1,5 = 0,0028', () => {
    expect(peralteSuspensionVertical(bPT, caja, TD)).toBeCloseTo(0.0028, 12);
  });

  it('T_D as a single term: the limitation to 0 applies only to the geometric part, and the suspension is always added', () => {
    expect(desviacionPeralteVertical(bPT, caja, TD, 'interior', false)).toBeCloseTo(0.0028, 12);
    expect(desviacionPeralteVertical(bPT, caja, TD, 'exterior', false)).toBeCloseTo(0.017 + 0.0028, 12);
  });

  const base = { caja, lado: 'exterior' as const, b: bPT, peralteNegativo: false, expresionOscilacion: 'peralte' as const, oscilacion: { a: 0.05, i: 0.03 }, TD, Tcharge: 0.5, Tsusp: 0.3, TNo: 0.01, TNu: 0.02 };

  it('dissymmetries at the PT, formulas (14) and (15): b_PT · tan(T); with T_charge = 0,5° and b_PT = 0,525, 0,525 · tan(0,5°) = 0,004581', () => {
    expect(disimetriaVertical(bPT, caja, 0.5)).toBeCloseTo(bPT * Math.tan(0.5 * grado), 12);
    expect(disimetriaVertical(bPT, caja, 0.3)).toBeCloseTo(bPT * Math.tan(0.3 * grado), 12);
  });

  it('the vertical dissymmetries are scaled by s₀ / 0,4, like the other body rotation angles: with s₀ = 0,3, 75 %', () => {
    expect(disimetriaVertical(bPT, { L: 1.5, s0: 0.3, hc0: 0.5 }, 0.5)).toBeCloseTo(0.75 * bPT * Math.tan(0.5 * grado), 12);
  });

  it('a point exposed upwards carries T_N,o; the PT adds the oscillations, T_D and the two dissymmetries; one exposed downwards carries T_N,u', () => {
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

  it('vertically, the oscillations use the value of the other side: on the outside of the curve, T_osc,i', () => {
    const pt = fenomenosVerticales({ ...base, expuestoArriba: true, expuestoAbajo: false, esPT: true });
    expect(pt.arriba[1]!.valor).toBeCloseTo(bPT * (0.4 / 1.5) * 0.03, 12);
  });

  it('a point that is not exposed receives no vertical increment, even if it is the PT', () => {
    const r = fenomenosVerticales({ ...base, expuestoArriba: false, expuestoAbajo: false, esPT: true });
    expect(r).toEqual({ arriba: [], abajo: [] });
  });
});

describe('the body rotation angles are given for s₀ = 0,4 and are scaled by s₀ / 0,4', () => {
  const blanda = { L: 1.5, s0: 0.3, hc0: 0.5 }; // a less flexible gauge: factor 0,3 / 0,4 = 0,75

  it('the factor is s₀ / 0,4, and it is 1 with s₀ = 0,4', () => {
    expect(S0_DE_REFERENCIA).toBe(0.4);
    expect(factorDeFlexibilidad(0.4)).toBe(1);
    expect(factorDeFlexibilidad(0.3)).toBeCloseTo(0.75, 12);
  });

  it('dissymmetries (T_charge, T_susp): with s₀ = 0,3, the effect is 75 % of that of s₀ = 0,4', () => {
    expect(disimetriaLateral(3.5, blanda, 0.5)).toBeCloseTo(0.75 * disimetriaLateral(3.5, caja, 0.5), 12);
    expect(disimetriaLateral(3.5, blanda, 0.5)).toBeCloseTo(0.75 * Math.tan(0.5 * grado) * 3, 12);
  });

  it('oscillations as an angle, lateral and vertical: also 75 %', () => {
    expect(oscilacionLateral(3.5, blanda, 'angulo', 1)).toBeCloseTo(0.75 * Math.tan(grado) * 3, 12);
    expect(oscilacionVertical(0.525, blanda, 'angulo', 1)).toBeCloseTo(0.75 * 0.525 * Math.tan(grado), 12);
  });

  it('oscillations as cant deficiency: they already carry s₀ in their formula, and are not scaled again', () => {
    expect(oscilacionLateral(3.5, blanda, 'peralte', 0.05)).toBeCloseTo((0.3 / 1.5) * 0.05 * 3, 12);
    expect(oscilacionVertical(0.525, blanda, 'peralte', 0.05)).toBeCloseTo(0.525 * (0.3 / 1.5) * 0.05, 12);
  });
});
