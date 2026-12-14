import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolverSalientes, salienteSobreancho, valorSaliente } from '../src/core/galibos/cinematica';
import { anadirGalibo, ErrorEdicionGalibos, galiboNuevo, quitarGalibo, renombrarGalibo } from '../src/core/galibos/edicion';
import { escribirDato } from '../src/core/galibos/edicionReglas';
import { anadirFilaSalientes, escribirLimiteSaliente, escribirSaliente, galibosConSalientesReferibles, quitarFilaSalientes, usarSalientesDe, usarSalientesPropios } from '../src/core/galibos/edicionSalientes';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { CURVAS, type ColeccionGalibos, type TablaSalientes } from '../src/core/galibos/modelo';
import { esReferenciaSalientes, tieneHorquillasAltura, salientesIniciales, usaKhEnSalientes, VARIABLES_SALIENTES } from '../src/core/galibos/salientes';
import { PROBLEMAS_EN_REGLAS, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('./datos/galibos-prueba.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const indiceDe = (c: ColeccionGalibos, nombre: string) => c.galibos.findIndex((g) => g.nombre === nombre);
const reglasDe = (c: ColeccionGalibos, nombre: string) => c.galibos[indiceDe(c, nombre)]!.reglas;
/** The own projections table of a gauge (fails if it is a reference). */
const salientesDe = (c: ColeccionGalibos, nombre: string): TablaSalientes => {
  const s = reglasDe(c, nombre).salientes;
  if (esReferenciaSalientes(s) || tieneHorquillasAltura(s)) throw new Error('it is a reference or has height brackets');
  return s;
};
const codigoDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErrorEdicionGalibos) return e.codigo;
    throw e;
  }
  return 'sin_error';
};
/** The problems of the projections of a gauge. */
const problemasDe = (c: ColeccionGalibos, nombre: string) =>
  problemasColeccion(c).filter((p) => p.donde.galibo === indiceDe(c, nombre) && (p.codigo.startsWith('salientes_') || (p.codigo.startsWith('saliente_') && !p.codigo.startsWith('saliente_vertical'))));

