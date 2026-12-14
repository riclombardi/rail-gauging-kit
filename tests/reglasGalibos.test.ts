import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compilarFormula } from '../src/core/formula';
import { dominioKh, horquillaDe, resolverDatos, valorKh, valorS0 } from '../src/core/galibos/cinematica';
import { CATALOGO_DATOS, datosNulos, esDatoOpcional, esReferencia, usaKh } from '../src/core/galibos/datosBasicos';
import { anadirGalibo, duplicarGalibo, ErrorEdicionGalibos, escribirCoordenada, galiboNuevo, quitarGalibo, renombrarGalibo } from '../src/core/galibos/edicion';
import {
  anadirHorquillaKh,
  escribirDato,
  escribirLimiteKh,
  escribirValorKh,
  galibosReferibles,
  quitarHorquillaKh,
  usarDatosDe,
  usarDatosPropios,
} from '../src/core/galibos/edicionReglas';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { IDS_DATOS, type ColeccionGalibos, type DatosBasicos } from '../src/core/galibos/modelo';
import { salientesIniciales } from '../src/core/galibos/salientes';
import { verticalesIniciales } from '../src/core/galibos/salientesVerticales';
import { PROBLEMAS_EN_REGLAS, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('./datos/galibos-prueba.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

/** The example gauges whose basic data are not known yet: they are at 0 and flagged. */
const SIN_DATOS = ['G2', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16'];

/** The example gauges that have the projections table of the standard; in the others (and their copies) it is at its initial value and flagged. */
const CON_SALIENTES = ['G1', 'GA'];

/** The problems of the collection without the data that are missing in those gauges, to see the others. */
const problemas = (c: ColeccionGalibos) =>
  problemasColeccion(c).filter((p) => {
    const nombre = c.galibos[p.donde.galibo ?? -1]?.nombre ?? '';
    return !(p.codigo === 'dato_no_positivo' && SIN_DATOS.includes(nombre)) && !(p.codigo.startsWith('salientes_') && !CON_SALIENTES.includes(nombre)) && !p.codigo.startsWith('saliente_vertical') && !p.codigo.startsWith('verticales_');
  });

const indiceDe = (c: ColeccionGalibos, nombre: string) => c.galibos.findIndex((g) => g.nombre === nombre);
const codigoDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErrorEdicionGalibos) return e.codigo;
    throw e;
  }
  return 'sin_error';
};
const datosDe = (c: ColeccionGalibos, nombre: string): DatosBasicos => {
  const d = c.galibos[indiceDe(c, nombre)]!.reglas.datos;
  if (esReferencia(d)) throw new Error('it is a reference');
  return d;
};
const khDe = (c: ColeccionGalibos, nombre: string) => c.galibos[indiceDe(c, nombre)]!.reglas.kh;
/** The collection with the projections of GA like those of G1, which carry no kh: so only the s0 of GA decides whether it has a k_h table. */
const salientesSinKh = (c: ColeccionGalibos): ColeccionGalibos => {
  const deG1 = c.galibos[indiceDe(c, 'G1')]!.reglas.salientes;
  return { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GA' ? { ...g, reglas: { ...g.reglas, salientes: deG1 } } : g)) };
};

describe('basic data: the catalogue', () => {
  it('there are thirteen, fixed, and their identifiers are the keys of the JSON', () => {
    expect(CATALOGO_DATOS.map((d) => d.id)).toEqual([...IDS_DATOS]);
    expect(CATALOGO_DATOS).toHaveLength(13);
  });

  it('L, D0, I0, hc0, Dmax, Imax, Ic, lnom, lmax, Rmin and Rvmin are in metres, η0,r in degrees and s0 has no unit', () => {
    const unidad = Object.fromEntries(CATALOGO_DATOS.map((d) => [d.id, d.unidad]));
    expect(unidad.eta0r).toBe('deg');
    expect(unidad.s0).toBeNull();
    expect(Object.entries(unidad).filter(([, u]) => u === 'm')).toHaveLength(11);
  });

  it('only a formula with the term kh carries kh: a number, or a formula without it, does not', () => {
    expect(usaKh('0.4-0.1*kh')).toBe(true);
    expect(usaKh('0.5*kh')).toBe(true);
    expect(usaKh('0.4')).toBe(false);
    expect(usaKh(0.4)).toBe(false);
    expect(usaKh('0.4-(')).toBe(false); // a formula that cannot be read carries nothing
    expect(usaKh('2*3')).toBe(false);
  });
});

describe('rules of the example collection', () => {
  it('G1 has its data (table 36) with s0 = 0,4 and without a k_h table; GA, its own (table 39) with s0 as a function of kh and its k_h table (table 40)', () => {
    const c = coleccion();
    expect(datosDe(c, 'G1')).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.2, Imax: 0.2, Ic: 0.18, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
    expect(khDe(c, 'G1')).toBeUndefined();
    expect(datosDe(c, 'GA').s0).toBe('0.4-0.1*kh');
    expect(khDe(c, 'GA')).toEqual({ limites: [3.25, 3.88], valores: [0, '(hCR-3.25)/0.63', 1] });
  });

  it('GC refers to G1; the others have own data, at 0 for those not yet known', () => {
    const c = coleccion();
    expect(c.galibos[indiceDe(c, 'GC')]!.reglas).toEqual({ datos: { mismos_datos_que: 'G1' }, salientes: salientesIniciales(), salientes_verticales: { mismos_salientes_verticales_que: 'G1' } });
    for (const nombre of SIN_DATOS) expect(datosDe(c, nombre), nombre).toEqual(datosNulos('partes_altas'));
  });

  it('the stored formulas are in canonical form, and only the data of the gauges that do not have them yet are missing', () => {
    const c = coleccion();
    expect(compilarFormula('0,4-0,1*kh', ['kh'])).toMatchObject({ ok: true, canonica: '0.4-0.1*kh' });
    expect(compilarFormula('(hCR-3.25)/0.63', ['hCR'])).toMatchObject({ ok: true, canonica: '(hCR-3.25)/0.63' });
    expect(problemas(c)).toEqual([]);
    const pendientes = problemasColeccion(c).filter((p) => p.codigo === 'dato_no_positivo');
    expect(pendientes).toHaveLength(SIN_DATOS.length * 13);
  });

  it('serializing and reading again gives the same collection, with its rules', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('every gauge has rules: a new gauge starts with own data at 0, and the file requires them', () => {
    expect(galiboNuevo('X', 'partes_altas').reglas).toEqual({ datos: datosNulos('partes_altas'), salientes: salientesIniciales(), ...verticalesIniciales('partes_altas') });
    const sin = JSON.parse(TEXTO);
    delete sin.galibos[0].reglas;
    expect(leerColeccionGalibos(JSON.stringify(sin))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas', esperado: 'objeto' }] });
    expect(coleccion().galibos.every((g) => g.reglas !== undefined)).toBe(true);
  });
});

describe('references: «reference to» another gauge', () => {
  it('they resolve to the data of the gauge they refer to, and own data resolve to themselves', () => {
    const c = coleccion();
    expect(resolverDatos(c, indiceDe(c, 'GC'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
    expect(resolverDatos(c, indiceDe(c, 'G1'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
  });

  it('a reference can only be made to a gauge with own data: a target that does not exist or is another reference does not resolve', () => {
    const c = coleccion();
    const rota = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GC' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'X' } } } : g)) };
    expect(resolverDatos(rota, indiceDe(rota, 'GC'))).toEqual({ ok: false, error: 'inexistente', galibo: 'X' });
    const cadena = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'G2' } } } : g)) };
    expect(resolverDatos(cadena, indiceDe(cadena, 'GC'))).toEqual({ ok: false, error: 'no_propios', galibo: 'G1' });
    expect(problemasColeccion(cadena).filter((p) => p.codigo === 'referencia_no_propia')).toEqual([
      { codigo: 'referencia_no_propia', donde: { galibo: indiceDe(cadena, 'GC') }, detalle: 'G1' },
    ]);
  });

  it('a reference to itself, or a cycle, does not resolve: there are no own data to reach', () => {
    const c = coleccion();
    const a = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GC' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'GC' } } } : g)) };
    expect(resolverDatos(a, indiceDe(a, 'GC')).ok).toBe(false);
    const ciclo = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'GC' } } } : g)) };
    expect(resolverDatos(ciclo, indiceDe(ciclo, 'GC')).ok).toBe(false);
    expect(resolverDatos(ciclo, indiceDe(ciclo, 'G1')).ok).toBe(false);
  });

  it('a gauge can only refer to the others with own data, and to none if another one refers to it', () => {
    const c = coleccion();
    expect(galibosReferibles(c, indiceDe(c, 'G2'))).toEqual(['G1', 'GA', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16']); // without it, without GC (which is a reference)
    expect(galibosReferibles(c, indiceDe(c, 'GC'))).toEqual(['G1', 'G2', 'GA', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16']);
    expect(galibosReferibles(c, indiceDe(c, 'G1'))).toEqual([]); // GC refers to G1: a reference of G1 would be a chain
  });

  it('usarDatosDe rejects the gauge itself, one that does not exist, another reference and whatever would make a chain', () => {
    const c = coleccion();
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G2'), 'G2'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G2'), 'nadie'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G2'), 'GC'))).toBe('referencia_no_valida'); // GC is a reference
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G1'), 'G2'))).toBe('referencia_no_valida'); // GC points to G1
  });

  it('usarDatosDe turns the gauge into a reference, and the data it had are lost', () => {
    const c = coleccion();
    const nuevo = usarDatosDe(c, indiceDe(c, 'GB'), 'G1');
    expect(nuevo.galibos[indiceDe(nuevo, 'GB')]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    expect(resolverDatos(nuevo, indiceDe(nuevo, 'GB'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
    expect(problemas(nuevo)).toEqual([]);
  });

  it('usarDatosPropios from a reference starts with a copy of the data it pointed to; if they were already own, nothing changes', () => {
    const c = coleccion();
    const copia = usarDatosPropios(c, indiceDe(c, 'GC'));
    expect(datosDe(copia, 'GC')).toEqual(datosDe(c, 'G1'));
    expect(datosDe(copia, 'GC')).not.toBe(datosDe(c, 'G1'));
    expect(usarDatosPropios(c, indiceDe(c, 'G1'))).toBe(c);
  });

  it('renaming a gauge updates the references to it, and duplicating a reference copies it', () => {
    const c = coleccion();
    const renombrado = renombrarGalibo(c, indiceDe(c, 'G1'), 'G1 nuevo');
    expect(renombrado.galibos[indiceDe(renombrado, 'GC')]!.reglas.datos).toEqual({ mismos_datos_que: 'G1 nuevo' });
    expect(problemas(renombrado)).toEqual([]);
    const duplicado = duplicarGalibo(c, indiceDe(c, 'GC'));
    expect(duplicado.galibos[indiceDe(duplicado, 'GC 2')]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    expect(problemas(duplicado)).toEqual([]);
  });

  it('removing the gauge another one refers to leaves the reference flagged as a problem', () => {
    const c = coleccion();
    const sinG1 = quitarGalibo(c, indiceDe(c, 'G1'));
    expect(problemas(sinG1)).toEqual([{ codigo: 'referencia_inexistente', donde: { galibo: indiceDe(sinG1, 'GC') }, detalle: 'G1' }]);
  });
});

describe('k_h and s0', () => {
  const c = coleccion();
  const kh = khDe(c, 'GA')!;

  it('table 40: 1 above 3,88, (h − 3,25)/0,63 between 3,25 and 3,88 and 0 below', () => {
    expect(valorKh(kh, 4)).toBe(1);
    expect(valorKh(kh, 3.5)).toBeCloseTo(0.25 / 0.63, 12);
    expect(valorKh(kh, 3)).toBe(0);
  });

  it('each limit belongs to the upper bracket', () => {
    expect(horquillaDe(kh.limites, 3.88)).toBe(2);
    expect(valorKh(kh, 3.88)).toBe(1);
    expect(horquillaDe(kh.limites, 3.25)).toBe(1);
    expect(valorKh(kh, 3.25)).toBe(0);
    expect(horquillaDe(kh.limites, 3.2499)).toBe(0);
    expect(horquillaDe(kh.limites, 3.8799)).toBe(1);
  });

  it('s0 of GA is 0,4 − 0,1·k_h: 0,3 above 3,88, 0,4 below 3,25 and in between, what k_h gives', () => {
    const datos = datosDe(c, 'GA');
    expect(valorS0(datos, kh, 4)).toBeCloseTo(0.3, 12);
    expect(valorS0(datos, kh, 3)).toBeCloseTo(0.4, 12);
    expect(valorS0(datos, kh, 3.5)).toBeCloseTo(0.4 - (0.1 * 0.25) / 0.63, 12);
  });

  it('a numeric s0 depends neither on the height nor on the table, and a formula without a table gives NaN', () => {
    expect(valorS0(datosDe(c, 'G1'), undefined, 3.5)).toBe(0.4);
    expect(valorS0(datosDe(c, 'G1'), kh, 4)).toBe(0.4);
    expect(valorS0(datosDe(c, 'GA'), undefined, 4)).toBeNaN();
  });

  it('with a single limit the two values share the axis', () => {
    expect(valorKh({ limites: [2], valores: ['0.5', 1] }, 1.9)).toBe(0.5);
    expect(valorKh({ limites: [2], valores: ['0.5', 1] }, 2)).toBe(1);
  });
});

describe('fichero: reglas', () => {
  const cambiado = (cambio: (j: any) => void) => {
    const j = JSON.parse(TEXTO);
    cambio(j);
    return JSON.stringify(j);
  };
  const indice = (j: any, nombre: string) => j.galibos.findIndex((g: any) => g.nombre === nombre);

  it('requires all the own basic data, with s0 number or formula, and rejects unknown keys', () => {
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[0].reglas.datos.Rmin))).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas.datos.Rmin', esperado: 'número' }],
    });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.L = '1,5')))).toMatchObject({ ok: false }); // only s0 accepts a formula
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.s0 = '0.5*kh')))).toMatchObject({ ok: true });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.otro = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].reglas.datos.otro' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.calculado = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].reglas.calculado' }] });
  });

  it('a reference only carries the name of the gauge, as text', () => {
    const iGC = indice(JSON.parse(TEXTO), 'GC');
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGC].reglas.datos.L = 1)))).toEqual({
      ok: false,
      errores: [{ codigo: 'clave_desconocida', ruta: `$.galibos[${iGC}].reglas.datos.L` }],
    });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGC].reglas.datos.mismos_datos_que = 3)))).toMatchObject({ ok: false });
  });

  it('the k_h table carries limits and values, numbers or formulas', () => {
    const iGA = indice(JSON.parse(TEXTO), 'GA');
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGA].reglas.kh.limites = ['3,25', 3.88])))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGA].reglas.kh.valores[0] = true)))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[iGA].reglas.kh.valores))).toMatchObject({ ok: false });
  });
});

