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
/** La tabla de salientes propia de un gálibo (falla si es una referencia). */
const salientesDe = (c: ColeccionGalibos, nombre: string): TablaSalientes => {
  const s = reglasDe(c, nombre).salientes;
  if (esReferenciaSalientes(s) || tieneHorquillasAltura(s)) throw new Error('es una referencia o tiene horquillas de altura');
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
/** Los problemas de los salientes de un gálibo. */
const problemasDe = (c: ColeccionGalibos, nombre: string) =>
  problemasColeccion(c).filter((p) => p.donde.galibo === indiceDe(c, nombre) && (p.codigo.startsWith('salientes_') || (p.codigo.startsWith('saliente_') && !p.codigo.startsWith('saliente_vertical'))));

describe('tabla de salientes: la colección de ejemplo', () => {
  it('las variables de las fórmulas son R y kh, y las curvas, la interior y la exterior', () => {
    expect([...VARIABLES_SALIENTES]).toEqual(['R', 'kh']);
    expect([...CURVAS]).toEqual(['interior', 'exterior']);
  });

  it('G1 tiene la tabla 38 de la norma, sin kh', () => {
    const salientes = salientesDe(coleccion(), 'G1');
    expect(salientes).toEqual({ limites: [250], filas: [{ interior: '50/R-0.185', exterior: '60/R-0.225' }, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(usaKhEnSalientes(salientes)).toBe(false);
  });

  it('GA tiene la tabla 42 de la norma, con kh', () => {
    const salientes = salientesDe(coleccion(), 'GA');
    expect(salientes.limites).toEqual([250]);
    expect(salientes.filas[1]).toEqual({ interior: '3.75/R+16.25*kh/R', exterior: '3.75/R+16.25*kh/R' });
    expect(usaKhEnSalientes(salientes)).toBe(true);
  });

  it('G1 y GA no tienen problemas de salientes; los gálibos sin datos la tienen en su valor inicial, señalada', () => {
    const c = coleccion();
    expect(problemasDe(c, 'G1')).toEqual([]);
    expect(problemasDe(c, 'GA')).toEqual([]);
    expect(salientesDe(c, 'GB')).toEqual(salientesIniciales());
    expect(problemasDe(c, 'GB').map((p) => p.codigo)).toEqual(['salientes_limite_fuera_de_rango']);
  });
});

describe('cálculo de los salientes', () => {
  const c = coleccion();
  const g1 = { salientes: salientesDe(c, 'G1') };
  const ga = { salientes: salientesDe(c, 'GA'), kh: reglasDe(c, 'GA').kh };

  it('G1: 3,75/R para R ≥ 250 en las dos curvas, y 50/R − 0,185 (interior) y 60/R − 0,225 (exterior) por debajo', () => {
    for (const curva of CURVAS) expect(valorSaliente(g1.salientes, undefined, curva, 1000, 4)).toBeCloseTo(0.00375, 12);
    expect(valorSaliente(g1.salientes, undefined, 'interior', 200, 4)).toBeCloseTo(0.065, 12);
    expect(valorSaliente(g1.salientes, undefined, 'exterior', 200, 4)).toBeCloseTo(0.075, 12);
    expect(valorSaliente(g1.salientes, undefined, 'interior', 150, 4)).toBeCloseTo(50 / 150 - 0.185, 12);
    expect(valorSaliente(g1.salientes, undefined, 'exterior', 150, 4)).toBeCloseTo(0.175, 12);
  });

  it('el límite entre horquillas pertenece a la de arriba: en R = 250 vale 3,75/R, y justo por debajo, la otra fórmula', () => {
    expect(valorSaliente(g1.salientes, undefined, 'interior', 250, 4)).toBeCloseTo(0.015, 12);
    expect(valorSaliente(g1.salientes, undefined, 'interior', 249.999, 4)).toBeCloseTo(50 / 249.999 - 0.185, 12);
  });

  it('GA: las fórmulas llevan el k_h de la tabla a la altura h_CR', () => {
    // por debajo de 3,25 m, k_h = 0; por encima de 3,88 m, k_h = 1
    expect(valorSaliente(ga.salientes, ga.kh, 'interior', 200, 3)).toBeCloseTo(0.065, 12);
    expect(valorSaliente(ga.salientes, ga.kh, 'interior', 200, 4)).toBeCloseTo(0.13, 12);
    expect(valorSaliente(ga.salientes, ga.kh, 'exterior', 200, 4)).toBeCloseTo(0.075 + 0.055, 12);
    expect(valorSaliente(ga.salientes, ga.kh, 'exterior', 1000, 4)).toBeCloseTo(0.02, 12);
    // en el tramo de transición, k_h = (h_CR − 3,25)/0,63
    const kh = (3.565 - 3.25) / 0.63;
    expect(valorSaliente(ga.salientes, ga.kh, 'interior', 1000, 3.565)).toBeCloseTo((3.75 + 16.25 * kh) / 1000, 12);
  });

  it('si la fórmula lleva kh y no hay tabla de k_h, no hay valor; una que no lo lleva no la necesita', () => {
    expect(valorSaliente(ga.salientes, undefined, 'interior', 200, 4)).toBeNaN();
    expect(valorSaliente(g1.salientes, undefined, 'interior', 200, 4)).not.toBeNaN();
  });

  it('el saliente por sobreancho de vía es la mitad de la parte positiva de l − l_nom', () => {
    expect(salienteSobreancho(1.465, 1.435)).toBeCloseTo(0.015, 12);
    expect(salienteSobreancho(1.435, 1.435)).toBe(0);
    expect(salienteSobreancho(1.4, 1.435)).toBe(0);
    expect(salienteSobreancho(Number.NaN, 1.435)).toBeNaN();
  });
});

describe('ediciones de los salientes', () => {
  it('escribir una fórmula la guarda en forma canónica y con los nombres exactos de las variables', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const nueva = escribirSaliente(c, i, 0, 'interior', '50,5/r-0,185');
    expect(salientesDe(nueva, 'G1').filas[0]).toEqual({ interior: '50.5/R-0.185', exterior: '60/R-0.225' });
    expect(salientesDe(escribirSaliente(c, i, 1, 'exterior', 0.01), 'G1').filas[1]!.exterior).toBe(0.01);
    expect(salientesDe(c, 'G1').filas[0]!.interior).toBe('50/R-0.185'); // la colección anterior no cambia
  });

  it('una fórmula que no se lee, una variable que no es R ni kh o un valor que no es finito se rechazan', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', '50/('))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', '50/V'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', 'hCR'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirSaliente(c, i, 5, 'interior', 1))).toBe('horquilla_inexistente');
  });

  it('escribir kh en un saliente crea la tabla de k_h del gálibo, y quitarlo la quita si el s0 tampoco la usa', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const con = escribirSaliente(c, i, 1, 'interior', '3.75/R+kh');
    expect(reglasDe(con, 'G1').kh).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(reglasDe(escribirSaliente(con, i, 1, 'interior', '3.75/R'), 'G1').kh).toBeUndefined();
  });

  it('la tabla de k_h de un gálibo cuyo s0 lleva kh sigue aunque los salientes dejen de llevarlo, y al revés', () => {
    const c = coleccion();
    const iGA = indiceDe(c, 'GA');
    const sinKhEnSalientes = escribirSaliente(escribirSaliente(escribirSaliente(escribirSaliente(c, iGA, 0, 'interior', '1/R'), iGA, 0, 'exterior', '1/R'), iGA, 1, 'interior', '1/R'), iGA, 1, 'exterior', '1/R');
    expect(reglasDe(sinKhEnSalientes, 'GA').kh).toEqual(reglasDe(c, 'GA').kh); // el s0 la mantiene
    const sinKhEnS0 = escribirDato(c, iGA, 's0', 0.4);
    expect(reglasDe(sinKhEnS0, 'GA').kh).toEqual(reglasDe(c, 'GA').kh); // los salientes la mantienen
    expect(reglasDe(escribirDato(sinKhEnSalientes, iGA, 's0', 0.4), 'GA').kh).toBeUndefined();
  });

  it('el pantógrafo no tiene tabla de k_h, así que sus salientes no pueden llevar kh; en las partes bajas sí pueden, y crean la tabla', () => {
    const p = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'pantografo');
    expect(codigoDe(() => escribirSaliente(p, 0, 0, 'interior', '1/R+kh'))).toBe('kh_no_aplicable');
    expect(codigoDe(() => escribirSaliente(p, 0, 0, 'interior', '1/R'))).toBe('sin_error');
    const bajas = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'partes_bajas');
    expect(escribirSaliente(bajas, 0, 0, 'interior', '1/R+kh').galibos[0]!.reglas.kh).toEqual({ limites: [0], valores: [0, 0] });
  });

  it('un límite tiene que ser mayor que R_min, mayor que el anterior y menor que el siguiente', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1'); // R_min = 150
    expect(salientesDe(escribirLimiteSaliente(c, i, 0, 300), 'G1').limites).toEqual([300]);
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 150))).toBe('saliente_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 100))).toBe('saliente_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 3, 300))).toBe('horquilla_inexistente');
    const tres = anadirFilaSalientes(c, i); // límites [250, 250]
    expect(codigoDe(() => escribirLimiteSaliente(tres, i, 1, 250))).toBe('saliente_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteSaliente(tres, i, 0, 260))).toBe('saliente_limite_fuera_de_orden');
    expect(salientesDe(escribirLimiteSaliente(tres, i, 1, 400), 'G1').limites).toEqual([250, 400]);
  });

  it('el límite de un gálibo que hace referencia a otro se compara con el R_min de los datos a los que remite', () => {
    const c = coleccion(); // GC remite a G1: R_min = 150
    const i = indiceDe(c, 'GC');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 100))).toBe('saliente_limite_fuera_de_rango');
    expect(salientesDe(escribirLimiteSaliente(c, i, 0, 200), 'GC').limites).toEqual([200]);
  });

  it('añadir una horquilla copia la de arriba (y se señala hasta cambiar su límite); quitar borra la de arriba y deja al menos dos', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const mas = anadirFilaSalientes(c, i);
    expect(salientesDe(mas, 'G1')).toEqual({ limites: [250, 250], filas: [...salientesDe(c, 'G1').filas, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(problemasDe(mas, 'G1').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_no_creciente', 1]]);
    expect(salientesDe(quitarFilaSalientes(mas, i), 'G1')).toEqual(salientesDe(c, 'G1'));
    expect(codigoDe(() => quitarFilaSalientes(c, i))).toBe('saliente_filas_minimas');
  });
});

describe('validación de los salientes', () => {
  it('un gálibo nuevo tiene la tabla inicial y se señala solo su límite', () => {
    expect(galiboNuevo('X', 'partes_altas').reglas.salientes).toEqual(salientesIniciales());
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', 'partes_altas');
    expect(problemasDe(c, 'X').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_fuera_de_rango', 0]]);
  });

  it('señala una fórmula que no se lee o un valor que no es un número, en su celda', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const mal = { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes: { limites: [250], filas: [{ interior: '50/(', exterior: Number.NaN }, { interior: '3.75/V', exterior: 1 }] } } } : g)) };
    expect(problemasDe(mal, 'G1').map((p) => [p.codigo, p.donde.saliente])).toEqual([
      ['saliente_no_valido', { fila: 0, curva: 'interior' }],
      ['saliente_no_valido', { fila: 0, curva: 'exterior' }],
      ['saliente_no_valido', { fila: 1, curva: 'interior' }],
    ]);
  });

  it('una fórmula con kh sin tabla de k_h se señala en su celda (un fichero puede traerlo, la edición no lo deja)', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const sin = { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes: { ...(g.reglas.salientes as TablaSalientes), filas: [{ interior: '1/R+kh', exterior: 1 }, (g.reglas.salientes as TablaSalientes).filas[1]!] } } } : g)) };
    expect(problemasDe(sin, 'G1').map((p) => [p.codigo, p.donde.saliente])).toEqual([['saliente_sin_kh', { fila: 0, curva: 'interior' }]]);
  });

  it('el número de filas tiene que ser el de límites más uno, y tiene que haber al menos un límite', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const con = (salientes: { limites: number[]; filas: { interior: number; exterior: number }[] }) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes } } : g)) });
    expect(problemasDe(con({ limites: [], filas: [{ interior: 1, exterior: 1 }] }), 'G1').map((p) => p.codigo)).toEqual(['salientes_sin_limites']);
    expect(problemasDe(con({ limites: [250], filas: [{ interior: 1, exterior: 1 }] }), 'G1').map((p) => [p.codigo, p.detalle])).toEqual([['salientes_numero_de_filas', '1/2']]);
  });

  it('un límite que deja de ser mayor que R_min, porque R_min cambia después, se señala', () => {
    const c = coleccion();
    const subido = escribirDato(c, indiceDe(c, 'G1'), 'Rmin', 300);
    expect(problemasDe(subido, 'G1').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_fuera_de_rango', 0]]);
    expect(problemasDe(subido, 'GA')).toEqual([]); // GA tiene sus datos
  });

  it('los problemas de una celda de salientes se señalan en ella y no van a la lista', () => {
    for (const codigo of ['salientes_limite_no_valido', 'salientes_limite_no_creciente', 'salientes_limite_fuera_de_rango', 'saliente_no_valido', 'saliente_sin_kh'] as const) {
      expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    }
    expect(PROBLEMAS_EN_REGLAS.has('salientes_sin_limites')).toBe(false);
    expect(PROBLEMAS_EN_REGLAS.has('salientes_numero_de_filas')).toBe(false);
  });
});

