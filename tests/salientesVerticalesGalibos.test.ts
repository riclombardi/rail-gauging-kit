import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolverVerticales, valorSalienteVertical } from '../src/core/galibos/cinematica';
import { anadirGalibo, ErrorEdicionGalibos, galiboNuevo, quitarGalibo, renombrarGalibo } from '../src/core/galibos/edicion';
import { escribirSalienteVertical, galibosConVerticalesReferibles, usarVerticalesDe, usarVerticalesPropios } from '../src/core/galibos/edicionVerticales';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import type { ColeccionGalibos, TablaVerticales } from '../src/core/galibos/modelo';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, VARIABLES_VERTICALES, verticalesIniciales } from '../src/core/galibos/salientesVerticales';
import { PROBLEMAS_EN_REGLAS, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const indice = (c: ColeccionGalibos, tipo: string, nombre: string) => c.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre);
const propias = (c: ColeccionGalibos, tipo: string, nombre: string): TablaVerticales => {
  const v = c.galibos[indice(c, tipo, nombre)]!.reglas.salientes_verticales;
  if (!v || esReferenciaVerticales(v)) throw new Error('they are not own');
  return v;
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
const problemasDe = (c: ColeccionGalibos, i: number) => problemasColeccion(c).filter((p) => p.donde.galibo === i && (p.codigo.startsWith('verticales_') || p.codigo.startsWith('saliente_vertical')));

describe('which vertical projections each type has', () => {
  it('the upper parts, both; the lower ones, only the lower one (they have no upward faces); the pantograph, none', () => {
    expect([...salientesVerticalesDe('partes_altas')]).toEqual(['inferior', 'superior']);
    expect([...salientesVerticalesDe('partes_bajas')]).toEqual(['inferior']);
    expect(tieneSalientesVerticales('pantografo')).toBe(false);
    expect([...VARIABLES_VERTICALES]).toEqual(['Rv', 'hCR']);
  });

  it('a new gauge starts with the formulas of its type at 0 and the pantograph with none', () => {
    expect(verticalesIniciales('partes_altas')).toEqual({ salientes_verticales: { inferior: 0, superior: 0 } });
    expect(verticalesIniciales('partes_bajas')).toEqual({ salientes_verticales: { inferior: 0 } });
    expect(verticalesIniciales('pantografo')).toEqual({});
    expect('salientes_verticales' in galiboNuevo('X', 'pantografo').reglas).toBe(false);
  });
});

describe('example collection', () => {
  it('G1 has the formulas of table 38 and GI1 that of table 27, and the others of their type refer to them', () => {
    const c = coleccion();
    expect(propias(c, 'partes_altas', 'G1')).toEqual({ inferior: 'min(hCR;50/Rv)', superior: '50/Rv' });
    expect(propias(c, 'partes_bajas', 'GI1')).toEqual({ inferior: 'min(hCR;50/Rv)' });
    for (const g of c.galibos) {
      if (g.nombre === 'G1' || g.nombre === 'GI1') continue;
      expect(g.reglas.salientes_verticales, `${g.tipo} ${g.nombre}`).toEqual({ mismos_salientes_verticales_que: g.tipo === 'partes_altas' ? 'G1' : 'GI1' });
    }
  });

  it('they resolve and have no problems', () => {
    const c = coleccion();
    c.galibos.forEach((g, i) => {
      expect(resolverVerticales(c, i).ok, g.nombre).toBe(true);
      expect(problemasDe(c, i), g.nombre).toEqual([]);
    });
  });
});

describe('calculation of the vertical projections', () => {
  const c = coleccion();
  const g1 = propias(c, 'partes_altas', 'G1');

  it('the lower one is the minimum of h_CR and 50/Rv, and the upper one 50/Rv', () => {
    expect(valorSalienteVertical(g1, 'superior', 1000, 3)).toBeCloseTo(0.05, 12);
    expect(valorSalienteVertical(g1, 'inferior', 1000, 3)).toBeCloseTo(0.05, 12);
    expect(valorSalienteVertical(g1, 'superior', 10, 3)).toBeCloseTo(5, 12);
    expect(valorSalienteVertical(g1, 'inferior', 10, 3)).toBe(3); // the minimum prevents the point from going below zero
    expect(valorSalienteVertical(g1, 'inferior', 10, 0.4)).toBe(0.4);
  });

  it('with infinite radius the projection is 0, and with radius 0 the lower one is the height', () => {
    expect(valorSalienteVertical(g1, 'inferior', Number.POSITIVE_INFINITY, 3)).toBe(0);
    expect(valorSalienteVertical(g1, 'inferior', 0, 3)).toBe(3);
  });

  it('a projection the gauge does not have, or a formula that cannot be read, give NaN', () => {
    expect(valorSalienteVertical(propias(c, 'partes_bajas', 'GI1'), 'superior', 1000, 0.2)).toBeNaN();
    expect(valorSalienteVertical({ inferior: '50/(' }, 'inferior', 1000, 3)).toBeNaN();
  });
});

describe('edits of the vertical projections', () => {
  it('writing a formula stores it in canonical form and with the exact names of the variables', () => {
    const c = coleccion();
    const i = indice(c, 'partes_altas', 'G1');
    const nueva = escribirSalienteVertical(c, i, 'inferior', 'MIN(HCR; 60,5/rv)');
    expect(propias(nueva, 'partes_altas', 'G1').inferior).toBe('min(hCR;60.5/Rv)');
    expect(propias(escribirSalienteVertical(c, i, 'superior', 0.01), 'partes_altas', 'G1').superior).toBe(0.01);
    expect(propias(c, 'partes_altas', 'G1').inferior).toBe('min(hCR;50/Rv)'); // the previous collection does not change
  });

  it('rejects a formula that cannot be read, another variable (R, kh) or a value that is not finite', () => {
    const c = coleccion();
    const i = indice(c, 'partes_altas', 'G1');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', '50/('))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', '50/R'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', 'kh'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', Number.NaN))).toBe('valor_no_valido');
  });

  it('the lower parts do not have the upper projection, and the pantograph has none', () => {
    const c = coleccion();
    const gi1 = indice(c, 'partes_bajas', 'GI1');
    expect(codigoDe(() => escribirSalienteVertical(c, gi1, 'superior', '50/Rv'))).toBe('saliente_vertical_no_aplicable');
    expect(codigoDe(() => escribirSalienteVertical(c, gi1, 'inferior', '40/Rv'))).toBe('sin_error');
    const p = anadirGalibo({ ...c, galibos: [] }, 'P', 'pantografo');
    expect(codigoDe(() => escribirSalienteVertical(p, 0, 'inferior', '50/Rv'))).toBe('saliente_vertical_no_aplicable');
  });

  it('with a reference the formulas are not edited; using own ones copies those of the gauge it pointed to', () => {
    const c = coleccion();
    const g2 = indice(c, 'partes_altas', 'G2');
    expect(codigoDe(() => escribirSalienteVertical(c, g2, 'inferior', 1))).toBe('verticales_no_propios');
    const propios = usarVerticalesPropios(c, g2);
    expect(propias(propios, 'partes_altas', 'G2')).toEqual(propias(c, 'partes_altas', 'G1'));
    expect(propias(propios, 'partes_altas', 'G2')).not.toBe(propias(c, 'partes_altas', 'G1'));
    expect(usarVerticalesPropios(propios, g2)).toBe(propios);
  });

  it('only gauges of the same type with own formulas are referred to, and none if another one refers to this one', () => {
    const c = coleccion();
    expect(galibosConVerticalesReferibles(c, indice(c, 'partes_altas', 'G2'))).toEqual(['G1']);
    expect(galibosConVerticalesReferibles(c, indice(c, 'partes_bajas', 'GI2'))).toEqual(['GI1']);
    expect(galibosConVerticalesReferibles(c, indice(c, 'partes_altas', 'G1'))).toEqual([]);
    const g2 = indice(c, 'partes_altas', 'G2');
    expect(codigoDe(() => usarVerticalesDe(c, g2, 'GI1'))).toBe('referencia_no_valida'); // of another type
    expect(codigoDe(() => usarVerticalesDe(c, g2, 'GC'))).toBe('referencia_no_valida'); // GC is a reference
    const propios = usarVerticalesPropios(c, g2);
    expect(propias(usarVerticalesDe(propios, g2, 'G1'), 'partes_altas', 'G1')).toEqual(propias(c, 'partes_altas', 'G1')); // and it is a reference again
    expect(usarVerticalesDe(propios, g2, 'G1').galibos[g2]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'G1' });
  });

  it('renaming the referred gauge updates the reference only in those of its type, and removing it leaves it flagged', () => {
    const c = coleccion();
    const renombrado = renombrarGalibo(c, indice(c, 'partes_altas', 'G1'), 'G1 nuevo');
    expect(renombrado.galibos[indice(renombrado, 'partes_altas', 'G2')]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'G1 nuevo' });
    expect(renombrado.galibos[indice(renombrado, 'partes_bajas', 'GI2')]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'GI1' });
    const sin = quitarGalibo(c, indice(c, 'partes_bajas', 'GI1'));
    const gi2 = indice(sin, 'partes_bajas', 'GI2');
    expect(problemasDe(sin, gi2).map((p) => [p.codigo, p.detalle])).toEqual([['verticales_referencia_inexistente', 'GI1']]);
  });
});