describe('edits of the basic data', () => {
  it('escribirDato changes only that datum, accepts positive numbers and rejects the rest', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    expect(datosDe(escribirDato(c, i, 'Rmin', 120), 'G1')).toEqual({ ...datosDe(c, 'G1'), Rmin: 120 });
    expect(datosDe(c, 'G1').Rmin).toBe(150);
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', 0))).toBe('dato_no_positivo');
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', -1))).toBe('dato_no_positivo');
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirDato(c, i, 'zz' as never, 1))).toBe('dato_desconocido');
  });

  it('only s0 accepts a formula (in kh): the other data are numeric', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    for (const { id } of CATALOGO_DATOS.filter((d) => d.id !== 's0')) {
      expect(codigoDe(() => escribirDato(c, i, id, '2*kh')), id).toBe('valor_no_valido');
    }
    expect(datosDe(escribirDato(c, i, 's0', '0,5 - 0,2*kh'), 'G1').s0).toBe('0.5-0.2*kh');
  });

  it('s0 rejects a variable that is not kh and a formula that cannot be read, and becomes a number again if one is written', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    expect(codigoDe(() => escribirDato(c, i, 's0', '0,5-0,2*hCR'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirDato(c, i, 's0', '0,5-('))).toBe('formula_no_valida');
    expect(datosDe(escribirDato(c, i, 's0', 0.45), 'GA').s0).toBe(0.45);
  });

  it('the data of a gauge that refers to another are not written', () => {
    const c = coleccion();
    expect(codigoDe(() => escribirDato(c, indiceDe(c, 'GC'), 'L', 2))).toBe('datos_no_propios');
  });
});