describe('projections table: the example collection', () => {
  it('the variables of the formulas are R and kh, and the curves, the inside and the outside', () => {
    expect([...VARIABLES_SALIENTES]).toEqual(['R', 'kh']);
    expect([...CURVAS]).toEqual(['interior', 'exterior']);
  });

  it('G1 has table 38 of the standard, without kh', () => {
    const salientes = salientesDe(coleccion(), 'G1');
    expect(salientes).toEqual({ limites: [250], filas: [{ interior: '50/R-0.185', exterior: '60/R-0.225' }, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(usaKhEnSalientes(salientes)).toBe(false);
  });

  it('GA has table 42 of the standard, with kh', () => {
    const salientes = salientesDe(coleccion(), 'GA');
    expect(salientes.limites).toEqual([250]);
    expect(salientes.filas[1]).toEqual({ interior: '3.75/R+16.25*kh/R', exterior: '3.75/R+16.25*kh/R' });
    expect(usaKhEnSalientes(salientes)).toBe(true);
  });

  it('G1 and GA have no projection problems; the gauges without data have it at its initial value, flagged', () => {
    const c = coleccion();
    expect(problemasDe(c, 'G1')).toEqual([]);
    expect(problemasDe(c, 'GA')).toEqual([]);
    expect(salientesDe(c, 'GB')).toEqual(salientesIniciales());
    expect(problemasDe(c, 'GB').map((p) => p.codigo)).toEqual(['salientes_limite_fuera_de_rango']);
  });
});

describe('calculation of the projections', () => {
  const c = coleccion();
  const g1 = { salientes: salientesDe(c, 'G1') };
  const ga = { salientes: salientesDe(c, 'GA'), kh: reglasDe(c, 'GA').kh };

  it('G1: 3,75/R for R ≥ 250 in both curves, and 50/R − 0,185 (inside) and 60/R − 0,225 (outside) below', () => {
    for (const curva of CURVAS) expect(valorSaliente(g1.salientes, undefined, curva, 1000, 4)).toBeCloseTo(0.00375, 12);
    expect(valorSaliente(g1.salientes, undefined, 'interior', 200, 4)).toBeCloseTo(0.065, 12);
    expect(valorSaliente(g1.salientes, undefined, 'exterior', 200, 4)).toBeCloseTo(0.075, 12);
    expect(valorSaliente(g1.salientes, undefined, 'interior', 150, 4)).toBeCloseTo(50 / 150 - 0.185, 12);
    expect(valorSaliente(g1.salientes, undefined, 'exterior', 150, 4)).toBeCloseTo(0.175, 12);
  });

  it('the limit between brackets belongs to the upper one: at R = 250 it is 3,75/R, and just below, the other formula', () => {
    expect(valorSaliente(g1.salientes, undefined, 'interior', 250, 4)).toBeCloseTo(0.015, 12);
    expect(valorSaliente(g1.salientes, undefined, 'interior', 249.999, 4)).toBeCloseTo(50 / 249.999 - 0.185, 12);
  });

  it('GA: the formulas carry the k_h of the table at height h_CR', () => {
    // below 3,25 m, k_h = 0; above 3,88 m, k_h = 1
    expect(valorSaliente(ga.salientes, ga.kh, 'interior', 200, 3)).toBeCloseTo(0.065, 12);
    expect(valorSaliente(ga.salientes, ga.kh, 'interior', 200, 4)).toBeCloseTo(0.13, 12);
    expect(valorSaliente(ga.salientes, ga.kh, 'exterior', 200, 4)).toBeCloseTo(0.075 + 0.055, 12);
    expect(valorSaliente(ga.salientes, ga.kh, 'exterior', 1000, 4)).toBeCloseTo(0.02, 12);
    // in the transition segment, k_h = (h_CR − 3,25)/0,63
    const kh = (3.565 - 3.25) / 0.63;
    expect(valorSaliente(ga.salientes, ga.kh, 'interior', 1000, 3.565)).toBeCloseTo((3.75 + 16.25 * kh) / 1000, 12);
  });

  it('if the formula carries kh and there is no k_h table, there is no value; one that does not carry it does not need it', () => {
    expect(valorSaliente(ga.salientes, undefined, 'interior', 200, 4)).toBeNaN();
    expect(valorSaliente(g1.salientes, undefined, 'interior', 200, 4)).not.toBeNaN();
  });

  it('the projection due to track gauge widening is half the positive part of l − l_nom', () => {
    expect(salienteSobreancho(1.465, 1.435)).toBeCloseTo(0.015, 12);
    expect(salienteSobreancho(1.435, 1.435)).toBe(0);
    expect(salienteSobreancho(1.4, 1.435)).toBe(0);
    expect(salienteSobreancho(Number.NaN, 1.435)).toBeNaN();
  });
});

describe('edits of the projections', () => {
  it('writing a formula stores it in canonical form and with the exact names of the variables', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const nueva = escribirSaliente(c, i, 0, 'interior', '50,5/r-0,185');
    expect(salientesDe(nueva, 'G1').filas[0]).toEqual({ interior: '50.5/R-0.185', exterior: '60/R-0.225' });
    expect(salientesDe(escribirSaliente(c, i, 1, 'exterior', 0.01), 'G1').filas[1]!.exterior).toBe(0.01);
    expect(salientesDe(c, 'G1').filas[0]!.interior).toBe('50/R-0.185'); // the previous collection does not change
  });

  it('a formula that cannot be read, a variable that is neither R nor kh or a value that is not finite are rejected', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', '50/('))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', '50/V'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', 'hCR'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirSaliente(c, i, 5, 'interior', 1))).toBe('horquilla_inexistente');
  });

  it('writing kh in a projection creates the k_h table of the gauge, and removing it removes it if s0 does not use it either', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const con = escribirSaliente(c, i, 1, 'interior', '3.75/R+kh');
    expect(reglasDe(con, 'G1').kh).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(reglasDe(escribirSaliente(con, i, 1, 'interior', '3.75/R'), 'G1').kh).toBeUndefined();
  });

  it('the k_h table of a gauge whose s0 carries kh stays even if the projections stop carrying it, and vice versa', () => {
    const c = coleccion();
    const iGA = indiceDe(c, 'GA');
    const sinKhEnSalientes = escribirSaliente(escribirSaliente(escribirSaliente(escribirSaliente(c, iGA, 0, 'interior', '1/R'), iGA, 0, 'exterior', '1/R'), iGA, 1, 'interior', '1/R'), iGA, 1, 'exterior', '1/R');
    expect(reglasDe(sinKhEnSalientes, 'GA').kh).toEqual(reglasDe(c, 'GA').kh); // s0 keeps it
    const sinKhEnS0 = escribirDato(c, iGA, 's0', 0.4);
    expect(reglasDe(sinKhEnS0, 'GA').kh).toEqual(reglasDe(c, 'GA').kh); // the projections keep it
    expect(reglasDe(escribirDato(sinKhEnSalientes, iGA, 's0', 0.4), 'GA').kh).toBeUndefined();
  });

  it('the pantograph has no k_h table, so its projections cannot carry kh; in the lower parts they can, and create the table', () => {
    const p = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'pantografo');
    expect(codigoDe(() => escribirSaliente(p, 0, 0, 'interior', '1/R+kh'))).toBe('kh_no_aplicable');
    expect(codigoDe(() => escribirSaliente(p, 0, 0, 'interior', '1/R'))).toBe('sin_error');
    const bajas = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'partes_bajas');
    expect(escribirSaliente(bajas, 0, 0, 'interior', '1/R+kh').galibos[0]!.reglas.kh).toEqual({ limites: [0], valores: [0, 0] });
  });

  it('a limit must be greater than R_min, greater than the previous one and smaller than the next one', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1'); // R_min = 150
    expect(salientesDe(escribirLimiteSaliente(c, i, 0, 300), 'G1').limites).toEqual([300]);
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 150))).toBe('saliente_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 100))).toBe('saliente_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 3, 300))).toBe('horquilla_inexistente');
    const tres = anadirFilaSalientes(c, i); // limits [250, 250]
    expect(codigoDe(() => escribirLimiteSaliente(tres, i, 1, 250))).toBe('saliente_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteSaliente(tres, i, 0, 260))).toBe('saliente_limite_fuera_de_orden');
    expect(salientesDe(escribirLimiteSaliente(tres, i, 1, 400), 'G1').limites).toEqual([250, 400]);
  });

  it('the limit of a gauge that refers to another is compared with the R_min of the data it points to', () => {
    const c = coleccion(); // GC points to G1: R_min = 150
    const i = indiceDe(c, 'GC');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 100))).toBe('saliente_limite_fuera_de_rango');
    expect(salientesDe(escribirLimiteSaliente(c, i, 0, 200), 'GC').limites).toEqual([200]);
  });

  it('adding a bracket copies the top one (and is flagged until its limit is changed); removing deletes the top one and leaves at least two', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const mas = anadirFilaSalientes(c, i);
    expect(salientesDe(mas, 'G1')).toEqual({ limites: [250, 250], filas: [...salientesDe(c, 'G1').filas, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(problemasDe(mas, 'G1').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_no_creciente', 1]]);
    expect(salientesDe(quitarFilaSalientes(mas, i), 'G1')).toEqual(salientesDe(c, 'G1'));
    expect(codigoDe(() => quitarFilaSalientes(c, i))).toBe('saliente_filas_minimas');
  });
});

describe('validation of the projections', () => {
  it('a new gauge has the initial table and only its limit is flagged', () => {
    expect(galiboNuevo('X', 'partes_altas').reglas.salientes).toEqual(salientesIniciales());
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'partes_altas');
    expect(problemasDe(c, 'X').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_fuera_de_rango', 0]]);
  });

  it('flags a formula that cannot be read or a value that is not a number, on its cell', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const mal = { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes: { limites: [250], filas: [{ interior: '50/(', exterior: Number.NaN }, { interior: '3.75/V', exterior: 1 }] } } } : g)) };
    expect(problemasDe(mal, 'G1').map((p) => [p.codigo, p.donde.saliente])).toEqual([
      ['saliente_no_valido', { fila: 0, curva: 'interior' }],
      ['saliente_no_valido', { fila: 0, curva: 'exterior' }],
      ['saliente_no_valido', { fila: 1, curva: 'interior' }],
    ]);
  });

  it('a formula with kh without a k_h table is flagged on its cell (a file can bring it, the edit does not allow it)', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const sin = { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes: { ...(g.reglas.salientes as TablaSalientes), filas: [{ interior: '1/R+kh', exterior: 1 }, (g.reglas.salientes as TablaSalientes).filas[1]!] } } } : g)) };
    expect(problemasDe(sin, 'G1').map((p) => [p.codigo, p.donde.saliente])).toEqual([['saliente_sin_kh', { fila: 0, curva: 'interior' }]]);
  });

  it('the number of rows must be the number of limits plus one, and there must be at least one limit', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const con = (salientes: { limites: number[]; filas: { interior: number; exterior: number }[] }) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes } } : g)) });
    expect(problemasDe(con({ limites: [], filas: [{ interior: 1, exterior: 1 }] }), 'G1').map((p) => p.codigo)).toEqual(['salientes_sin_limites']);
    expect(problemasDe(con({ limites: [250], filas: [{ interior: 1, exterior: 1 }] }), 'G1').map((p) => [p.codigo, p.detalle])).toEqual([['salientes_numero_de_filas', '1/2']]);
  });

  it('a limit that stops being greater than R_min, because R_min changes afterwards, is flagged', () => {
    const c = coleccion();
    const subido = escribirDato(c, indiceDe(c, 'G1'), 'Rmin', 300);
    expect(problemasDe(subido, 'G1').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_fuera_de_rango', 0]]);
    expect(problemasDe(subido, 'GA')).toEqual([]); // GA has its data
  });

  it('the problems of a projections cell are flagged on it and do not go to the list', () => {
    for (const codigo of ['salientes_limite_no_valido', 'salientes_limite_no_creciente', 'salientes_limite_fuera_de_rango', 'saliente_no_valido', 'saliente_sin_kh'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    }
    expect(PROBLEMAS_EN_REGLAS.has('salientes_sin_limites')).toBe(false);
    expect(PROBLEMAS_EN_REGLAS.has('salientes_numero_de_filas')).toBe(false);
  });
});

