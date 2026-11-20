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

/** Los gálibos de ejemplo de los que aún no se conocen los datos básicos: están a 0 y se señalan. */
const SIN_DATOS = ['G2', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16'];

/** Los gálibos de ejemplo que tienen la tabla de salientes de la norma; en los demás (y en sus copias) está en su valor inicial y se señala. */
const CON_SALIENTES = ['G1', 'GA'];

/** Los problemas de la colección sin los datos que faltan en esos gálibos, para ver los demás. */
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
  if (esReferencia(d)) throw new Error('es una referencia');
  return d;
};
const khDe = (c: ColeccionGalibos, nombre: string) => c.galibos[indiceDe(c, nombre)]!.reglas.kh;
/** La colección con los salientes de GA como los de G1, que no llevan kh: así solo el s0 de GA decide si tiene tabla de k_h. */
const salientesSinKh = (c: ColeccionGalibos): ColeccionGalibos => {
  const deG1 = c.galibos[indiceDe(c, 'G1')]!.reglas.salientes;
  return { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GA' ? { ...g, reglas: { ...g.reglas, salientes: deG1 } } : g)) };
};

describe('datos básicos: el catálogo', () => {
  it('son trece, fijos, y sus identificadores son las claves del JSON', () => {
    expect(CATALOGO_DATOS.map((d) => d.id)).toEqual([...IDS_DATOS]);
    expect(CATALOGO_DATOS).toHaveLength(13);
  });

  it('L, D0, I0, hc0, Dmax, Imax, Ic, lnom, lmax, Rmin y Rvmin van en metros, η0,r en grados y s0 no tiene unidad', () => {
    const unidad = Object.fromEntries(CATALOGO_DATOS.map((d) => [d.id, d.unidad]));
    expect(unidad.eta0r).toBe('deg');
    expect(unidad.s0).toBeNull();
    expect(Object.entries(unidad).filter(([, u]) => u === 'm')).toHaveLength(11);
  });

  it('solo una fórmula con el término kh lleva kh: un número, o una fórmula sin él, no', () => {
    expect(usaKh('0.4-0.1*kh')).toBe(true);
    expect(usaKh('0.5*kh')).toBe(true);
    expect(usaKh('0.4')).toBe(false);
    expect(usaKh(0.4)).toBe(false);
    expect(usaKh('0.4-(')).toBe(false); // una fórmula que no se lee no lleva nada
    expect(usaKh('2*3')).toBe(false);
  });
});

describe('reglas de la colección de ejemplo', () => {
  it('G1 tiene sus datos (tabla 36) con s0 = 0,4 y sin tabla de k_h; GA, los suyos (tabla 39) con s0 en función de kh y su tabla de k_h (tabla 40)', () => {
    const c = coleccion();
    expect(datosDe(c, 'G1')).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.2, Imax: 0.2, Ic: 0.18, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
    expect(khDe(c, 'G1')).toBeUndefined();
    expect(datosDe(c, 'GA').s0).toBe('0.4-0.1*kh');
    expect(khDe(c, 'GA')).toEqual({ limites: [3.25, 3.88], valores: [0, '(hCR-3.25)/0.63', 1] });
  });

  it('GC hace referencia a G1; los demás tienen datos propios, a 0 los que aún no se conocen', () => {
    const c = coleccion();
    expect(c.galibos[indiceDe(c, 'GC')]!.reglas).toEqual({ datos: { mismos_datos_que: 'G1' }, salientes: salientesIniciales(), salientes_verticales: { mismos_salientes_verticales_que: 'G1' } });
    for (const nombre of SIN_DATOS) expect(datosDe(c, nombre), nombre).toEqual(datosNulos('partes_altas'));
  });

  it('las fórmulas guardadas están en forma canónica, y solo faltan los datos de los gálibos que aún no los tienen', () => {
    const c = coleccion();
    expect(compilarFormula('0,4-0,1*kh', ['kh'])).toMatchObject({ ok: true, canonica: '0.4-0.1*kh' });
    expect(compilarFormula('(hCR-3.25)/0.63', ['hCR'])).toMatchObject({ ok: true, canonica: '(hCR-3.25)/0.63' });
    expect(problemas(c)).toEqual([]);
    const pendientes = problemasColeccion(c).filter((p) => p.codigo === 'dato_no_positivo');
    expect(pendientes).toHaveLength(SIN_DATOS.length * 13);
  });

  it('serializar y volver a leer da la misma colección, con sus reglas', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('todo gálibo tiene reglas: un gálibo nuevo empieza con datos propios a 0, y el fichero las exige', () => {
    expect(galiboNuevo('X', 'partes_altas').reglas).toEqual({ datos: datosNulos('partes_altas'), salientes: salientesIniciales(), ...verticalesIniciales('partes_altas') });
    const sin = JSON.parse(TEXTO);
    delete sin.galibos[0].reglas;
    expect(leerColeccionGalibos(JSON.stringify(sin))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas', esperado: 'objeto' }] });
    expect(coleccion().galibos.every((g) => g.reglas !== undefined)).toBe(true);
  });
});

describe('referencias: «referencia a» otro gálibo', () => {
  it('se resuelven a los datos del gálibo al que se refieren, y unos datos propios se resuelven a sí mismos', () => {
    const c = coleccion();
    expect(resolverDatos(c, indiceDe(c, 'GC'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
    expect(resolverDatos(c, indiceDe(c, 'G1'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
  });

  it('solo se puede hacer referencia a un gálibo con datos propios: un destino que no existe o que es otra referencia no se resuelve', () => {
    const c = coleccion();
    const rota = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GC' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'X' } } } : g)) };
    expect(resolverDatos(rota, indiceDe(rota, 'GC'))).toEqual({ ok: false, error: 'inexistente', galibo: 'X' });
    const cadena = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'G2' } } } : g)) };
    expect(resolverDatos(cadena, indiceDe(cadena, 'GC'))).toEqual({ ok: false, error: 'no_propios', galibo: 'G1' });
    expect(problemasColeccion(cadena).filter((p) => p.codigo === 'referencia_no_propia')).toEqual([
      { codigo: 'referencia_no_propia', donde: { galibo: indiceDe(cadena, 'GC') }, detalle: 'G1' },
    ]);
  });

  it('una referencia a sí mismo, o un ciclo, no se resuelve: no hay datos propios a los que llegar', () => {
    const c = coleccion();
    const a = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GC' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'GC' } } } : g)) };
    expect(resolverDatos(a, indiceDe(a, 'GC')).ok).toBe(false);
    const ciclo = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'GC' } } } : g)) };
    expect(resolverDatos(ciclo, indiceDe(ciclo, 'GC')).ok).toBe(false);
    expect(resolverDatos(ciclo, indiceDe(ciclo, 'G1')).ok).toBe(false);
  });

  it('un gálibo solo puede hacer referencia a los demás con datos propios, y a ninguno si otro se refiere a él', () => {
    const c = coleccion();
    expect(galibosReferibles(c, indiceDe(c, 'G2'))).toEqual(['G1', 'GA', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16']); // sin él, sin GC (que es una referencia)
    expect(galibosReferibles(c, indiceDe(c, 'GC'))).toEqual(['G1', 'G2', 'GA', 'GB', 'GEA16', 'GEB16', 'GEC16', 'GHE16']);
    expect(galibosReferibles(c, indiceDe(c, 'G1'))).toEqual([]); // GC hace referencia a G1: una referencia de G1 sería una cadena
  });

  it('usarDatosDe rechaza al propio gálibo, uno que no existe, otra referencia y lo que haría una cadena', () => {
    const c = coleccion();
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G2'), 'G2'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G2'), 'nadie'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G2'), 'GC'))).toBe('referencia_no_valida'); // GC es una referencia
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G1'), 'G2'))).toBe('referencia_no_valida'); // GC remite a G1
  });

  it('usarDatosDe cambia el gálibo a una referencia, y los datos que tenía se pierden', () => {
    const c = coleccion();
    const nuevo = usarDatosDe(c, indiceDe(c, 'GB'), 'G1');
    expect(nuevo.galibos[indiceDe(nuevo, 'GB')]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    expect(resolverDatos(nuevo, indiceDe(nuevo, 'GB'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
    expect(problemas(nuevo)).toEqual([]);
  });

  it('usarDatosPropios desde una referencia empieza con una copia de los datos a los que remitía; si ya eran propios, no cambia nada', () => {
    const c = coleccion();
    const copia = usarDatosPropios(c, indiceDe(c, 'GC'));
    expect(datosDe(copia, 'GC')).toEqual(datosDe(c, 'G1'));
    expect(datosDe(copia, 'GC')).not.toBe(datosDe(c, 'G1'));
    expect(usarDatosPropios(c, indiceDe(c, 'G1'))).toBe(c);
  });

  it('renombrar un gálibo actualiza las referencias a él, y duplicar una referencia la copia', () => {
    const c = coleccion();
    const renombrado = renombrarGalibo(c, indiceDe(c, 'G1'), 'G1 nuevo');
    expect(renombrado.galibos[indiceDe(renombrado, 'GC')]!.reglas.datos).toEqual({ mismos_datos_que: 'G1 nuevo' });
    expect(problemas(renombrado)).toEqual([]);
    const duplicado = duplicarGalibo(c, indiceDe(c, 'GC'));
    expect(duplicado.galibos[indiceDe(duplicado, 'GC 2')]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    expect(problemas(duplicado)).toEqual([]);
  });

  it('quitar el gálibo al que se refiere otro deja la referencia señalada como problema', () => {
    const c = coleccion();
    const sinG1 = quitarGalibo(c, indiceDe(c, 'G1'));
    expect(problemas(sinG1)).toEqual([{ codigo: 'referencia_inexistente', donde: { galibo: indiceDe(sinG1, 'GC') }, detalle: 'G1' }]);
  });
});

describe('k_h y s0', () => {
  const c = coleccion();
  const kh = khDe(c, 'GA')!;

  it('la tabla 40: 1 por encima de 3,88, (h − 3,25)/0,63 entre 3,25 y 3,88 y 0 por debajo', () => {
    expect(valorKh(kh, 4)).toBe(1);
    expect(valorKh(kh, 3.5)).toBeCloseTo(0.25 / 0.63, 12);
    expect(valorKh(kh, 3)).toBe(0);
  });

  it('cada límite pertenece a la horquilla de arriba', () => {
    expect(horquillaDe(kh.limites, 3.88)).toBe(2);
    expect(valorKh(kh, 3.88)).toBe(1);
    expect(horquillaDe(kh.limites, 3.25)).toBe(1);
    expect(valorKh(kh, 3.25)).toBe(0);
    expect(horquillaDe(kh.limites, 3.2499)).toBe(0);
    expect(horquillaDe(kh.limites, 3.8799)).toBe(1);
  });

  it('s0 de GA es 0,4 − 0,1·k_h: 0,3 por encima de 3,88, 0,4 por debajo de 3,25 y entre medias, lo que da k_h', () => {
    const datos = datosDe(c, 'GA');
    expect(valorS0(datos, kh, 4)).toBeCloseTo(0.3, 12);
    expect(valorS0(datos, kh, 3)).toBeCloseTo(0.4, 12);
    expect(valorS0(datos, kh, 3.5)).toBeCloseTo(0.4 - (0.1 * 0.25) / 0.63, 12);
  });

  it('s0 numérico no depende de la altura ni de la tabla, y una fórmula sin tabla da NaN', () => {
    expect(valorS0(datosDe(c, 'G1'), undefined, 3.5)).toBe(0.4);
    expect(valorS0(datosDe(c, 'G1'), kh, 4)).toBe(0.4);
    expect(valorS0(datosDe(c, 'GA'), undefined, 4)).toBeNaN();
  });

  it('con un solo límite los dos valores se reparten el eje', () => {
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

  it('exige todos los datos básicos propios, con s0 número o fórmula, y rechaza claves desconocidas', () => {
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[0].reglas.datos.Rmin))).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas.datos.Rmin', esperado: 'número' }],
    });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.L = '1,5')))).toMatchObject({ ok: false }); // solo s0 admite una fórmula
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.s0 = '0.5*kh')))).toMatchObject({ ok: true });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.otro = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].reglas.datos.otro' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.calculado = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].reglas.calculado' }] });
  });

  it('una referencia solo lleva el nombre del gálibo, como texto', () => {
    const iGC = indice(JSON.parse(TEXTO), 'GC');
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGC].reglas.datos.L = 1)))).toEqual({
      ok: false,
      errores: [{ codigo: 'clave_desconocida', ruta: `$.galibos[${iGC}].reglas.datos.L` }],
    });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGC].reglas.datos.mismos_datos_que = 3)))).toMatchObject({ ok: false });
  });

  it('la tabla de k_h lleva límites y valores, números o fórmulas', () => {
    const iGA = indice(JSON.parse(TEXTO), 'GA');
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGA].reglas.kh.limites = ['3,25', 3.88])))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGA].reglas.kh.valores[0] = true)))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[iGA].reglas.kh.valores))).toMatchObject({ ok: false });
  });
});