describe('the k_h table exists if and only if s0 carries kh', () => {
  it('writing a formula with kh in s0 creates the table, with a limit at the bottom end that is flagged until changed', () => {
    const c = coleccion();
    const nuevo = escribirDato(c, indiceDe(c, 'G1'), 's0', '0.4-0.1*kh');
    expect(khDe(nuevo, 'G1')).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(problemas(nuevo).filter((p) => p.donde.galibo === indiceDe(nuevo, 'G1')).map((p) => p.codigo)).toEqual(['kh_limite_fuera_de_rango']);
  });

  it('it also creates it for the gauges that refer to that one: GC, which points to G1, has a table if the s0 of G1 carries kh', () => {
    const c = coleccion();
    expect(khDe(c, 'GC')).toBeUndefined();
    const nuevo = escribirDato(c, indiceDe(c, 'G1'), 's0', '0.4-0.1*kh');
    expect(khDe(nuevo, 'GC')).toEqual({ limites: [0.4], valores: [0, 0] });
  });

  it('writing a number, or a formula without kh, in s0 removes the table (if the projections do not carry kh either)', () => {
    const c = salientesSinKh(coleccion());
    const i = indiceDe(c, 'GA');
    expect(khDe(escribirDato(c, i, 's0', 0.4), 'GA')).toBeUndefined();
    expect(khDe(escribirDato(c, i, 's0', '0.4+0.1*2'), 'GA')).toBeUndefined();
    expect(khDe(escribirDato(c, i, 's0', '0.5-0.1*kh'), 'GA')).toEqual(khDe(c, 'GA')); // and if it still carries kh, the table stays as it was
  });

  it('a gauge that starts referring to GA has a table (its own), and if it goes back to own data with an s0 without kh, it loses it', () => {
    const c = coleccion();
    const ref = usarDatosDe(c, indiceDe(c, 'GB'), 'GA');
    expect(khDe(ref, 'GB')).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(khDe(ref, 'GA')).toEqual(khDe(c, 'GA')); // the table of GA is not touched: each gauge has its own
    const aG1 = usarDatosDe(ref, indiceDe(ref, 'GB'), 'G1');
    expect(khDe(aG1, 'GB')).toBeUndefined();
    const propios = usarDatosPropios(ref, indiceDe(ref, 'GB')); // copies the s0 of GA, which carries kh
    expect(khDe(propios, 'GB')).toEqual({ limites: [0.4], valores: [0, 0] });
  });

  it('the pantograph has no k_h table, so its s0 cannot carry kh', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'pantografo');
    expect(codigoDe(() => escribirDato(c, 0, 's0', '0.4-0.1*kh'))).toBe('kh_no_aplicable');
    expect(datosDe(escribirDato(c, 0, 's0', 0.4), 'X').s0).toBe(0.4);
  });

  it('the lower parts do have a k_h table: it appears when writing kh in s0, with its first limit at the bottom end (0)', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'partes_bajas');
    expect(c.galibos[0]!.reglas.kh).toBeUndefined();
    const con = escribirDato(c, 0, 's0', '0.4-0.1*kh');
    expect(con.galibos[0]!.reglas.kh).toEqual({ limites: [0], valores: [0, 0] });
    expect(problemas(con).map((p) => p.codigo)).toContain('kh_limite_fuera_de_rango'); // the limit at 0 is flagged until it is written
    expect(escribirDato(con, 0, 's0', 0.4).galibos[0]!.reglas.kh).toBeUndefined();
  });

  it('the validation flags a table that is missing or superfluous, which cannot happen by editing but can in a file', () => {
    const c = salientesSinKh(coleccion());
    const iGA = indiceDe(c, 'GA');
    const sinTabla = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...g, reglas: { datos: g.reglas.datos, salientes: g.reglas.salientes } } : g)) };
    expect(problemas(sinTabla).map((p) => [p.codigo, p.donde.dato])).toEqual([['s0_sin_kh', 's0']]);
    const iG1 = indiceDe(c, 'G1');
    const deMas = { ...c, galibos: c.galibos.map((g, k) => (k === iG1 ? { ...g, reglas: { ...g.reglas, kh: { limites: [3], valores: [0, 1] } } } : g)) };
    expect(problemas(deMas).map((p) => [p.codigo, p.donde.galibo])).toEqual([['kh_sin_uso', iG1]]);
  });
});

