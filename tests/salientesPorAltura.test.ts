// Lateral projections with height brackets (h_CR): first the height bracket and, inside it, the radius one (SPEC.md, section 6). The solved case is
// BE1 (table 51 of EN 15273-3), which is in the default collection.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dominioAlturasSalientes, resolverSalientes, valorSaliente } from '../src/core/galibos/cinematica';
import { ErrorEdicionGalibos } from '../src/core/galibos/edicion';
import { escribirDato } from '../src/core/galibos/edicionReglas';
import {
  activarHorquillasAltura,
  anadirFilaSalientes,
  anadirHorquillaAltura,
  desactivarHorquillasAltura,
  escribirLimiteAltura,
  escribirLimiteSaliente,
  escribirSaliente,
  quitarFilaSalientes,
  quitarHorquillaAltura,
  usarSalientesDe,
} from '../src/core/galibos/edicionSalientes';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import type { ColeccionGalibos, TablaSalientesPorAltura } from '../src/core/galibos/modelo';
import { nombresDePuntos } from '../src/core/galibos/reglas';
import { reglasEnCota } from '../src/core/galibos/reglasEnCota';
import { resolverGalibo } from '../src/core/galibos/resuelto';
import { horquillaDeAltura, salientesIniciales, tablaDeRadiosEn, tieneHorquillasAltura } from '../src/core/galibos/salientes';
import { problemasColeccion } from '../src/core/galibos/validacion';