describe('validation of the vertical projections', () => {
  it('a new gauge flags its unwritten formulas, one per projection its type has, and the pantograph none', () => {
    const base = { ...coleccion(), galibos: [] };
    const alto = anadirGalibo(base, 'X', 'partes_altas');
    expect(problemasDe(alto, 0).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_sin_escribir', 'inferior'], ['saliente_vertical_sin_escribir', 'superior']]);
    const bajo = anadirGalibo(base, 'X', 'partes_bajas');
    expect(problemasDe(bajo, 0).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_sin_escribir', 'inferior']]);
    expect(problemasDe(anadirGalibo(base, 'X', 'pantografo'), 0)).toEqual([]);
  });

  it('flags formulas that are missing, superfluous or cannot be read, on their cell', () => {
    const c = coleccion();
    const i = indice(c, 'partes_altas', 'G1');
    const con = (v: unknown) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes_verticales: v as TablaVerticales } } : g)) });
    expect(problemasDe(con({ inferior: '50/(', superior: Number.NaN }), i).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_no_valido', 'inferior'], ['saliente_vertical_no_valido', 'superior']]);
    expect(problemasDe(con({ inferior: '50/R', superior: '50/Rv' }), i).map((p) => p.codigo)).toEqual(['saliente_vertical_no_valido']); // R is not a variable here
    expect(problemasDe(con({ inferior: 'min(hCR;50/Rv)' }), i).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_no_valido', 'superior']]);
    const gi1 = indice(c, 'partes_bajas', 'GI1');
    const conSuperior = { ...c, galibos: c.galibos.map((g, k) => (k === gi1 ? { ...g, reglas: { ...g.reglas, salientes_verticales: { inferior: '50/Rv', superior: '50/Rv' } } } : g)) };
    expect(problemasDe(conSuperior, gi1).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_no_aplicable', 'superior']]);
  });

  it('a gauge without the key, if its type needs it, or with it, if it does not need it, is flagged', () => {
    const c = coleccion();
    const sin = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { datos: g.reglas.datos, salientes: g.reglas.salientes } } : g)) };
    expect(problemasDe(sin, indice(sin, 'partes_altas', 'G1')).map((p) => p.codigo)).toEqual(['verticales_faltan']);
    const p = anadirGalibo({ ...c, galibos: [] }, 'P', 'pantografo');
    const con = { ...p, galibos: p.galibos.map((g) => ({ ...g, reglas: { ...g.reglas, salientes_verticales: { inferior: '50/Rv' } } })) };
    expect(problemasDe(con, 0).map((x) => x.codigo)).toEqual(['verticales_no_aplicables']);
  });

  it('a reference to one that is not own either is flagged', () => {
    const c = coleccion();
    const cadena = { ...c, galibos: c.galibos.map((g) => (g.tipo === 'partes_altas' && g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, salientes_verticales: { mismos_salientes_verticales_que: 'GA' } } } : g)) };
    expect(problemasDe(cadena, indice(cadena, 'partes_altas', 'G2')).map((p) => [p.codigo, p.detalle])).toEqual([['verticales_referencia_no_propia', 'G1']]);
  });

  it('the problems of a cell are flagged on it, and the others go to the list', () => {
    for (const codigo of ['saliente_vertical_no_valido', 'saliente_vertical_sin_escribir'] as const) expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    for (const codigo of ['verticales_faltan', 'verticales_no_aplicables', 'verticales_referencia_inexistente', 'verticales_referencia_no_propia', 'saliente_vertical_no_aplicable'] as const) expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(false);
  });
});

describe('file with vertical projections', () => {
  it('it is saved again the same', () => {
    expect(serializarColeccionGalibos(coleccion())).toBe(TEXTO);
    const c = escribirSalienteVertical(coleccion(), indice(coleccion(), 'partes_altas', 'G1'), 'inferior', 0.5);
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('a file without the key is opened, with the problem flagged, and extra keys are rejected', () => {
    const json = JSON.parse(TEXTO);
    delete json.galibos[0].reglas.salientes_verticales;
    const lectura = leerColeccionGalibos(JSON.stringify(json));
    expect(lectura.ok).toBe(true);
    if (lectura.ok) expect(problemasDe(lectura.coleccion, 0).map((p) => p.codigo)).toEqual(['verticales_faltan']);
    const rara = JSON.parse(TEXTO);
    rara.galibos[0].reglas.salientes_verticales.centro = 1;
    expect(leerColeccionGalibos(JSON.stringify(rara)).ok).toBe(false);
  });
});
