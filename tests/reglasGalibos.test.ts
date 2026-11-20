import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compilarFormula } from '../src/core/formula';
import { dominioKh, horquillaDe, resolverDatos, valorKh, valorS0 } from '../src/core/galibos/cinematica';
import { CATALOGO_DATOS, datosNulos, esReferencia } from '../src/core/galibos/datosBasicos';
import { anadirGalibo, duplicarGalibo, ErrorEdicionGalibos, escribirCoordenada, quitarGalibo, renombrarGalibo } from '../src/core/galibos/edicion';
import {
  activarKh,
  anadirHorquillaKh,
  escribirDato,
  escribirLimiteKh,
  escribirValorKh,
  quitarHorquillaKh,
  quitarKh,
  quitarReglas,
  usarDatosDe,
  usarDatosPropios,
} from '../src/core/galibos/edicionReglas';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { IDS_DATOS, type ColeccionGalibos, type DatosBasicos } from '../src/core/galibos/modelo';
import { PROBLEMAS_EN_REGLAS, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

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
  const d = c.galibos[indiceDe(c, nombre)]!.reglas!.datos;
  if (esReferencia(d)) throw new Error('es una referencia');
  return d;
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
});

describe('reglas de la colección de ejemplo', () => {
  it('G1 tiene sus datos (tabla 36) con s0 = 0,4; GA tiene los suyos (tabla 39) con s0 en función de k_h y su tabla de k_h (tabla 40)', () => {
    const c = coleccion();
    expect(datosDe(c, 'G1')).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.2, Imax: 0.2, Ic: 0.18, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
    expect(c.galibos[indiceDe(c, 'G1')]!.reglas!.kh).toBeUndefined();
    expect(datosDe(c, 'GA').s0).toBe('0.4-0.1*kh');
    expect(c.galibos[indiceDe(c, 'GA')]!.reglas!.kh).toEqual({ limites: [3.25, 3.88], valores: [0, '(hCR-3.25)/0.63', 1] });
  });

  it('GC dice «mismos datos que G1»; los demás gálibos no tienen reglas', () => {
    const c = coleccion();
    expect(c.galibos[indiceDe(c, 'GC')]!.reglas).toEqual({ datos: { mismos_datos_que: 'G1' } });
    expect(c.galibos.filter((g) => g.reglas).map((g) => g.nombre)).toEqual(['G1', 'GA', 'GC']);
  });

  it('las fórmulas guardadas están en forma canónica y la colección no tiene problemas', () => {
    const c = coleccion();
    expect(compilarFormula('0,4-0,1*kh', ['kh'])).toMatchObject({ ok: true, canonica: '0.4-0.1*kh' });
    expect(compilarFormula('(hCR-3.25)/0.63', ['hCR'])).toMatchObject({ ok: true, canonica: '(hCR-3.25)/0.63' });
    expect(problemasColeccion(c)).toEqual([]);
  });

  it('serializar y volver a leer da la misma colección, con sus reglas', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });
});