describe('ediciones de los datos básicos', () => {
  it('escribirDato cambia solo ese dato, acepta números positivos y rechaza lo demás', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    expect(datosDe(escribirDato(c, i, 'Rmin', 120), 'G1')).toEqual({ ...datosDe(c, 'G1'), Rmin: 120 });
    expect(datosDe(c, 'G1').Rmin).toBe(150);
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', 0))).toBe('dato_no_positivo');
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', -1))).toBe('dato_no_positivo');
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirDato(c, i, 'zz' as never, 1))).toBe('dato_desconocido');
  });

  it('solo s0 admite una fórmula (en kh): los demás datos son numéricos', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    for (const { id } of CATALOGO_DATOS.filter((d) => d.id !== 's0')) {
      expect(codigoDe(() => escribirDato(c, i, id, '2*kh')), id).toBe('valor_no_valido');
    }
    expect(datosDe(escribirDato(c, i, 's0', '0,5 - 0,2*kh'), 'G1').s0).toBe('0.5-0.2*kh');
  });

  it('s0 rechaza una variable que no es kh y una fórmula que no se lee, y vuelve a ser un número si se escribe uno', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    expect(codigoDe(() => escribirDato(c, i, 's0', '0,5-0,2*hCR'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirDato(c, i, 's0', '0,5-('))).toBe('formula_no_valida');
    expect(datosDe(escribirDato(c, i, 's0', 0.45), 'GA').s0).toBe(0.45);
  });

  it('no se escriben datos de un gálibo que hace referencia a otro', () => {
    const c = coleccion();
    expect(codigoDe(() => escribirDato(c, indiceDe(c, 'GC'), 'L', 2))).toBe('datos_no_propios');
  });
});