describe('fichero con salientes', () => {
  it('serializar y volver a leer da la misma colección, con los salientes', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('el fichero exige los salientes y rechaza las claves que no conoce', () => {
    const sin = JSON.parse(TEXTO);
    delete sin.galibos[0].reglas.salientes;
    expect(leerColeccionGalibos(JSON.stringify(sin))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].reglas.salientes', esperado: 'objeto' }] });
    const rara = JSON.parse(TEXTO);
    rara.galibos[0].reglas.salientes.filas[0].centro = 1;
    const lectura = leerColeccionGalibos(JSON.stringify(rara));
    expect(lectura.ok).toBe(false);
  });
});

describe('salientes: propios o referencia a los de otro gálibo', () => {
  it('un gálibo puede hacer referencia a la tabla de otro con salientes propios, y se resuelve a ella', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'G1');
    expect(reglasDe(ref, 'GB').salientes).toEqual({ mismos_salientes_que: 'G1' });
    expect(resolverSalientes(ref, gb)).toEqual({ ok: true, tabla: salientesDe(c, 'G1') });
    expect(problemasDe(ref, 'GB')).toEqual([]); // y la tabla inicial señalada deja de estar
  });

  it('los datos básicos y los salientes tienen cada uno su referencia: GC puede tomar los datos de G1 y los salientes de GA', () => {
    const c = coleccion();
    const ref = usarSalientesDe(c, indiceDe(c, 'GC'), 'GA');
    expect(reglasDe(ref, 'GC').datos).toEqual({ mismos_datos_que: 'G1' });
    expect(reglasDe(ref, 'GC').salientes).toEqual({ mismos_salientes_que: 'GA' });
  });

  it('solo se puede hacer referencia a un gálibo con salientes propios, y a ninguno si otro se refiere a este', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'G1');
    expect(galibosConSalientesReferibles(ref, indiceDe(ref, 'GC'))).not.toContain('GB'); // GB es una referencia
    expect(galibosConSalientesReferibles(ref, indiceDe(ref, 'G1'))).toEqual([]); // GB se refiere a G1
    expect(codigoDe(() => usarSalientesDe(ref, indiceDe(ref, 'GC'), 'GB'))).toBe('referencia_no_valida');
    expect(codigoDe(() => usarSalientesDe(c, gb, 'GB'))).toBe('referencia_no_valida');
  });

  it('con una referencia no se editan los salientes; usar los propios copia la tabla a la que remitía', () => {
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

  it('la tabla de k_h sigue a los salientes a los que se hace referencia, y al volver a la tabla propia', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const conKh = usarSalientesDe(c, gb, 'GA');
    expect(reglasDe(conKh, 'GB').kh).toEqual({ limites: [0.4], valores: [0, 0] });
    expect(reglasDe(usarSalientesDe(conKh, gb, 'G1'), 'GB').kh).toBeUndefined();
    expect(reglasDe(usarSalientesPropios(conKh, gb), 'GB').kh).toBeDefined(); // la copia lleva kh
    // si el gálibo al que se refieren pasa a llevar kh, las referencias también tienen tabla
    const g1 = escribirSaliente(usarSalientesDe(c, gb, 'G1'), indiceDe(c, 'G1'), 1, 'interior', '3.75/R+kh');
    expect(reglasDe(g1, 'GB').kh).toBeDefined();
  });

  it('renombrar el gálibo al que se refieren actualiza la referencia, y quitarlo la deja señalada', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const ref = usarSalientesDe(c, gb, 'G1');
    const renombrado = renombrarGalibo(ref, indiceDe(ref, 'G1'), 'G1b');
    expect(reglasDe(renombrado, 'GB').salientes).toEqual({ mismos_salientes_que: 'G1b' });
    const sin = quitarGalibo(ref, indiceDe(ref, 'G1'));
    expect(problemasDe(sin, 'GB').map((p) => [p.codigo, p.detalle])).toEqual([['salientes_referencia_inexistente', 'G1']]);
    expect(resolverSalientes(sin, indiceDe(sin, 'GB'))).toEqual({ ok: false, error: 'inexistente', galibo: 'G1' });
  });

  it('la validación señala una referencia a otra referencia, y las fórmulas con kh de la tabla referida si no hay tabla de k_h', () => {
    const c = coleccion();
    const gb = indiceDe(c, 'GB');
    const cadena = { ...usarSalientesDe(c, gb, 'G1'), galibos: usarSalientesDe(c, gb, 'G1').galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, salientes: { mismos_salientes_que: 'GA' } } } : g)) };
    expect(problemasDe(cadena, 'GB').map((p) => [p.codigo, p.detalle])).toEqual([['salientes_referencia_no_propia', 'G1']]);
    const sinTabla = { ...c, galibos: usarSalientesDe(c, gb, 'GA').galibos.map((g) => (g.nombre === 'GB' ? { ...g, reglas: { datos: g.reglas.datos, salientes: g.reglas.salientes } } : g)) };
    expect(problemasDe(sinTabla, 'GB').map((p) => p.codigo)).toEqual(['saliente_sin_kh', 'saliente_sin_kh', 'saliente_sin_kh', 'saliente_sin_kh']);
  });

  it('el fichero guarda la referencia y la vuelve a leer, y rechaza claves de más', () => {
    const c = usarSalientesDe(coleccion(), indiceDe(coleccion(), 'GB'), 'G1');
    expect(serializarColeccionGalibos(c)).toContain('"mismos_salientes_que": "G1"');
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
    const rara = JSON.parse(serializarColeccionGalibos(c));
    rara.galibos[indiceDe(c, 'GB')].reglas.salientes.otra = 1;
    expect(leerColeccionGalibos(JSON.stringify(rara)).ok).toBe(false);
  });
});
