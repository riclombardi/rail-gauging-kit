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

// Casos resueltos a mano con G1: L = 1,5 m, s0 = 0,4, h_c0 = 0,5 m, D0 = I0 = 0,05 m
const caja = { L: 1.5, s0: 0.4, hc0: 0.5, D0: 0.05, I0: 0.05 };
const k = 0.4 / 1.5;

describe('fórmulas de los efectos cuasiestáticos', () => {
  it('lateral, fórmulas (17) y (18): (s0 / L) · (D − D0)>0 · (h − h_c0)>0; con D = 0,1 m y h = 3,25 m, 0,4/1,5 · 0,05 · 2,75 = 0,036667', () => {
    expect(lateralDeUnaCausa(3.25, caja, 0.1, caja.D0)).toBeCloseTo(k * 0.05 * 2.75, 12);
  });

  it('vale 0 si la causa no pasa de su valor de referencia o el punto no pasa del centro de balanceo', () => {
    expect(lateralDeUnaCausa(3.25, caja, 0.04, caja.D0)).toBe(0);
    expect(lateralDeUnaCausa(0.4, caja, 0.1, caja.D0)).toBe(0);
    expect(verticalDeUnaCausa(0.525, caja, 0.05, caja.I0)).toBe(0);
  });

  it('vertical, fórmulas (35) a (38): b_PT · (s0 / L) · (I − I0)>0; con I = 0,08 y b_PT = 0,525, 0,525 · 0,4/1,5 · 0,03 = 0,0042, sin factor de altura', () => {
    expect(verticalDeUnaCausa(0.525, caja, 0.08, caja.I0)).toBeCloseTo(0.525 * k * 0.03, 12);
  });
});