function leer(ruta: string): ColeccionGalibos {
  const l = leerColeccionGalibos(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}
const porDefecto = () => leer('../datos/default.gauge.json');
const prueba = () => leer('./datos/galibos-prueba.gauge.json');
const indiceDe = (c: ColeccionGalibos, nombre: string, tipo = 'partes_altas') => c.galibos.findIndex((g) => g.nombre === nombre && g.tipo === tipo);
const propios = (c: ColeccionGalibos, nombre: string) => {
  const s = c.galibos[indiceDe(c, nombre)]!.reglas.salientes;
  if (!tieneHorquillasAltura(s as never)) throw new Error('sin alturas');
  return s as TablaSalientesPorAltura;
};
const codigoDe = (f: () => unknown) => {
  try {
    f();
    return 'sin_error';
  } catch (e) {
    return e instanceof ErrorEdicionGalibos ? e.codigo : 'otro_error';
  }
};

describe('BE1 (tabla 51)', () => {
  const c = porDefecto();
  const i = indiceDe(c, 'BE1');
  const be1 = resolverGalibo(c, i)!;
  const lateral = (curva: 'interior' | 'exterior', R: number, h: number) => valorSaliente(be1.salientes, be1.kh, curva, R, h);

  it('it is in the collection without problems, with P and PT where the standard says', () => {
    expect(i).toBeGreaterThan(-1);
    expect(problemasColeccion(c).filter((p) => p.donde.galibo === i)).toEqual([]);
    const nombres = nombresDePuntos(be1.puntos, be1.tipo);
    expect(nombres.findIndex((n) => n.includes('P'))).toBe(5);
    expect(nombres.findIndex((n) => n.includes('PT'))).toBe(10);
    expect(be1.puntos).toHaveLength(11);
    expect(be1.puntos.slice(0, 3).map((p) => [p.b, p.h])).toEqual([[1.185, 0.1], [1.4, 0.315], [1.62, 0.315]]);
    expect(c.galibos[i]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    expect(c.galibos[i]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'G1' });
  });

  it('above 1,17 m: the four radius brackets', () => {
    expect(lateral('interior', 500, 2)).toBeCloseTo(6 / 500, 12);
    expect(lateral('exterior', 500, 2)).toBeCloseTo(6 / 500, 12);
    expect(lateral('interior', 400, 2)).toBeCloseTo(28 / 400 - 0.055, 12);
    expect(lateral('exterior', 300, 4)).toBeCloseTo(28 / 300 - 0.055, 12);
    expect(lateral('interior', 200, 2)).toBeCloseTo(40.5 / 200 - 0.105, 12);
    expect(lateral('exterior', 250, 2)).toBeCloseTo(40.5 / 250 - 0.105, 12);
    expect(lateral('interior', 155, 3)).toBeCloseTo(40.5 / 155 - 0.105, 12);
    expect(lateral('exterior', 155, 3)).toBeCloseTo(60 / 155 - 0.225, 12);
  });

  it('up to 1,17 m: the three radius brackets', () => {
    expect(lateral('interior', 2000, 0.5)).toBeCloseTo(5 / 2000, 12);
    expect(lateral('interior', 1000, 0.5)).toBeCloseTo(5 / 1000, 12);
    expect(lateral('exterior', 500, 0.5)).toBeCloseTo(26.47 / 500 - 0.0215, 12);
    expect(lateral('interior', 165, 1)).toBeCloseTo(26.47 / 165 - 0.0215, 12);
    expect(lateral('interior', 160, 1)).toBeCloseTo(26.47 / 160 - 0.0215, 12);
    expect(lateral('exterior', 160, 1)).toBeCloseTo(60 / 160 - 0.225, 12);
  });

  it('the height limit belongs to the lower bracket: at 1,17 m the one from 0,4 to 1,17 applies', () => {
    expect(horquillaDeAltura([1.17], 1.17)).toBe(0);
    expect(horquillaDeAltura([1.17], 1.1700001)).toBe(1);
    expect(lateral('interior', 500, 1.17)).toBeCloseTo(26.47 / 500 - 0.0215, 12);
    expect(lateral('interior', 300, 1.1700001)).toBeCloseTo(28 / 300 - 0.055, 6);
  });

  it('the rules at a height choose the radius table of their height', () => {
    const baja = reglasEnCota(be1, 1.17);
    const alta = reglasEnCota(be1, 3.35);
    expect(baja.salientes.limites).toEqual([165, 1000]);
    expect(alta.salientes.limites).toEqual([162.5, 250, 400]);
    expect(baja.lateral('interior', 300)).toBeCloseTo(26.47 / 300 - 0.0215, 12);
    expect(alta.lateral('interior', 300)).toBeCloseTo(28 / 300 - 0.055, 12);
  });

  it('a gauge that refers to the projections of BE1 inherits them with their height brackets', () => {
    const g1 = indiceDe(c, 'G2');
    const ref = usarSalientesDe(c, g1, 'BE1');
    const r = resolverSalientes(ref, g1);
    expect(r.ok && tieneHorquillasAltura(r.tabla)).toBe(true);
  });
});

describe('domain of the height brackets', () => {
  it('in the upper parts it goes down to the lowest point if it passes 0,4 m (BE1 reaches 0,1 m); otherwise, it starts at 0,4 m', () => {
    const c = porDefecto();
    expect(dominioAlturasSalientes(c.galibos[indiceDe(c, 'BE1')]!)).toEqual({ min: 0.1, max: 4.63 });
    expect(dominioAlturasSalientes(c.galibos[indiceDe(c, 'G1')]!)?.min).toBe(0.4);
  });
});

describe('editing of the height brackets', () => {
  it('turning on converts the table into two equal brackets with the limit at the bottom end, which is flagged', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const antes = c.galibos[i]!.reglas.salientes;
    const con = activarHorquillasAltura(c, i);
    const s = propios(con, 'G1');
    expect(s.limites_hcr).toEqual([0.4]);
    expect(s.tablas).toEqual([antes, antes]);
    expect(activarHorquillasAltura(con, i)).toEqual(con);
    const problemas = problemasColeccion(con).filter((p) => p.donde.galibo === i);
    expect(problemas.map((p) => p.codigo)).toEqual(['salientes_limite_altura_fuera_de_rango']);
    expect(problemas[0]!.donde).toEqual({ galibo: i, limiteAltura: 0 });
  });

  it('turning off keeps the table of the top bracket', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirSaliente(escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17), i, 0, 'interior', '1/R', 1);
    const sin = desactivarHorquillasAltura(con, i);
    expect(sin.galibos[i]!.reglas.salientes).toEqual({ limites: [250], filas: [{ interior: '1/R', exterior: '60/R-0.225' }, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(desactivarHorquillasAltura(sin, i)).toEqual(sin);
  });

  it('radius edits carry the height bracket, which is mandatory if there are any and not valid if not', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17);
    const editada = escribirLimiteSaliente(escribirSaliente(con, i, 1, 'exterior', 0.01, 0), i, 0, 300, 1);
    const s = propios(editada, 'G1');
    expect(s.tablas[0]!.filas[1]!.exterior).toBe(0.01);
    expect(s.tablas[1]!.filas[1]!.exterior).toBe('3.75/R');
    expect(s.tablas[0]!.limites).toEqual([250]);
    expect(s.tablas[1]!.limites).toEqual([300]);
    expect(codigoDe(() => escribirSaliente(con, i, 0, 'interior', 1))).toBe('salientes_banda_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', 1, 0))).toBe('salientes_banda_no_valida');
    expect(codigoDe(() => escribirSaliente(con, i, 0, 'interior', 1, 2))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirSaliente(con, i, 0, 'interior', 1, 1))).toBe('sin_error');
  });

  it('adding and removing radius brackets affects only the indicated height bracket', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17);
    const mas = anadirFilaSalientes(con, i, 1);
    expect(propios(mas, 'G1').tablas[0]!.limites).toEqual([250]);
    expect(propios(mas, 'G1').tablas[1]!.limites).toEqual([250, 250]);
    expect(propios(quitarFilaSalientes(mas, i, 1), 'G1')).toEqual(propios(con, 'G1'));
    expect(codigoDe(() => quitarFilaSalientes(con, i, 0))).toBe('saliente_filas_minimas');
  });

  it('height limits follow the rules of the k_h table: inside the domain, increasing', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = activarHorquillasAltura(c, i);
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 0.4))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 9))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 3, 1))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirLimiteAltura(c, i, 0, 1))).toBe('salientes_sin_alturas');
    const dos = escribirLimiteAltura(anadirHorquillaAltura(escribirLimiteAltura(con, i, 0, 1.17), i), i, 1, 3);
    expect(propios(dos, 'G1').limites_hcr).toEqual([1.17, 3]);
    expect(propios(dos, 'G1').tablas).toHaveLength(3);
    expect(codigoDe(() => escribirLimiteAltura(dos, i, 1, 1.17))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteAltura(dos, i, 0, 3))).toBe('kh_limite_fuera_de_orden');
    expect(propios(quitarHorquillaAltura(dos, i), 'G1').tablas).toHaveLength(2);
    expect(codigoDe(() => quitarHorquillaAltura(con, i))).toBe('kh_limites_minimos');
  });

  it('the validation flags the height limits that are not valid, like the k_h table', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const roto = structuredClone(activarHorquillasAltura(c, i));
    const s = roto.galibos[i]!.reglas.salientes as TablaSalientesPorAltura;
    s.limites_hcr = [1, 1];
    s.tablas.push(structuredClone(s.tablas[0]!));
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i).map((p) => p.codigo)).toEqual(['salientes_limite_altura_no_creciente']);
    s.limites_hcr = [Number.NaN, 2];
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i).map((p) => p.codigo)).toEqual(['salientes_limite_altura_no_valido']);
    s.limites_hcr = [];
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i).map((p) => p.codigo)).toEqual(['salientes_alturas_sin_limites']);
    s.limites_hcr = [1];
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i)).toMatchObject([{ codigo: 'salientes_alturas_numero_de_tablas', detalle: '3/2' }]);
  });

  it('the problems of the radius tables say which height bracket they are in', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const roto = structuredClone(escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17));
    const s = roto.galibos[i]!.reglas.salientes as TablaSalientesPorAltura;
    s.tablas[1]!.filas[0]!.interior = '50/V';
    s.tablas[0]!.limites[0] = 100; // not greater than R_min = 150
    const problemas = problemasColeccion(roto).filter((p) => p.donde.galibo === i);
    expect(problemas).toContainEqual({ codigo: 'saliente_no_valido', donde: { galibo: i, banda: 1, saliente: { fila: 0, curva: 'interior' } } });
    expect(problemas).toContainEqual({ codigo: 'salientes_limite_fuera_de_rango', donde: { galibo: i, banda: 0, limiteRadio: 0 } });
  });

  it('a formula with kh in a height bracket makes the k_h table appear, and removing it makes it disappear', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirSaliente(escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17), i, 1, 'interior', '3.75/R+kh', 1);
    expect(con.galibos[i]!.reglas.kh).toBeDefined();
    const sin = escribirSaliente(con, i, 1, 'interior', '3.75/R', 1);
    expect(sin.galibos[i]!.reglas.kh).toBeUndefined();
    // turning off the brackets, keeping the top one, which carries kh, does not remove the table; with the bottom one it would
    expect(desactivarHorquillasAltura(con, i).galibos[i]!.reglas.kh).toBeDefined();
  });

  it('the pantograph accepts height brackets within its range, without a k_h table', () => {
    const c = prueba();
    const i = c.galibos.findIndex((g) => g.tipo === 'pantografo');
    if (i < 0) return;
    const con = activarHorquillasAltura(c, i);
    expect(propios(con, c.galibos[i]!.nombre).limites_hcr).toEqual([4]);
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 5))).toBe('sin_error');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 4))).toBe('kh_limite_fuera_de_rango');
  });
});