describe('edits of the k_h table', () => {
  const c = coleccion();
  const i = indiceDe(c, 'GA');

  it('a limit of the table must stay between the previous and the next one', () => {
    expect(escribirLimiteKh(c, i, 0, 3.3).galibos[i]!.reglas.kh!.limites).toEqual([3.3, 3.88]);
    expect(codigoDe(() => escribirLimiteKh(c, i, 0, 3.88))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteKh(c, i, 1, 3.25))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteKh(c, i, 5, 3.5))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirLimiteKh(c, i, 0, Number.NaN))).toBe('valor_no_valido');
  });

  it('without a table there are no limits or values to write', () => {
    const j = indiceDe(c, 'G1');
    expect(codigoDe(() => escribirLimiteKh(c, j, 0, 3))).toBe('sin_kh');
    expect(codigoDe(() => escribirValorKh(c, j, 0, 1))).toBe('sin_kh');
  });

  it('the value of a bracket is a number or a formula in hCR, in canonical form', () => {
    expect(escribirValorKh(c, i, 1, '(hCR - 3,25) / 0,7').galibos[i]!.reglas.kh!.valores[1]).toBe('(hCR-3.25)/0.7');
    expect(escribirValorKh(c, i, 0, 0.1).galibos[i]!.reglas.kh!.valores[0]).toBe(0.1);
    expect(codigoDe(() => escribirValorKh(c, i, 1, 'kh*2'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirValorKh(c, i, 9, 1))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirValorKh(c, i, 0, Number.POSITIVE_INFINITY))).toBe('valor_no_valido');
  });

  it('adding a bracket copies the top one (and is flagged until its limit is changed); removing deletes the top one and leaves at least two', () => {
    const mas = anadirHorquillaKh(c, i);
    expect(mas.galibos[i]!.reglas.kh).toEqual({ limites: [3.25, 3.88, 3.88], valores: [0, '(hCR-3.25)/0.63', 1, 1] });
    expect(problemas(mas).map((p) => p.codigo)).toEqual(['kh_limite_no_creciente']);
    expect(escribirLimiteKh(mas, i, 2, 4.2).galibos[i]!.reglas.kh!.limites).toEqual([3.25, 3.88, 4.2]);
    expect(quitarHorquillaKh(mas, i).galibos[i]!.reglas.kh).toEqual(c.galibos[i]!.reglas.kh);
    const una = quitarHorquillaKh(c, i);
    expect(una.galibos[i]!.reglas.kh).toEqual({ limites: [3.25], valores: [0, '(hCR-3.25)/0.63'] });
    expect(codigoDe(() => quitarHorquillaKh(una, i))).toBe('kh_limites_minimos');
  });
});