describe('file with projections', () => {
  it('serializing and reading again gives the same collection, with the projections', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('the file requires the projections and rejects the keys it does not know', () => {
    const sin = JSON.parse(TEXTO);
    delete sin.galibos[0].reglas.salientes;
    expect(leerColeccionGalibos(JSON.stringify(sin))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas.salientes', esperado: 'objeto' }] });
    const rara = JSON.parse(TEXTO);
    rara.galibos[0].reglas.salientes.filas[0].centro = 1;
    const lectura = leerColeccionGalibos(JSON.stringify(rara));
    expect(lectura.ok).toBe(false);
  });
});

describe('projections: own or reference to those of another gauge', () => {
  it('a gauge can refer to the table of another with own projections, and it resolves to it', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'G1');
    expect(reglasDe(ref, 'GB').salientes).toEqual({ mismos_salientes_que: 'G1' });
    expect(resolverSalientes(ref, gb)).toEqual({ ok: true, tabla: salientesDe(c, 'G1') });
    expect(problemasDe(ref, 'GB')).toEqual([]); // and the flagged initial table is no longer there
  });

  it('the basic data and the projections each have their own reference: GC can take the data from G1 and the projections from GA', () => {
    const c = coleccion();
    const ref = usarSalientesDe(c, indiceDe(c, 'GC'), 'GA');
    expect(reglasDe(ref, 'GC').datos).toEqual({ mismos_datos_que: 'G1' });
    expect(reglasDe(ref, 'GC').salientes).toEqual({ mismos_salientes_que: 'GA' });
  });

  it('a reference can only be made to a gauge with own projections, and to none if another one refers to this one', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'G1');
    expect(galibosConSalientesReferibles(ref, indiceDe(ref, 'GC'))).not.toContain('GB'); // GB is a reference
    expect(galibosConSalientesReferibles(ref, indiceDe(ref, 'G1'))).toEqual([]); // GB refers to G1
    expect(codigoDe(() => usarSalientesDe(ref, indiceDe(ref, 'GC'), 'GB'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarSalientesDe(c, gb, 'GB'))).toBe('referencia_no_valida');
  });

  it('with a reference the projections are not edited; using own ones copies the table it pointed to', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'GA');
    expect(codigoDe(() => escribirSaliente(ref, gb, 0, 'interior', 1))).toBe('salientes_no_propios');
    expect(codigoDe(() => escribirLimiteSaliente(ref, gb, 0, 300))).toBe('salientes_no_propios');
    expect(codigoDe(() => anadirFilaSalientes(ref, gb))).toBe('salientes_no_propios');
    const propios = usarSalientesPropios(ref, gb);
    expect(reglasDe(propios, 'GB').salientes).toEqual(salientesDe(c, 'GA'));
    expect(usarSalientesPropios(propios, gb)).toBe(propios);
  });

  it('the k_h table follows the projections that are referred to, and when going back to the own table', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const conKh = usarSalientesDe(c, gb, 'GA');
    expect(reglasDe(conKh, 'GB').kh).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(reglasDe(usarSalientesDe(conKh, gb, 'G1'), 'GB').kh).toBeUndefined();
    expect(reglasDe(usarSalientesPropios(conKh, gb), 'GB').kh).toBeDefined(); // the copy carries kh
    // if the gauge they refer to starts carrying kh, the references also have a table
    const g1 = escribirSaliente(usarSalientesDe(c, gb, 'G1'), indiceDe(c, 'G1'), 1, 'interior', '3.75/R+kh');
    expect(reglasDe(g1, 'GB').kh).toBeDefined();
  });

  it('renaming the gauge that is referred to updates the reference, and removing it leaves it flagged', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'G1');
    const renombrado = renombrarGalibo(ref, indiceDe(ref, 'G1'), 'G1b');
    expect(reglasDe(renombrado, 'GB').salientes).toEqual({ mismos_salientes_que: 'G1b' });
    const sin = quitarGalibo(ref, indiceDe(ref, 'G1'));
    expect(problemasDe(sin, 'GB').map((p) => [p.codigo, p.detalle])).toEqual([['salientes_referencia_inexistente', 'G1']]);
    expect(resolverSalientes(sin, indiceDe(sin, 'GB'))).toEqual({ ok: false, error: 'inexistente', galibo: 'G1' });
  });

  it('the validation flags a reference to another reference, and the formulas with kh of the referred table if there is no k_h table', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const cadena = { ...usarSalientesDe(c, gb, 'G1'), galibos: usarSalientesDe(c, gb, 'G1').galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, salientes: { mismos_salientes_que: 'GA' } } } : g)) };
    expect(problemasDe(cadena, 'GB').map((p) => [p.codigo, p.detalle])).toEqual([['salientes_referencia_no_propia', 'G1']]);
    const sinTabla = { ...c, galibos: usarSalientesDe(c, gb, 'GA').galibos.map((g) => (g.nombre === 'GB' ? { ...g, reglas: { datos: g.reglas.datos, salientes: g.reglas.salientes } } : g)) };
    expect(problemasDe(sinTabla, 'GB').map((p) => p.codigo)).toEqual(['saliente_sin_kh', 'saliente_sin_kh', 'saliente_sin_kh', 'saliente_sin_kh']);
  });

  it('the file stores the reference and reads it again, and rejects extra keys', () => {
    const c = usarSalientesDe(coleccion(), indiceDe(coleccion(), 'GB'), 'G1');
    expect(serializarColeccionGalibos(c)).toContain('"mismos_salientes_que": "G1"');
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
    const rara = JSON.parse(serializarColeccionGalibos(c));
    rara.galibos[indiceDe(c, 'GB')].reglas.salientes.otra = 1;
    expect(leerColeccionGalibos(JSON.stringify(rara)).ok).toBe(false);
  });
});
