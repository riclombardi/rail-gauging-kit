import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { efectoLateral, efectoVertical, inclinaciones, lateralDeUnaCausa, verticalDeUnaCausa } from '../src/core/efectosCuasiestaticos/efectos';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { reglasEnPuntos } from '../src/core/galibos/reglasEnPuntos';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';
import { calculoCuasiestatico } from '../src/core/infraestructura/cuasiestaticos';
import { anadirSeccion, escribirNumero, escribirRadio, proyectoNuevo } from '../src/core/infraestructura/edicion';
import { entradaDeSeccion } from '../src/core/infraestructura/entrada';
import { contornoImplantacion } from '../src/core/infraestructura/implantacion';
import type { SeccionInfraestructura } from '../src/core/infraestructura/modelo';
import { avisosProyecto, problemasProyecto } from '../src/core/infraestructura/validacion';

// Cases solved by hand with G1: L = 1,5 m, s0 = 0,4, h_c0 = 0,5 m, D0 = I0 = 0,05 m
const caja = { L: 1.5, s0: 0.4, hc0: 0.5, D0: 0.05, I0: 0.05 };
const k = 0.4 / 1.5;

describe('quasi-static effect formulas', () => {
  it('lateral, formulas (17) and (18): (s0 / L) · (D − D0)>0 · (h − h_c0)>0; with D = 0,1 m and h = 3,25 m, 0,4/1,5 · 0,05 · 2,75 = 0,036667', () => {
    expect(lateralDeUnaCausa(3.25, caja, 0.1, caja.D0)).toBeCloseTo(k * 0.05 * 2.75, 12);
  });

  it('it is 0 if the cause does not exceed its reference value or the point does not pass the roll centre', () => {
    expect(lateralDeUnaCausa(3.25, caja, 0.04, caja.D0)).toBe(0);
    expect(lateralDeUnaCausa(0.4, caja, 0.1, caja.D0)).toBe(0);
    expect(verticalDeUnaCausa(0.525, caja, 0.05, caja.I0)).toBe(0);
  });

  it('vertical, formulas (35) to (38): b_PT · (s0 / L) · (I − I0)>0; with I = 0,08 and b_PT = 0,525, 0,525 · 0,4/1,5 · 0,03 = 0,0042, without a height factor', () => {
    expect(verticalDeUnaCausa(0.525, caja, 0.08, caja.I0)).toBeCloseTo(0.525 * k * 0.03, 12);
  });
});