describe('problems of the rules', () => {
  it('own basic data must be positive numbers, and those of a reference are checked in the gauge they come from', () => {
    const c = coleccion();
    const nuevo = anadirGalibo(c, 'nuevo', 'partes_altas');
    const i = nuevo.galibos.length - 1;
    const delNuevo = problemasColeccion(nuevo).filter((p) => p.donde.galibo === i && p.codigo === 'dato_no_positivo');
    expect(delNuevo).toHaveLength(13);
    expect(delNuevo.map((p) => p.donde.dato)).toEqual([...IDS_DATOS]);
    const gc = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { ...datosDe(c, 'G1'), Ic: -1 } } } : g)) };
    expect(problemas(gc).map((p) => [p.codigo, p.donde.galibo, p.donde.dato])).toEqual([['dato_no_positivo', indiceDe(gc, 'G1'), 'Ic']]);
  });

  it('flags a formula that cannot be read, a limit that does not increase and a bracket value that is not valid', () => {
    const c = salientesSinKh(coleccion());
    const i = indiceDe(c, 'GA');
    const mal = {
      ...c,
      galibos: c.galibos.map((g, k) =>
        k === i ? { ...g, reglas: { ...g.reglas, datos: { ...datosDe(c, 'GA'), s0: '0.4-(' }, kh: { limites: [3.88, 3.25], valores: [0, 'kh+1', Number.NaN] } } } : g,
      ),
    };
    expect(problemas(mal).map((p) => [p.codigo, p.donde.dato ?? p.donde.limite ?? p.donde.horquilla])).toEqual([
      ['formula_no_valida', 's0'],
      ['kh_sin_uso', undefined], // a formula that cannot be read does not carry kh, so the table is superfluous
      ['kh_limite_no_creciente', 1],
      ['kh_valor_no_valido', 1],
      ['kh_valor_no_valido', 2],
    ]);
  });

  it('the k_h table needs one more value than limits, and at least one limit', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    const con = (kh: { limites: number[]; valores: (number | string)[] }) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, kh } } : g)) });
    expect(problemas(con({ limites: [], valores: [1] })).map((p) => p.codigo)).toEqual(['kh_sin_limites']);
    expect(problemas(con({ limites: [3.25], valores: [0, 1, 1] })).map((p) => [p.codigo, p.detalle])).toEqual([['kh_numero_de_valores', '3/2']]);
  });

  it('the problems of a cell are flagged on it, and the others go in the list', () => {
    for (const codigo of ['dato_no_positivo', 'dato_no_valido', 'formula_no_valida', 's0_sin_kh', 'kh_limite_no_creciente', 'kh_limite_no_valido', 'kh_limite_fuera_de_rango', 'kh_valor_no_valido'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    }
    for (const codigo of ['referencia_inexistente', 'referencia_no_propia', 'kh_sin_uso', 'kh_sin_limites', 'kh_numero_de_valores', 'kh_no_aplicable'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(false);
    }
  });
});