describe('la tabla de k_h existe si y solo si s0 lleva kh', () => {
  it('escribir una fórmula con kh en s0 crea la tabla, con un límite en el extremo de abajo que se señala hasta cambiarlo', () => {
    const c = coleccion();
    const nuevo = escribirDato(c, indiceDe(c, 'G1'), 's0', '0.4-0.1*kh');
    expect(khDe(nuevo, 'G1')).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(problemas(nuevo).filter((p) => p.donde.galibo === indiceDe(nuevo, 'G1')).map((p) => p.codigo)).toEqual(['kh_limite_fuera_de_rango']);
  });

  it('también la crea para los gálibos que hacen referencia a ese: GC, que remite a G1, tiene tabla si el s0 de G1 lleva kh', () => {
    const c = coleccion();
    expect(khDe(c, 'GC')).toBeUndefined();
    const nuevo = escribirDato(c, indiceDe(c, 'G1'), 's0', '0.4-0.1*kh');
    expect(khDe(nuevo, 'GC')).toEqual({ limites: [0.4], valores: [0, 0] });
  });

  it('escribir un número, o una fórmula sin kh, en s0 quita la tabla (si los salientes tampoco llevan kh)', () => {
    const c = salientesSinKh(coleccion());
    const i = indiceDe(c, 'GA');
    expect(khDe(escribirDato(c, i, 's0', 0.4), 'GA')).toBeUndefined();
    expect(khDe(escribirDato(c, i, 's0', '0.4+0.1*2'), 'GA')).toBeUndefined();
    expect(khDe(escribirDato(c, i, 's0', '0.5-0.1*kh'), 'GA')).toEqual(khDe(c, 'GA')); // y si sigue llevando kh, la tabla sigue como estaba
  });

  it('un gálibo que pasa a hacer referencia a GA tiene tabla (la suya), y si vuelve a datos propios con un s0 sin kh, la pierde', () => {
    const c = coleccion();
    const ref = usarDatosDe(c, indiceDe(c, 'GB'), 'GA');
    expect(khDe(ref, 'GB')).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(khDe(ref, 'GA')).toEqual(khDe(c, 'GA')); // la tabla de GA no se toca: cada gálibo tiene la suya
    const aG1 = usarDatosDe(ref, indiceDe(ref, 'GB'), 'G1');
    expect(khDe(aG1, 'GB')).toBeUndefined();
    const propios = usarDatosPropios(ref, indiceDe(ref, 'GB')); // copia el s0 de GA, que lleva kh
    expect(khDe(propios, 'GB')).toEqual({ limites: [0.4], valores: [0, 0] });
  });

  it('el pantógrafo no tiene tabla de k_h, así que su s0 no puede llevar kh', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'pantografo');
    expect(codigoDe(() => escribirDato(c, 0, 's0', '0.4-0.1*kh'))).toBe('kh_no_aplicable');
    expect(datosDe(escribirDato(c, 0, 's0', 0.4), 'X').s0).toBe(0.4);
  });

  it('las partes bajas sí tienen tabla de k_h: aparece al escribir kh en s0, con su primer límite en el extremo de abajo (0)', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'partes_bajas');
    expect(c.galibos[0]!.reglas.kh).toBeUndefined();
    const con = escribirDato(c, 0, 's0', '0.4-0.1*kh');
    expect(con.galibos[0]!.reglas.kh).toEqual({ limites: [0], valores: [0, 0] });
    expect(problemas(con).map((p) => p.codigo)).toContain('kh_limite_fuera_de_rango'); // el límite en 0 se señala hasta que se escribe
    expect(escribirDato(con, 0, 's0', 0.4).galibos[0]!.reglas.kh).toBeUndefined();
  });

  it('la validación señala una tabla que falta o que sobra, que no pueden darse editando pero sí en un fichero', () => {
    const c = salientesSinKh(coleccion());
    const iGA = indiceDe(c, 'GA');
    const sinTabla = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...g, reglas: { datos: g.reglas.datos, salientes: g.reglas.salientes } } : g)) };
    expect(problemas(sinTabla).map((p) => [p.codigo, p.donde.dato])).toEqual([['s0_sin_kh', 's0']]);
    const iG1 = indiceDe(c, 'G1');
    const deMas = { ...c, galibos: c.galibos.map((g, k) => (k === iG1 ? { ...g, reglas: { ...g.reglas, kh: { limites: [3], valores: [0, 1] } } } : g)) };
    expect(problemas(deMas).map((p) => [p.codigo, p.donde.galibo])).toEqual([['kh_sin_uso', iG1]]);
  });
});