describe('referencias «mismos datos que»', () => {
  it('se resuelven a los datos del gálibo al que remiten, y un gálibo sin reglas no tiene datos', () => {
    const c = coleccion();
    const resuelto = resolverDatos(c, indiceDe(c, 'GC'));
    expect(resuelto).toEqual({ ok: true, datos: datosDe(c, 'G1') });
    expect(resolverDatos(c, indiceDe(c, 'G2'))).toBeNull();
  });

  it('una cadena de referencias vale, y un ciclo o un destino que no existe o sin reglas, no', () => {
    const c = coleccion();
    const cadena = usarDatosDe(usarDatosDe(c, indiceDe(c, 'GB'), 'GC'), indiceDe(c, 'GEA16'), 'GB');
    expect(resolverDatos(cadena, indiceDe(cadena, 'GEA16'))).toEqual({ ok: true, datos: datosDe(c, 'G1') });
    const rota = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GC' ? { ...g, reglas: { datos: { mismos_datos_que: 'X' } } } : g)) };
    expect(resolverDatos(rota, indiceDe(rota, 'GC'))).toEqual({ ok: false, error: 'inexistente', galibo: 'X' });
    const sinReglas = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'GC' ? { ...g, reglas: { datos: { mismos_datos_que: 'G2' } } } : g)) };
    expect(resolverDatos(sinReglas, indiceDe(sinReglas, 'GC'))).toEqual({ ok: false, error: 'sin_reglas', galibo: 'G2' });
    const ciclo = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { datos: { mismos_datos_que: 'GC' } } } : g)) };
    expect(resolverDatos(ciclo, indiceDe(ciclo, 'GC'))).toMatchObject({ ok: false, error: 'ciclica' });
  });

  it('usarDatosDe rechaza al propio gálibo, uno que no existe y lo que cerraría un ciclo', () => {
    const c = coleccion();
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'GC'), 'GC'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'GC'), 'nadie'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarDatosDe(c, indiceDe(c, 'G1'), 'GC'))).toBe('referencia_no_valida'); // GC remite a G1
  });

  it('usarDatosDe sobre un gálibo sin reglas se las crea; si las tenía, conserva su tabla de k_h', () => {
    const c = coleccion();
    const nuevo = usarDatosDe(c, indiceDe(c, 'GB'), 'G1');
    expect(nuevo.galibos[indiceDe(nuevo, 'GB')]!.reglas).toEqual({ datos: { mismos_datos_que: 'G1' } });
    const ga = usarDatosDe(c, indiceDe(c, 'GA'), 'G1');
    expect(ga.galibos[indiceDe(ga, 'GA')]!.reglas!.kh).toBeDefined();
  });

  it('renombrar un gálibo actualiza las referencias a él, y duplicarlo copia las suyas', () => {
    const c = coleccion();
    const renombrado = renombrarGalibo(c, indiceDe(c, 'G1'), 'G1 nuevo');
    expect(renombrado.galibos[indiceDe(renombrado, 'GC')]!.reglas!.datos).toEqual({ mismos_datos_que: 'G1 nuevo' });
    expect(problemasColeccion(renombrado)).toEqual([]);
    const duplicado = duplicarGalibo(c, indiceDe(c, 'GC'));
    expect(duplicado.galibos[indiceDe(duplicado, 'GC 2')]!.reglas).toEqual({ datos: { mismos_datos_que: 'G1' } });
  });

  it('quitar el gálibo al que remite otro deja la referencia señalada como problema', () => {
    const c = coleccion();
    const sinG1 = quitarGalibo(c, indiceDe(c, 'G1'));
    expect(problemasColeccion(sinG1)).toEqual([{ codigo: 'referencia_inexistente', donde: { galibo: indiceDe(sinG1, 'GC') }, detalle: 'G1' }]);
  });
});

describe('k_h y s0', () => {
  const c = coleccion();
  const ga = c.galibos[indiceDe(c, 'GA')]!.reglas!;
  const kh = ga.kh!;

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

  it('con una sola horquilla de límite los dos valores se reparten el eje', () => {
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

  it('las reglas son opcionales: una colección sin ellas se lee igual', () => {
    const sin = cambiado((j) => j.galibos.forEach((g: any) => delete g.reglas));
    const l = leerColeccionGalibos(sin);
    expect(l.ok && l.coleccion.galibos.every((g) => g.reglas === undefined)).toBe(true);
  });

  it('exige todos los datos básicos propios, con s0 número o fórmula, y rechaza claves desconocidas', () => {
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[0].reglas.datos.Rmin))).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas.datos.Rmin', esperado: 'número' }],
    });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.L = '1,5')))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.s0 = '0.5*kh')))).toMatchObject({ ok: true });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.datos.otro = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].reglas.datos.otro' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].reglas.calculado = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].reglas.calculado' }] });
  });

  it('«mismos datos que» solo lleva el nombre del gálibo, como texto', () => {
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[indice(j, 'GC')].reglas.datos.L = 1)))).toEqual({
      ok: false,
      errores: [{ codigo: 'clave_desconocida', ruta: `$.galibos[${indice(JSON.parse(TEXTO), 'GC')}].reglas.datos.L` }],
    });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[indice(j, 'GC')].reglas.datos.mismos_datos_que = 3)))).toMatchObject({ ok: false });
  });

  it('la tabla de k_h lleva límites y valores, números o fórmulas', () => {
    const iGA = indice(JSON.parse(TEXTO), 'GA');
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGA].reglas.kh.limites = ['3,25', 3.88])))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[iGA].reglas.kh.valores[0] = true)))).toMatchObject({ ok: false });
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[iGA].reglas.kh.valores))).toMatchObject({ ok: false });
  });
});