describe('domain of the k_h table', () => {
  const c = coleccion();
  const iGA = indiceDe(c, 'GA');

  it('it goes from 0,4 m to the PT height, and is different for each gauge', () => {
    expect(dominioKh(c.galibos[iGA]!)).toEqual({ min: 0.4, max: 4.35 });
    expect(dominioKh(c.galibos[indiceDe(c, 'GC')]!)).toEqual({ min: 0.4, max: 4.7 });
    expect(dominioKh(c.galibos[indiceDe(c, 'G1')]!)).toEqual({ min: 0.4, max: 4.31 });
  });

  it('the top end follows the PT height when the points of the gauge change', () => {
    const subido = escribirCoordenada(c, iGA, 6, 'h', 4.5);
    expect(dominioKh(subido.galibos[iGA]!)).toEqual({ min: 0.4, max: 4.5 });
  });

  it('the domain is from 0,4 m to the PT in the upper parts and from 0 to 0,4 m in the lower ones; the pantograph has none, nor do upper parts without valid points', () => {
    const ga = c.galibos[iGA]!;
    expect(dominioKh({ ...ga, tipo: 'partes_bajas' })).toEqual({ min: 0, max: 0.4 });
    expect(dominioKh({ ...ga, tipo: 'pantografo' })).toBeNull();
    expect(dominioKh({ ...ga, puntos: [] })).toBeNull();
  });

  it('the limits of the table must fall inside the domain, without reaching its ends', () => {
    expect(escribirLimiteKh(c, iGA, 0, 3.3).galibos[iGA]!.reglas.kh!.limites[0]).toBe(3.3);
    expect(escribirLimiteKh(c, iGA, 0, 0.41).galibos[iGA]!.reglas.kh!.limites[0]).toBe(0.41);
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 0, 0.4))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 0, 0.3))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 1, 4.35))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 1, 5))).toBe('kh_limite_fuera_de_rango');
    expect(escribirLimiteKh(c, iGA, 1, 4.34).galibos[iGA]!.reglas.kh!.limites[1]).toBe(4.34);
  });

  it('the validation flags a limit outside the domain, also if the points change afterwards, and the example collection has none', () => {
    expect(problemas(c)).toEqual([]);
    const ga = c.galibos[iGA]!;
    const bajado = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...ga, puntos: ga.puntos.map((p) => ({ ...p, h: Math.min(p.h, 3.5) })) } : g)) }; // the PT height goes down to 3,5 and the limit 3,88 falls outside
    expect(problemas(bajado).filter((p) => p.codigo === 'kh_limite_fuera_de_rango').map((p) => p.donde.limite)).toEqual([1]);
    const mal = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...g, reglas: { ...g.reglas, kh: { limites: [0.4, 5], valores: [0, 1, 2] } } } : g)) };
    expect(problemas(mal).map((p) => [p.codigo, p.donde.limite])).toEqual([['kh_limite_fuera_de_rango', 0], ['kh_limite_fuera_de_rango', 1]]);
  });

  it('the pantograph has no k_h table: a table in that type is flagged', () => {
    const bajas = anadirGalibo(c, 'bajo', 'pantografo');
    const i = bajas.galibos.length - 1;
    const conKh = { ...bajas, galibos: bajas.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, datos: datosDe(c, 'G1'), kh: { limites: [5], valores: [0, 1] } } } : g)) };
    expect(problemas(conKh).map((p) => p.codigo)).toContain('kh_no_aplicable');
    expect(codigoDe(() => escribirLimiteKh(conKh, i, 0, 0.3))).toBe('kh_no_aplicable');
  });
});