describe('file with height brackets', () => {
  it('it is saved and read again the same, and so is the default collection', () => {
    for (const c of [porDefecto(), escribirLimiteAltura(activarHorquillasAltura(prueba(), 0), 0, 0, 1.17)]) {
      expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
    }
  });

  it('rejects the keys it does not know and the shapes that are not valid', () => {
    const base = JSON.parse(readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8'));
    const i = base.galibos.findIndex((g: { nombre: string }) => g.nombre === 'BE1');
    const rara = structuredClone(base);
    rara.galibos[i].reglas.salientes.otra = 1;
    expect(leerColeccionGalibos(JSON.stringify(rara)).ok).toBe(false);
    const sinTablas = structuredClone(base);
    delete sinTablas.galibos[i].reglas.salientes.tablas;
    expect(leerColeccionGalibos(JSON.stringify(sinTablas)).ok).toBe(false);
    const mala = structuredClone(base);
    mala.galibos[i].reglas.salientes.tablas[0].filas[0].centro = 1;
    expect(leerColeccionGalibos(JSON.stringify(mala)).ok).toBe(false);
  });

  it('without height brackets, the radius table is the usual one', () => {
    expect(tieneHorquillasAltura(salientesIniciales())).toBe(false);
    expect(tablaDeRadiosEn(salientesIniciales(), 3)).toEqual(salientesIniciales());
  });
});

// `escribirDato` is imported so that a change of s0 with k_h keeps normalising the table with projections by height.
describe('s0 with kh and projections by height', () => {
  it('removing kh from s0 does not remove the table if some projection by height uses it', () => {
    const c = prueba();
    const i = indiceDe(c, 'GA');
    const por = escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17);
    const sinS0 = escribirDato(por, i, 's0', 0.4);
    expect(sinS0.galibos[i]!.reglas.kh).toBeDefined(); // the projections of GA carry kh
  });
});