describe('ediciones de las reglas', () => {
  it('quitar las reglas borra los datos y la tabla de k_h; sin reglas no hay nada que editar', () => {
    const c = coleccion();
    const sin = quitarReglas(c, indiceDe(c, 'GA'));
    expect(sin.galibos[indiceDe(sin, 'GA')]).not.toHaveProperty('reglas');
    expect(codigoDe(() => escribirDato(c, indiceDe(c, 'G2'), 'L', 1))).toBe('sin_reglas');
    expect(codigoDe(() => activarKh(c, indiceDe(c, 'G2')))).toBe('sin_reglas');
  });

  it('usarDatosPropios en un gálibo sin reglas empieza con todo a 0, y desde una referencia con una copia de los datos', () => {
    const c = coleccion();
    const nuevo = usarDatosPropios(c, indiceDe(c, 'G2'));
    expect(nuevo.galibos[indiceDe(nuevo, 'G2')]!.reglas!.datos).toEqual(datosNulos());
    const copia = usarDatosPropios(c, indiceDe(c, 'GC'));
    expect(datosDe(copia, 'GC')).toEqual(datosDe(c, 'G1'));
    expect(datosDe(copia, 'GC')).not.toBe(datosDe(c, 'G1'));
    expect(usarDatosPropios(c, indiceDe(c, 'G1'))).toBe(c);
  });

  it('escribirDato cambia solo ese dato, acepta números positivos y rechaza lo demás', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    expect(datosDe(escribirDato(c, i, 'Rmin', 120), 'G1')).toEqual({ ...datosDe(c, 'G1'), Rmin: 120 });
    expect(datosDe(c, 'G1').Rmin).toBe(150);
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', 0))).toBe('dato_no_positivo');
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', -1))).toBe('dato_no_positivo');
    expect(codigoDe(() => escribirDato(c, i, 'Rmin', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirDato(c, i, 'L', '2*kh'))).toBe('valor_no_valido'); // solo s0 admite una fórmula
    expect(codigoDe(() => escribirDato(c, i, 'zz' as never, 1))).toBe('dato_desconocido');
  });

  it('s0 admite una fórmula en kh, que se guarda en forma canónica, y rechaza otra variable o una que no se lee', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    expect(datosDe(escribirDato(c, i, 's0', '0,5 - 0,2*kh'), 'G1').s0).toBe('0.5-0.2*kh');
    expect(codigoDe(() => escribirDato(c, i, 's0', '0,5-0,2*hCR'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirDato(c, i, 's0', '0,5-('))).toBe('formula_no_valida');
    expect(datosDe(escribirDato(c, i, 's0', 0.45), 'G1').s0).toBe(0.45); // y vuelve a ser un número
  });

  it('no se escriben datos de un gálibo que usa los de otro', () => {
    const c = coleccion();
    expect(codigoDe(() => escribirDato(c, indiceDe(c, 'GC'), 'L', 2))).toBe('datos_no_propios');
  });

  it('activar la tabla de k_h la crea con un límite en el extremo de abajo del dominio (que se señala hasta cambiarlo), y quitarla la borra', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const con = activarKh(c, i);
    expect(con.galibos[i]!.reglas!.kh).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(quitarKh(con, i).galibos[i]!.reglas).not.toHaveProperty('kh');
    expect(codigoDe(() => quitarKh(c, i))).toBe('sin_kh');
  });

  it('un límite de la tabla de k_h tiene que quedar entre el anterior y el siguiente', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    expect(escribirLimiteKh(c, i, 0, 3.3).galibos[i]!.reglas!.kh!.limites).toEqual([3.3, 3.88]);
    expect(codigoDe(() => escribirLimiteKh(c, i, 0, 3.88))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteKh(c, i, 1, 3.25))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteKh(c, i, 5, 3.5))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirLimiteKh(c, i, 0, Number.NaN))).toBe('valor_no_valido');
  });

  it('el valor de una horquilla es un número o una fórmula en hCR, en forma canónica', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    expect(escribirValorKh(c, i, 1, '(hCR - 3,25) / 0,7').galibos[i]!.reglas!.kh!.valores[1]).toBe('(hCR-3.25)/0.7');
    expect(escribirValorKh(c, i, 0, 0.1).galibos[i]!.reglas!.kh!.valores[0]).toBe(0.1);
    expect(codigoDe(() => escribirValorKh(c, i, 1, 'kh*2'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirValorKh(c, i, 9, 1))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirValorKh(c, i, 0, Number.POSITIVE_INFINITY))).toBe('valor_no_valido');
  });

  it('añadir una horquilla copia la de arriba (y se señala hasta cambiar su límite); quitar borra la de arriba y deja al menos dos', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    const mas = anadirHorquillaKh(c, i);
    expect(mas.galibos[i]!.reglas!.kh).toEqual({ limites: [3.25, 3.88, 3.88], valores: [0, '(hCR-3.25)/0.63', 1, 1] });
    expect(problemasColeccion(mas).map((p) => p.codigo)).toEqual(['kh_limite_no_creciente']);
    expect(escribirLimiteKh(mas, i, 2, 4.2).galibos[i]!.reglas!.kh!.limites).toEqual([3.25, 3.88, 4.2]);
    expect(quitarHorquillaKh(mas, i).galibos[i]!.reglas!.kh).toEqual(c.galibos[i]!.reglas!.kh);
    const una = quitarHorquillaKh(c, i);
    expect(una.galibos[i]!.reglas!.kh).toEqual({ limites: [3.25], valores: [0, '(hCR-3.25)/0.63'] });
    expect(codigoDe(() => quitarHorquillaKh(una, i))).toBe('kh_limites_minimos');
  });
});