describe('ediciones de la tabla de k_h', () => {
  const c = coleccion();
  const i = indiceDe(c, 'GA');

  it('un límite de la tabla tiene que quedar entre el anterior y el siguiente', () => {
    expect(escribirLimiteKh(c, i, 0, 3.3).galibos[i]!.reglas.kh!.limites).toEqual([3.3, 3.88]);
    expect(codigoDe(() => escribirLimiteKh(c, i, 0, 3.88))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteKh(c, i, 1, 3.25))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteKh(c, i, 5, 3.5))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirLimiteKh(c, i, 0, Number.NaN))).toBe('valor_no_valido');
  });

  it('sin tabla no hay límites ni valores que escribir', () => {
    const j = indiceDe(c, 'G1');
    expect(codigoDe(() => escribirLimiteKh(c, j, 0, 3))).toBe('sin_kh');
    expect(codigoDe(() => escribirValorKh(c, j, 0, 1))).toBe('sin_kh');
  });

  it('el valor de una horquilla es un número o una fórmula en hCR, en forma canónica', () => {
    expect(escribirValorKh(c, i, 1, '(hCR - 3,25) / 0,7').galibos[i]!.reglas.kh!.valores[1]).toBe('(hCR-3.25)/0.7');
    expect(escribirValorKh(c, i, 0, 0.1).galibos[i]!.reglas.kh!.valores[0]).toBe(0.1);
    expect(codigoDe(() => escribirValorKh(c, i, 1, 'kh*2'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirValorKh(c, i, 9, 1))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirValorKh(c, i, 0, Number.POSITIVE_INFINITY))).toBe('valor_no_valido');
  });

  it('añadir una horquilla copia la de arriba (y se señala hasta cambiar su límite); quitar borra la de arriba y deja al menos dos', () => {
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

describe('problemas de las reglas', () => {
  it('los datos básicos propios tienen que ser números positivos, y los de una referencia se revisan en el gálibo del que vienen', () => {
    const c = coleccion();
    const nuevo = anadirGalibo(c, 'nuevo', 'partes_altas');
    const i = nuevo.galibos.length - 1;
    const delNuevo = problemasColeccion(nuevo).filter((p) => p.donde.galibo === i && p.codigo === 'dato_no_positivo');
    expect(delNuevo).toHaveLength(13);
    expect(delNuevo.map((p) => p.donde.dato)).toEqual([...IDS_DATOS]);
    const gc = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { ...datosDe(c, 'G1'), Ic: -1 } } } : g)) };
    expect(problemas(gc).map((p) => [p.codigo, p.donde.galibo, p.donde.dato])).toEqual([['dato_no_positivo', indiceDe(gc, 'G1'), 'Ic']]);
  });

  it('señala una fórmula que no se lee, un límite que no crece y un valor de horquilla que no vale', () => {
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
      ['kh_sin_uso', undefined], // una fórmula que no se lee no lleva kh, así que la tabla sobra
      ['kh_limite_no_creciente', 1],
      ['kh_valor_no_valido', 1],
      ['kh_valor_no_valido', 2],
    ]);
  });

  it('la tabla de k_h necesita un valor más que límites, y al menos un límite', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    const con = (kh: { limites: number[]; valores: (number | string)[] }) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, kh } } : g)) });
    expect(problemas(con({ limites: [], valores: [1] })).map((p) => p.codigo)).toEqual(['kh_sin_limites']);
    expect(problemas(con({ limites: [3.25], valores: [0, 1, 1] })).map((p) => [p.codigo, p.detalle])).toEqual([['kh_numero_de_valores', '3/2']]);
  });

  it('los problemas de una celda se señalan en ella, y los demás van en la lista', () => {
    for (const codigo of ['dato_no_positivo', 'dato_no_valido', 'formula_no_valida', 's0_sin_kh', 'kh_limite_no_creciente', 'kh_limite_no_valido', 'kh_limite_fuera_de_rango', 'kh_valor_no_valido'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    }
    for (const codigo of ['referencia_inexistente', 'referencia_no_propia', 'kh_sin_uso', 'kh_sin_limites', 'kh_numero_de_valores', 'kh_no_aplicable'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(false);
    }
  });
});