describe('hacia qué lado se inclina la caja', () => {
  it('en una curva a la derecha con peralte positivo: con insuficiencia, hacia el exterior (izquierda); con exceso, hacia el interior (derecha)', () => {
    expect(inclinaciones('derecha', 100)).toEqual({ exceso: 'derecha', insuficiencia: 'izquierda' });
    expect(inclinaciones('izquierda', 100)).toEqual({ exceso: 'izquierda', insuficiencia: 'derecha' });
  });

  it('con peralte negativo, el exceso se inclina hacia el exterior: el signo del peralte solo da su orientación', () => {
    expect(inclinaciones('derecha', -100)).toEqual({ exceso: 'izquierda', insuficiencia: 'izquierda' });
  });

  it('en una recta no hay exterior: sin peralte no hay inclinación y con peralte, hacia el carril bajo', () => {
    expect(inclinaciones(null, 0)).toEqual({ exceso: null, insuficiencia: null });
    expect(inclinaciones(null, 100)).toEqual({ exceso: 'derecha', insuficiencia: null });
    expect(inclinaciones(null, -100)).toEqual({ exceso: 'izquierda', insuficiencia: null });
  });

  // curva a la derecha, peralte de 100 mm (D = 0,1 m) e insuficiencia de 80 mm (I = 0,08 m)
  const base = { caja, D: 0.1, I: 0.08 };

  it('lateral: el interior recibe el efecto del exceso, (17), y el exterior el de la insuficiencia, (18)', () => {
    const inc = inclinaciones('derecha', 100);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'derecha' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'izquierda' }, 3.25)).toBeCloseTo(k * 0.03 * 2.75, 12);
  });

  it('vertical en el PT: el interior se eleva por la insuficiencia, (36), y el exterior por el exceso, (38)', () => {
    const inc = inclinaciones('derecha', 100);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'derecha' }, 0.525)).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'izquierda' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
  });

  it('con peralte negativo las dos causas inclinan la caja hacia el exterior: el lateral exterior es la mayor de las dos, y el interior no recibe ninguno', () => {
    const inc = inclinaciones('derecha', -100);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'izquierda' }, 3.25)).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(efectoLateral({ ...base, inclinaciones: inc, lado: 'derecha' }, 3.25)).toBe(0);
  });

  it('con peralte negativo, el PT del interior se eleva con la mayor de las dos causas y el exterior no', () => {
    const inc = inclinaciones('derecha', -100);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'derecha' }, 0.525)).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(efectoVertical({ ...base, inclinaciones: inc, lado: 'izquierda' }, 0.525)).toBe(0);
  });

  it('en una recta con peralte, solo el exceso, hacia el lado del carril bajo; el PT del otro lado es el que sube', () => {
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

describe('efectos cuasiestáticos de una sección', () => {
  const puntos = reglasEnPuntos(G1);
  // G1: el punto 4 (índice 3) está a 3,25 m y el 7 (índice 6) es el PT, con b = 0,525 m
  it('el peralte entra en valor absoluto, en metros, y la insuficiencia, en metros', () => {
    const c = calculoCuasiestatico(entradaDeSeccion(seccion({})));
    expect(c(puntos[3]!, G1, 'derecha').lateral).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(c(puntos[3]!, G1, 'izquierda').lateral).toBeCloseTo(k * 0.03 * 2.75, 12);
    const negativo = calculoCuasiestatico(entradaDeSeccion(seccion({ peralte: -100 })));
    expect(negativo(puntos[3]!, G1, 'izquierda').lateral).toBeCloseTo(k * 0.05 * 2.75, 12);
  });

  it('el efecto vertical solo cuenta en el PT, y los puntos del eje no se desplazan lateralmente', () => {
    const c = calculoCuasiestatico(entradaDeSeccion(seccion({})));
    expect(c(puntos[6]!, G1, 'derecha').arriba).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(c(puntos[6]!, G1, 'izquierda').arriba).toBeCloseTo(0.525 * k * 0.05, 12);
    expect(c(puntos[3]!, G1, 'derecha').arriba).toBe(0);
    expect(c(puntos[7]!, G1, 'derecha').lateral).toBe(0);
  });

  it('se suman al contorno de implantación: el punto 4 se ensancha lo que dice (17) y el PT sube lo que dicen (36) y (38)', () => {
    const entrada = entradaDeSeccion(seccion({}));
    const sin = contornoImplantacion(G1, entrada, 0);
    const con = contornoImplantacion(G1, entrada, 0, undefined, calculoCuasiestatico(entrada));
    const de = (v: typeof sin, x: number, h: number) => v.find((q) => q.referencia.x === x && q.referencia.h === h)!.implantacion;
    expect(de(con, 1.645, 3.25).x - de(sin, 1.645, 3.25).x).toBeCloseTo(k * 0.05 * 2.75, 12);
    expect(de(con, 0.525, 4.31).h - de(sin, 0.525, 4.31).h).toBeCloseTo(0.525 * k * 0.03, 12);
    expect(de(con, -0.525, 4.31).h - de(sin, -0.525, 4.31).h).toBeCloseTo(0.525 * k * 0.05, 12);
  });
});

describe('insuficiencia de peralte en una recta', () => {
  const nuevo = () => proyectoNuevo(galibos, ['standard'], 'S');

  it('en una recta, si I + D no es 0 se avisa pero no es un problema: el proyecto sigue siendo válido y se calcula', () => {
    let p = escribirRadio(nuevo(), 0, 'radio_horizontal', null);
    p = escribirNumero(p, 0, 'insuficiencia_peralte', 50);
    expect(problemasProyecto(p, galibos, ['standard'])).toEqual([]);
    expect(avisosProyecto(p).map((q) => [q.codigo, q.donde.seccion, q.donde.campo, q.detalle])).toEqual([['recta_sin_equilibrio', 0, 'insuficiencia_peralte', '50']]);
    expect(avisosProyecto(escribirNumero(p, 0, 'peralte', 20)).map((q) => q.detalle)).toEqual(['70']);
  });

  it('en una recta con I + D = 0, y en una curva, no hay aviso', () => {
    const recta = escribirRadio(nuevo(), 0, 'radio_horizontal', null);
    expect(avisosProyecto(recta)).toEqual([]); // I = 0 y D = 0
    expect(avisosProyecto(escribirNumero(escribirNumero(recta, 0, 'peralte', -30), 0, 'insuficiencia_peralte', 30))).toEqual([]);
    expect(avisosProyecto(escribirNumero(escribirRadio(nuevo(), 0, 'radio_horizontal', 300), 0, 'insuficiencia_peralte', 50))).toEqual([]);
  });

  it('una recta con peralte es válida', () => {
    const p = escribirNumero(escribirRadio(anadirSeccion(nuevo(), 'B'), 1, 'radio_horizontal', null), 1, 'peralte', 60);
    expect(problemasProyecto(p, galibos, ['standard'])).toEqual([]);
  });
});
