import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { salienteSobreancho, valorSaliente } from '../src/core/galibos/cinematica';
import { anadirGalibo, ErrorEdicionGalibos, galiboNuevo } from '../src/core/galibos/edicion';
import { escribirDato } from '../src/core/galibos/edicionReglas';
import { anadirFilaSalientes, escribirLimiteSaliente, escribirSaliente, quitarFilaSalientes } from '../src/core/galibos/edicionSalientes';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { CURVAS, type ColeccionGalibos } from '../src/core/galibos/modelo';
import { salientesIniciales, usaKhEnSalientes, VARIABLES_SALIENTES } from '../src/core/galibos/salientes';
import { PROBLEMAS_EN_REGLAS, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const indiceDe = (c: ColeccionGalibos, nombre: string) => c.galibos.findIndex((g) => g.nombre === nombre);
const reglasDe = (c: ColeccionGalibos, nombre: string) => c.galibos[indiceDe(c, nombre)]!.reglas;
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
  problemasColeccion(c).filter((p) => p.donde.galibo === indiceDe(c, nombre) && (p.codigo.startsWith('salientes_') || p.codigo.startsWith('saliente_')));

describe('tabla de salientes: la colección de ejemplo', () => {
  it('las variables de las fórmulas son R y kh, y las curvas, la interior y la exterior', () => {
    expect([...VARIABLES_SALIENTES]).toEqual(['R', 'kh']);
    expect([...CURVAS]).toEqual(['interior', 'exterior']);
  });

  it('G1 tiene la tabla 38 de la norma, sin kh', () => {
    const { salientes } = reglasDe(coleccion(), 'G1');
    expect(salientes).toEqual({ limites: [250], filas: [{ interior: '50/R-0.185', exterior: '60/R-0.225' }, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(usaKhEnSalientes(salientes)).toBe(false);
  });

  it('GA tiene la tabla 42 de la norma, con kh', () => {
    const { salientes } = reglasDe(coleccion(), 'GA');
    expect(salientes.limites).toEqual([250]);
    expect(salientes.filas[1]).toEqual({ interior: '3.75/R+16.25*kh/R', exterior: '3.75/R+16.25*kh/R' });
    expect(usaKhEnSalientes(salientes)).toBe(true);
  });

  it('G1 y GA no tienen problemas de salientes; los gálibos sin datos la tienen en su valor inicial, señalada', () => {
    const c = coleccion();
    expect(problemasDe(c, 'G1')).toEqual([]);
    expect(problemasDe(c, 'GA')).toEqual([]);
    expect(reglasDe(c, 'GB').salientes).toEqual(salientesIniciales());
    expect(problemasDe(c, 'GB').map((p) => p.codigo)).toEqual(['salientes_limite_fuera_de_rango']);
  });
});

describe('cálculo de los salientes', () => {
  const c = coleccion();
  const g1 = reglasDe(c, 'G1');
  const ga = reglasDe(c, 'GA');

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
    expect(reglasDe(nueva, 'G1').salientes.filas[0]).toEqual({ interior: '50.5/R-0.185', exterior: '60/R-0.225' });
    expect(escribirSaliente(c, i, 1, 'exterior', 0.01).galibos[i]!.reglas.salientes.filas[1]!.exterior).toBe(0.01);
    expect(reglasDe(c, 'G1').salientes.filas[0]!.interior).toBe('50/R-0.185'); // la colección anterior no cambia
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

  it('en las partes bajas y el pantógrafo no hay tabla de k_h, así que los salientes no pueden llevar kh', () => {
    for (const tipo of ['partes_bajas', 'pantografo'] as const) {
      const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'X', tipo);
      expect(codigoDe(() => escribirSaliente(c, 0, 0, 'interior', '1/R+kh')), tipo).toBe('kh_solo_partes_altas');
      expect(codigoDe(() => escribirSaliente(c, 0, 0, 'interior', '1/R')), tipo).toBe('sin_error');
    }
  });

  it('un límite tiene que ser mayor que R_min, mayor que el anterior y menor que el siguiente', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1'); // R_min = 150
    expect(reglasDe(escribirLimiteSaliente(c, i, 0, 300), 'G1').salientes.limites).toEqual([300]);
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 150))).toBe('saliente_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 100))).toBe('saliente_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 3, 300))).toBe('horquilla_inexistente');
    const tres = anadirFilaSalientes(c, i); // límites [250, 250]
    expect(codigoDe(() => escribirLimiteSaliente(tres, i, 1, 250))).toBe('saliente_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteSaliente(tres, i, 0, 260))).toBe('saliente_limite_fuera_de_orden');
    expect(reglasDe(escribirLimiteSaliente(tres, i, 1, 400), 'G1').salientes.limites).toEqual([250, 400]);
  });

  it('el límite de un gálibo que hace referencia a otro se compara con el R_min de los datos a los que remite', () => {
    const c = coleccion(); // GC remite a G1: R_min = 150
    const i = indiceDe(c, 'GC');
    expect(codigoDe(() => escribirLimiteSaliente(c, i, 0, 100))).toBe('saliente_limite_fuera_de_rango');
    expect(reglasDe(escribirLimiteSaliente(c, i, 0, 200), 'GC').salientes.limites).toEqual([200]);
  });

  it('añadir una horquilla copia la de arriba (y se señala hasta cambiar su límite); quitar borra la de arriba y deja al menos dos', () => {
    const c = coleccion();
    const i = indiceDe(c, 'G1');
    const mas = anadirFilaSalientes(c, i);
    expect(reglasDe(mas, 'G1').salientes).toEqual({ limites: [250, 250], filas: [...reglasDe(c, 'G1').salientes.filas, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(problemasDe(mas, 'G1').map((p) => [p.codigo, p.donde.limiteRadio])).toEqual([['salientes_limite_no_creciente', 1]]);
    expect(reglasDe(quitarFilaSalientes(mas, i), 'G1').salientes).toEqual(reglasDe(c, 'G1').salientes);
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
    const sin = { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes: { ...g.reglas.salientes, filas: [{ interior: '1/R+kh', exterior: 1 }, g.reglas.salientes.filas[1]!] } } } : g)) };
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