describe('dominio de la tabla de k_h', () => {
  const c = coleccion();
  const iGA = indiceDe(c, 'GA');

  it('va de 0,4 m a la cota del PT, y es distinto para cada gálibo', () => {
    expect(dominioKh(c.galibos[iGA]!)).toEqual({ min: 0.4, max: 4.35 });
    expect(dominioKh(c.galibos[indiceDe(c, 'GC')]!)).toEqual({ min: 0.4, max: 4.7 });
    expect(dominioKh(c.galibos[indiceDe(c, 'G1')]!)).toEqual({ min: 0.4, max: 4.31 });
  });

  it('el extremo de arriba sigue a la cota del PT cuando cambian los puntos del gálibo', () => {
    const subido = escribirCoordenada(c, iGA, 6, 'h', 4.5);
    expect(dominioKh(subido.galibos[iGA]!)).toEqual({ min: 0.4, max: 4.5 });
  });

  it('el dominio es de 0,4 m al PT en las partes altas y de 0 a 0,4 m en las bajas; el pantógrafo no tiene, ni las partes altas sin puntos válidos', () => {
    const ga = c.galibos[iGA]!;
    expect(dominioKh({ ...ga, tipo: 'partes_bajas' })).toEqual({ min: 0, max: 0.4 });
    expect(dominioKh({ ...ga, tipo: 'pantografo' })).toBeNull();
    expect(dominioKh({ ...ga, puntos: [] })).toBeNull();
  });

  it('los límites de la tabla tienen que caer dentro del dominio, sin llegar a sus extremos', () => {
    expect(escribirLimiteKh(c, iGA, 0, 3.3).galibos[iGA]!.reglas.kh!.limites[0]).toBe(3.3);
    expect(escribirLimiteKh(c, iGA, 0, 0.41).galibos[iGA]!.reglas.kh!.limites[0]).toBe(0.41);
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 0, 0.4))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 0, 0.3))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 1, 4.35))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 1, 5))).toBe('kh_limite_fuera_de_rango');
    expect(escribirLimiteKh(c, iGA, 1, 4.34).galibos[iGA]!.reglas.kh!.limites[1]).toBe(4.34);
  });

  it('la validación señala un límite fuera del dominio, también si los puntos cambian después, y la colección de ejemplo no tiene ninguno', () => {
    expect(problemas(c)).toEqual([]);
    const ga = c.galibos[iGA]!;
    const bajado = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...ga, puntos: ga.puntos.map((p) => ({ ...p, h: Math.min(p.h, 3.5) })) } : g)) }; // la cota del PT baja a 3,5 y el límite 3,88 queda fuera
    expect(problemas(bajado).filter((p) => p.codigo === 'kh_limite_fuera_de_rango').map((p) => p.donde.limite)).toEqual([1]);
    const mal = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...g, reglas: { ...g.reglas, kh: { limites: [0.4, 5], valores: [0, 1, 2] } } } : g)) };
    expect(problemas(mal).map((p) => [p.codigo, p.donde.limite])).toEqual([['kh_limite_fuera_de_rango', 0], ['kh_limite_fuera_de_rango', 1]]);
  });

  it('el pantógrafo no tiene tabla de k_h: una tabla en ese tipo se señala', () => {
    const bajas = anadirGalibo(c, 'bajo', 'pantografo');
    const i = bajas.galibos.length - 1;
    const conKh = { ...bajas, galibos: bajas.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, datos: datosDe(c, 'G1'), kh: { limites: [5], valores: [0, 1] } } } : g)) };
    expect(problemas(conKh).map((p) => p.codigo)).toContain('kh_no_aplicable');
    expect(codigoDe(() => escribirLimiteKh(conKh, i, 0, 0.3))).toBe('kh_no_aplicable');
  });
});