describe('which side the body tilts towards', () => {
  it('in a curve to the right with positive cant: with deficiency, towards the outside (left); with excess, towards the inside (right)', () => {
    expect(inclinaciones('derecha', 100)).toEqual({ exceso: 'derecha', insuficiencia: 'izquierda' });
    expect(inclinaciones('izquierda', 100)).toEqual({ exceso: 'izquierda', insuficiencia: 'derecha' });
  });

  it('with negative cant, the excess tilts towards the outside: the sign of the cant only gives its orientation', () => {
    expect(inclinaciones('derecha', -100)).toEqual({ exceso: 'izquierda', insuficiencia: 'izquierda' });
  });

  it('on a straight there is no outside: without cant there is no tilt and with cant, towards the lower rail', () => {
    expect(inclinaciones(null, 0)).toEqual({ exceso: null, insuficiencia: null });
    expect(inclinaciones(null, 100)).toEqual({ exceso: 'derecha', insuficiencia: null });
    expect(inclinaciones(null, -100)).toEqual({ exceso: 'izquierda', insuficiencia: null });
  });

  // curve to the right, cant of 100 mm (D = 0,1 m) and deficiency of 80 mm (I = 0,08 m)
  const base = { caja, D: 0.1, I: 0.08 };

  it('lateral: the inside receives the effect of the excess, (17), and the outside that of the deficiency, (18)', () => {
    const inc = inclinaciones('derecha', 100);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'derecha' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'izquierda' }, 3.25)).toBeCloseTo(k * 0.03 * 2.75, 12);
  });

  it('vertical at the PT: the inside rises because of the deficiency, (36), and the outside because of the excess, (38)', () => {
    const inc = inclinaciones('derecha', 100);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'derecha' }, 0.525)).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'izquierda' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
  });

  it('with negative cant both causes tilt the body towards the outside: the lateral outside is the larger of the two, and the inside receives none', () => {
    const inc = inclinaciones('derecha', -100);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'izquierda' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'derecha' }, 3.25)).toBe(0);
  });

  it('with negative cant, the PT of the inside rises with the larger of the two causes and the outside does not', () => {
    const inc = inclinaciones('derecha', -100);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'derecha' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'izquierda' }, 0.525)).toBe(0);
  });

  it('on a straight with cant, only the excess, towards the side of the lower rail; the PT of the other side is the one that rises', () => {
    const inc = inclinaciones(null, 100);
    const e = { ...base, I: 0, inclinaciones: inc };
    expect(efectoLateral({ ...e, lado: 'derecha' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(efectoLateral({ ...e, lado: 'izquierda' }, 3.25)).toBe(0);
    expect(efectoVertical({ ...e, lado: 'izquierda' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(efectoVertical({ ...e, lado: 'derecha' }, 0.525)).toBe(0);
  });
});

const l = leerColeccionGalibos(readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const galibos = l.coleccion.galibos.flatMap((_, i) => resolverGalibo(l.coleccion, i) ?? []);
const G1: GaliboResuelto = galibos.find((g) => g.tipo === 'partes_altas' && g.nombre === 'G1')!;
const seccion = (extra: Partial<SeccionInfraestructura>): SeccionInfraestructura => ({ nombre: 's', tipo_via: 'balasto_mal', velocidad: 100, radio_horizontal: 200, peralte: 100, insuficiencia_peralte: 80, radio_vertical: null, ...extra });

describe('quasi-static effects of a section', () => {
  const puntos = reglasEnPuntos(G1);
  // G1: point 4 (index 3) is at 3,25 m and point 7 (index 6) is the PT, with b = 0,525 m
  it('the cant enters in absolute value, in metres, and the deficiency, in metres', () => {
    const c = calculoCuasiestatico(entradaDeSeccion(seccion({})));
    expect(c(puntos[3]!, G1, 'derecha').lateral).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(c(puntos[3]!, G1, 'izquierda').lateral).toBeCloseTo(k * 0.03 * 2.75, 12);
    const negativo = calculoCuasiestatico(entradaDeSeccion(seccion({ peralte: -100 })));
    expect(negativo(puntos[3]!, G1, 'izquierda').lateral).toBeCloseTo(k * 0.05 * 2.75, 12);
  });

  it('the vertical effect only counts at the PT, and the axis points do not move laterally', () => {
    const c = calculoCuasiestatico(entradaDeSeccion(seccion({})));
    expect(c(puntos[6]!, G1, 'derecha').arriba).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(c(puntos[6]!, G1, 'izquierda').arriba).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(c(puntos[3]!, G1, 'derecha').arriba).toBe(0);
    expect(c(puntos[7]!, G1, 'derecha').lateral).toBe(0);
  });

  it('they are added to the installation contour: point 4 widens by what (17) says and the PT rises by what (36) and (38) say', () => {
    const entrada = entradaDeSeccion(seccion({}));
    const sin = contornoImplantacion(G1, entrada, 0);
    const con = contornoImplantacion(G1, entrada, 0, undefined, calculoCuasiestatico(entrada));
    const de = (v: typeof sin, x: number, h: number) => v.find((q) => q.referencia.x === x && q.referencia.h === h)!.implantacion;
    expect(de(con, 1.645, 3.25).x - de(sin, 1.645, 3.25).x).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(de(con, 0.525, 4.31).h - de(sin, 0.525, 4.31).h).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(de(con, -0.525, 4.31).h - de(sin, -0.525, 4.31).h).toBeCloseTo(0.525 * k * 0.05, 12);
  });
});

describe('cant deficiency on a straight', () => {
  const nuevo = () => proyectoNuevo(galibos, ['standard'], 'S');

  it('on a straight, if I + D is not 0 a warning is given but it is not a problem: the project is still valid and is calculated', () => {
    let p = escribirRadio(nuevo(), 0, 'radio_horizontal', null);
    p = escribirNumero(p, 0, 'insuficiencia_peralte', 50);
    expect(problemasProyecto(p, galibos, ['standard'])).toEqual([]);
    expect(avisosProyecto(p).map((q) => [q.codigo, q.donde.seccion, q.donde.campo, q.detalle])).toEqual([['recta_sin_equilibrio', 0, 'insuficiencia_peralte', '50']]);
    expect(avisosProyecto(escribirNumero(p, 0, 'peralte', 20)).map((q) => q.detalle)).toEqual(['70']);
  });

  it('on a straight with I + D = 0, and in a curve, there is no warning', () => {
    const recta = escribirRadio(nuevo(), 0, 'radio_horizontal', null);
    expect(avisosProyecto(recta)).toEqual([]); // I = 0 and D = 0
    expect(avisosProyecto(escribirNumero(escribirNumero(recta, 0, 'peralte', -30), 0, 'insuficiencia_peralte', 30))).toEqual([]);
    expect(avisosProyecto(escribirNumero(escribirRadio(nuevo(), 0, 'radio_horizontal', 300), 0, 'insuficiencia_peralte', 50))).toEqual([]);
  });

  it('a straight with cant is valid', () => {
    const p = escribirNumero(escribirRadio(anadirSeccion(nuevo(), 'B'), 1, 'radio_horizontal', null), 1, 'peralte', 60);
    expect(problemasProyecto(p, galibos, ['standard'])).toEqual([]);
  });
});