describe('problemas de las reglas', () => {
  it('los datos básicos propios tienen que ser números positivos, y los de una referencia se revisan en el gálibo del que vienen', () => {
    const c = coleccion();
    const nuevo = usarDatosPropios(c, indiceDe(c, 'G2'));
    const problemas = problemasColeccion(nuevo);
    expect(problemas).toHaveLength(13);
    expect(problemas.every((p) => p.codigo === 'dato_no_positivo' && p.donde.galibo === indiceDe(nuevo, 'G2'))).toBe(true);
    expect(problemas.map((p) => p.donde.dato)).toEqual([...IDS_DATOS]);
    const gc = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { datos: { ...datosDe(c, 'G1'), Ic: -1 } } } : g)) };
    expect(problemasColeccion(gc).map((p) => [p.codigo, p.donde.galibo, p.donde.dato])).toEqual([['dato_no_positivo', indiceDe(gc, 'G1'), 'Ic']]);
  });

  it('un s0 con fórmula necesita la tabla de k_h del propio gálibo, también si los datos son los de otro', () => {
    const c = coleccion();
    expect(problemasColeccion(quitarKh(c, indiceDe(c, 'GA'))).map((p) => [p.codigo, p.donde.dato])).toEqual([['s0_sin_kh', 's0']]);
    const referencia = usarDatosDe(c, indiceDe(c, 'GB'), 'GA');
    expect(problemasColeccion(referencia).map((p) => [p.codigo, p.donde.galibo])).toEqual([['s0_sin_kh', indiceDe(referencia, 'GB')]]);
    const conKh = activarKh(referencia, indiceDe(referencia, 'GB'));
    expect(problemasColeccion(conKh).map((p) => p.codigo)).toEqual(['kh_limite_fuera_de_rango']); // ya no falta la tabla; queda cambiar su límite, que empieza en el extremo
  });

  it('señala una fórmula que no se lee, un límite que no crece y un valor de horquilla que no vale', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    const ga = c.galibos[i]!;
    const mal = {
      ...c,
      galibos: c.galibos.map((g) =>
        g === ga ? { ...g, reglas: { datos: { ...datosDe(c, 'GA'), s0: '0.4-(' }, kh: { limites: [3.88, 3.25], valores: [0, 'kh+1', Number.NaN] } } } : g,
      ),
    };
    expect(problemasColeccion(mal).map((p) => [p.codigo, p.donde.dato ?? p.donde.limite ?? p.donde.horquilla])).toEqual([
      ['formula_no_valida', 's0'],
      ['kh_limite_no_creciente', 1],
      ['kh_valor_no_valido', 1],
      ['kh_valor_no_valido', 2],
    ]);
  });

  it('la tabla de k_h necesita un valor más que límites, y al menos un límite', () => {
    const c = coleccion();
    const i = indiceDe(c, 'GA');
    const con = (kh: { limites: number[]; valores: (number | string)[] }) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas!, kh } } : g)) });
    expect(problemasColeccion(con({ limites: [], valores: [1] })).map((p) => p.codigo)).toEqual(['kh_sin_limites']);
    expect(problemasColeccion(con({ limites: [3.25], valores: [0, 1, 1] })).map((p) => [p.codigo, p.detalle])).toEqual([['kh_numero_de_valores', '3/2']]);
  });

  it('los problemas de una celda se señalan en ella, y los demás van en la lista', () => {
    for (const codigo of ['dato_no_positivo', 'dato_no_valido', 'formula_no_valida', 's0_sin_kh', 'kh_limite_no_creciente', 'kh_limite_no_valido', 'kh_valor_no_valido'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    }
    for (const codigo of ['referencia_inexistente', 'referencia_ciclica', 'referencia_sin_reglas', 'kh_sin_limites', 'kh_numero_de_valores'] as const) {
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

  it('solo las partes altas tienen dominio, porque solo ellas tienen PT; sin puntos válidos tampoco', () => {
    const ga = c.galibos[iGA]!;
    expect(dominioKh({ ...ga, tipo: 'partes_bajas' })).toBeNull();
    expect(dominioKh({ ...ga, tipo: 'pantografo' })).toBeNull();
    expect(dominioKh({ ...ga, puntos: [] })).toBeNull();
  });

  it('los límites de la tabla tienen que caer dentro del dominio, sin llegar a sus extremos', () => {
    expect(escribirLimiteKh(c, iGA, 0, 3.3).galibos[iGA]!.reglas!.kh!.limites[0]).toBe(3.3);
    expect(escribirLimiteKh(c, iGA, 0, 0.41).galibos[iGA]!.reglas!.kh!.limites[0]).toBe(0.41);
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 0, 0.4))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 0, 0.3))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 1, 4.35))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteKh(c, iGA, 1, 5))).toBe('kh_limite_fuera_de_rango');
    expect(escribirLimiteKh(c, iGA, 1, 4.34).galibos[iGA]!.reglas!.kh!.limites[1]).toBe(4.34);
  });

  it('la validación señala un límite fuera del dominio, también si los puntos cambian después, y la colección de ejemplo no tiene ninguno', () => {
    expect(problemasColeccion(c)).toEqual([]);
    const ga = c.galibos[iGA]!;
    const bajado = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...ga, puntos: ga.puntos.map((p) => ({ ...p, h: Math.min(p.h, 3.5) })) } : g)) }; // la cota del PT baja a 3,5 y el límite 3,88 queda fuera
    expect(problemasColeccion(bajado).filter((p) => p.codigo === 'kh_limite_fuera_de_rango').map((p) => p.donde.limite)).toEqual([1]);
    const mal = { ...c, galibos: c.galibos.map((g, k) => (k === iGA ? { ...g, reglas: { ...g.reglas!, kh: { limites: [0.4, 5], valores: [0, 1, 2] } } } : g)) };
    expect(problemasColeccion(mal).map((p) => [p.codigo, p.donde.limite])).toEqual([['kh_limite_fuera_de_rango', 0], ['kh_limite_fuera_de_rango', 1]]);
  });

  it('solo los gálibos de partes altas pueden tener tabla de k_h', () => {
    const bajas = anadirGalibo(usarDatosPropios(c, indiceDe(c, 'G1')), 'bajo', 'partes_bajas');
    const i = bajas.galibos.length - 1;
    expect(codigoDe(() => activarKh(usarDatosPropios(bajas, i), i))).toBe('kh_solo_partes_altas');
    expect(codigoDe(() => escribirLimiteKh(activarKh(c, iGA), indiceDe(c, 'G2'), 0, 1))).toBe('sin_reglas');
    const conKh = { ...bajas, galibos: bajas.galibos.map((g, k) => (k === i ? { ...g, reglas: { datos: datosDe(c, 'G1'), kh: { limites: [0.2], valores: [0, 1] } } } : g)) };
    expect(problemasColeccion(conKh).map((p) => p.codigo)).toContain('kh_solo_partes_altas');
    expect(codigoDe(() => escribirLimiteKh(conKh, i, 0, 0.3))).toBe('kh_solo_partes_altas');
  });
});