describe('gauges with the same name in different types', () => {
  /** A lower-parts G1, with another upper-parts G1 already in the collection. */
  function conG1Bajo(): ColeccionGalibos {
    const c = anadirGalibo(coleccion(), 'G1', 'partes_bajas');
    return { ...c, galibos: c.galibos.map((g) => (g.tipo === 'partes_bajas' ? { ...g, reglas: { ...g.reglas, datos: { ...datosNulos('partes_bajas'), Rmin: 100 } } } : g)) };
  }

  it('references are between gauges of the same type: a name points to the one of the type of the gauge that uses it', () => {
    const c = conG1Bajo();
    const iBajo = c.galibos.findIndex((g) => g.tipo === 'partes_bajas');
    const otro = anadirGalibo(c, 'otro bajo', 'partes_bajas');
    const iOtro = otro.galibos.length - 1;
    const ref = usarDatosDe(otro, iOtro, 'G1');
    expect(resolverDatos(ref, iOtro)).toEqual({ ok: true, datos: { ...datosNulos('partes_bajas'), Rmin: 100 } }); // the G1 of the lower parts, not that of the upper ones
    expect(galibosReferibles(otro, iOtro)).toEqual(['G1']);
    expect(galibosReferibles(otro, indiceDe(otro, 'GC'))).not.toContain('otro bajo');
    expect(galibosReferibles(c, iBajo)).toEqual([]);
  });

  it('an upper-parts gauge cannot refer to a lower-parts one, and renaming only updates the references of its type', () => {
    const c = conG1Bajo();
    const iAlto = indiceDe(c, 'GC'); // reference to the upper G1
    const iBajo = c.galibos.findIndex((g) => g.tipo === 'partes_bajas');
    expect(codigoDe(() => usarDatosDe(c, iAlto, 'otro'))).toBe('referencia_no_valida');
    const renombrado = renombrarGalibo(c, iBajo, 'G1 bajo');
    expect(renombrado.galibos[iAlto]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    const alto = renombrarGalibo(c, indiceDe(c, 'G1'), 'G1 alto');
    expect(alto.galibos[iAlto]!.reglas.datos).toEqual({ mismos_datos_que: 'G1 alto' });
  });
});

describe('Ic is optional only in the lower parts', () => {
  const nuevo = (tipo: 'partes_altas' | 'partes_bajas' | 'pantografo') => anadirGalibo({ ...coleccion(), galibos: [] }, 'X', tipo);

  it('only Ic, and only in the lower parts, can be missing', () => {
    expect(esDatoOpcional('partes_bajas', 'Ic')).toBe(true);
    expect(esDatoOpcional('partes_altas', 'Ic')).toBe(false);
    expect(esDatoOpcional('pantografo', 'Ic')).toBe(false);
    for (const id of CATALOGO_DATOS.map((d) => d.id).filter((id) => id !== 'Ic')) expect(esDatoOpcional('partes_bajas', id), id).toBe(false);
  });

  it('a new lower-parts gauge starts without Ic and that is not flagged; in the other types it starts at 0 and is flagged', () => {
    expect('Ic' in datosNulos('partes_bajas')).toBe(false);
    expect(problemas(nuevo('partes_bajas')).filter((p) => p.donde.dato === 'Ic')).toEqual([]);
    for (const tipo of ['partes_altas', 'pantografo'] as const) {
      expect(datosNulos(tipo).Ic, tipo).toBe(0);
      expect(problemas(nuevo(tipo)).filter((p) => p.donde.dato === 'Ic').map((p) => p.codigo), tipo).toEqual(['dato_no_positivo']);
    }
  });

  it('it is written like any datum (positive); in the lower parts it is removed with null, and in the other types and for the other data it is not', () => {
    const bajas = nuevo('partes_bajas');
    const con = escribirDato(bajas, 0, 'Ic', 0.175);
    expect(datosDe(con, 'X').Ic).toBe(0.175);
    expect(codigoDe(() => escribirDato(bajas, 0, 'Ic', -1))).toBe('dato_no_positivo');
    expect('Ic' in datosDe(escribirDato(con, 0, 'Ic', null), 'X')).toBe(false);
    expect(codigoDe(() => escribirDato(bajas, 0, 'L', null))).toBe('dato_obligatorio');
    expect(codigoDe(() => escribirDato(nuevo('partes_altas'), 0, 'Ic', null))).toBe('dato_obligatorio');
  });

  it('the lower-parts file is read with or without Ic, and saved again the same; in the upper parts it is required', () => {
    const bajas = nuevo('partes_bajas');
    for (const c of [bajas, escribirDato(bajas, 0, 'Ic', 0.175)]) expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
    const altas = JSON.parse(TEXTO);
    delete altas.galibos[0].reglas.datos.Ic;
    expect(leerColeccionGalibos(JSON.stringify(altas)).ok).toBe(false);
  });
});