describe('gálibos con el mismo nombre en tipos distintos', () => {
  /** Un G1 de partes bajas, con otro G1 de partes altas ya en la colección. */
  function conG1Bajo(): ColeccionGalibos {
    const c = anadirGalibo(coleccion(), 'G1', 'partes_bajas');
    return { ...c, galibos: c.galibos.map((g) => (g.tipo === 'partes_bajas' ? { ...g, reglas: { ...g.reglas, datos: { ...datosNulos('partes_bajas'), Rmin: 100 } } } : g)) };
  }

  it('las referencias son entre gálibos del mismo tipo: un nombre remite al del tipo del gálibo que lo usa', () => {
    const c = conG1Bajo();
    const iBajo = c.galibos.findIndex((g) => g.tipo === 'partes_bajas');
    const otro = anadirGalibo(c, 'otro bajo', 'partes_bajas');
    const iOtro = otro.galibos.length - 1;
    const ref = usarDatosDe(otro, iOtro, 'G1');
    expect(resolverDatos(ref, iOtro)).toEqual({ ok: true, datos: { ...datosNulos('partes_bajas'), Rmin: 100 } }); // el G1 de las partes bajas, no el de las altas
    expect(galibosReferibles(otro, iOtro)).toEqual(['G1']);
    expect(galibosReferibles(otro, indiceDe(otro, 'GC'))).not.toContain('otro bajo');
    expect(galibosReferibles(c, iBajo)).toEqual([]);
  });

  it('un gálibo de partes altas no puede hacer referencia a uno de partes bajas, y renombrar solo actualiza las referencias de su tipo', () => {
    const c = conG1Bajo();
    const iAlto = indiceDe(c, 'GC'); // referencia al G1 alto
    const iBajo = c.galibos.findIndex((g) => g.tipo === 'partes_bajas');
    expect(codigoDe(() => usarDatosDe(c, iAlto, 'otro'))).toBe('referencia_no_valida');
    const renombrado = renombrarGalibo(c, iBajo, 'G1 bajo');
    expect(renombrado.galibos[iAlto]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    const alto = renombrarGalibo(c, indiceDe(c, 'G1'), 'G1 alto');
    expect(alto.galibos[iAlto]!.reglas.datos).toEqual({ mismos_datos_que: 'G1 alto' });
  });
});

describe('Ic es opcional solo en las partes bajas', () => {
  const nuevo = (tipo: 'partes_altas' | 'partes_bajas' | 'pantografo') => anadirGalibo({ ...coleccion(), galibos: [] }, 'X', tipo);

  it('solo Ic, y solo en las partes bajas, puede faltar', () => {
    expect(esDatoOpcional('partes_bajas', 'Ic')).toBe(true);
    expect(esDatoOpcional('partes_altas', 'Ic')).toBe(false);
    expect(esDatoOpcional('pantografo', 'Ic')).toBe(false);
    for (const id of CATALOGO_DATOS.map((d) => d.id).filter((id) => id !== 'Ic')) expect(esDatoOpcional('partes_bajas', id), id).toBe(false);
  });

  it('un gálibo nuevo de partes bajas empieza sin Ic y eso no se señala; en los demás tipos empieza a 0 y se señala', () => {
    expect('Ic' in datosNulos('partes_bajas')).toBe(false);
    expect(problemas(nuevo('partes_bajas')).filter((p) => p.donde.dato === 'Ic')).toEqual([]);
    for (const tipo of ['partes_altas', 'pantografo'] as const) {
      expect(datosNulos(tipo).Ic, tipo).toBe(0);
      expect(problemas(nuevo(tipo)).filter((p) => p.donde.dato === 'Ic').map((p) => p.codigo), tipo).toEqual(['dato_no_positivo']);
    }
  });

  it('se escribe como cualquier dato (positivo); en las partes bajas se quita con null, y en los demás tipos y para los otros datos no', () => {
    const bajas = nuevo('partes_bajas');
    const con = escribirDato(bajas, 0, 'Ic', 0.175);
    expect(datosDe(con, 'X').Ic).toBe(0.175);
    expect(codigoDe(() => escribirDato(bajas, 0, 'Ic', -1))).toBe('dato_no_positivo');
    expect('Ic' in datosDe(escribirDato(con, 0, 'Ic', null), 'X')).toBe(false);
    expect(codigoDe(() => escribirDato(bajas, 0, 'L', null))).toBe('dato_obligatorio');
    expect(codigoDe(() => escribirDato(nuevo('partes_altas'), 0, 'Ic', null))).toBe('dato_obligatorio');
  });

  it('el fichero de partes bajas se lee con o sin Ic, y se vuelve a guardar igual; en las partes altas hace falta', () => {
    const bajas = nuevo('partes_bajas');
    for (const c of [bajas, escribirDato(bajas, 0, 'Ic', 0.175)]) expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
    const altas = JSON.parse(TEXTO);
    delete altas.galibos[0].reglas.datos.Ic;
    expect(leerColeccionGalibos(JSON.stringify(altas)).ok).toBe(false);
  });
});
