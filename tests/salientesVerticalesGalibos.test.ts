import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolverVerticales, valorSalienteVertical } from '../src/core/galibos/cinematica';
import { anadirGalibo, ErrorEdicionGalibos, galiboNuevo, quitarGalibo, renombrarGalibo } from '../src/core/galibos/edicion';
import { escribirSalienteVertical, galibosConVerticalesReferibles, usarVerticalesDe, usarVerticalesPropios } from '../src/core/galibos/edicionVerticales';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import type { ColeccionGalibos, TablaVerticales } from '../src/core/galibos/modelo';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, VARIABLES_VERTICALES, verticalesIniciales } from '../src/core/galibos/salientesVerticales';
import { PROBLEMAS_EN_REGLAS, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const indice = (c: ColeccionGalibos, tipo: string, nombre: string) => c.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre);
const propias = (c: ColeccionGalibos, tipo: string, nombre: string): TablaVerticales => {
  const v = c.galibos[indice(c, tipo, nombre)]!.reglas.salientes_verticales;
  if (!v || esReferenciaVerticales(v)) throw new Error('no son propias');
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

describe('qué salientes verticales tiene cada tipo', () => {
  it('las partes altas, los dos; las bajas, solo el inferior (no tienen caras hacia arriba); el pantógrafo, ninguno', () => {
    expect([...salientesVerticalesDe('partes_altas')]).toEqual(['inferior', 'superior']);
    expect([...salientesVerticalesDe('partes_bajas')]).toEqual(['inferior']);
    expect(tieneSalientesVerticales('pantografo')).toBe(false);
    expect([...VARIABLES_VERTICALES]).toEqual(['Rv', 'hCR']);
  });

  it('un gálibo nuevo empieza con las fórmulas de su tipo a 0 y el pantógrafo sin ninguna', () => {
    expect(verticalesIniciales('partes_altas')).toEqual({ salientes_verticales: { inferior: 0, superior: 0 } });
    expect(verticalesIniciales('partes_bajas')).toEqual({ salientes_verticales: { inferior: 0 } });
    expect(verticalesIniciales('pantografo')).toEqual({});
    expect('salientes_verticales' in galiboNuevo('X', 'pantografo').reglas).toBe(false);
  });
});

describe('colección de ejemplo', () => {
  it('G1 tiene las fórmulas de la tabla 38 y GI1 la de la tabla 27, y los demás de su tipo hacen referencia a ellos', () => {
    const c = coleccion();
    expect(propias(c, 'partes_altas', 'G1')).toEqual({ inferior: 'min(hCR;50/Rv)', superior: '50/Rv' });
    expect(propias(c, 'partes_bajas', 'GI1')).toEqual({ inferior: 'min(hCR;50/Rv)' });
    for (const g of c.galibos) {
      if (g.nombre === 'G1' || g.nombre === 'GI1') continue;
      expect(g.reglas.salientes_verticales, `${g.tipo} ${g.nombre}`).toEqual({ mismos_salientes_verticales_que: g.tipo === 'partes_altas' ? 'G1' : 'GI1' });
    }
  });

  it('se resuelven y no tienen problemas', () => {
    const c = coleccion();
    c.galibos.forEach((g, i) => {
      expect(resolverVerticales(c, i).ok, g.nombre).toBe(true);
      expect(problemasDe(c, i), g.nombre).toEqual([]);
    });
  });
});

describe('cálculo de los salientes verticales', () => {
  const c = coleccion();
  const g1 = propias(c, 'partes_altas', 'G1');

  it('el inferior es el mínimo entre h_CR y 50/Rv, y el superior 50/Rv', () => {
    expect(valorSalienteVertical(g1, 'superior', 1000, 3)).toBeCloseTo(0.05, 12);
    expect(valorSalienteVertical(g1, 'inferior', 1000, 3)).toBeCloseTo(0.05, 12);
    expect(valorSalienteVertical(g1, 'superior', 10, 3)).toBeCloseTo(5, 12);
    expect(valorSalienteVertical(g1, 'inferior', 10, 3)).toBe(3); // el mínimo impide que el punto baje de cero
    expect(valorSalienteVertical(g1, 'inferior', 10, 0.4)).toBe(0.4);
  });

  it('con radio infinito el saliente es 0, y con radio 0 el inferior es la altura', () => {
    expect(valorSalienteVertical(g1, 'inferior', Number.POSITIVE_INFINITY, 3)).toBe(0);
    expect(valorSalienteVertical(g1, 'inferior', 0, 3)).toBe(3);
  });

  it('un saliente que el gálibo no tiene, o una fórmula que no se lee, dan NaN', () => {
    expect(valorSalienteVertical(propias(c, 'partes_bajas', 'GI1'), 'superior', 1000, 0.2)).toBeNaN();
    expect(valorSalienteVertical({ inferior: '50/(' }, 'inferior', 1000, 3)).toBeNaN();
  });
});

describe('ediciones de los salientes verticales', () => {
  it('escribir una fórmula la guarda en forma canónica y con los nombres exactos de las variables', () => {
    const c = coleccion();
    const i = indice(c, 'partes_altas', 'G1');
    const nueva = escribirSalienteVertical(c, i, 'inferior', 'MIN(HCR; 60,5/rv)');
    expect(propias(nueva, 'partes_altas', 'G1').inferior).toBe('min(hCR;60.5/Rv)');
    expect(propias(escribirSalienteVertical(c, i, 'superior', 0.01), 'partes_altas', 'G1').superior).toBe(0.01);
    expect(propias(c, 'partes_altas', 'G1').inferior).toBe('min(hCR;50/Rv)'); // la colección anterior no cambia
  });

  it('rechaza una fórmula que no se lee, otra variable (R, kh) o un valor que no es finito', () => {
    const c = coleccion();
    const i = indice(c, 'partes_altas', 'G1');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', '50/('))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', '50/R'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', 'kh'))).toBe('formula_no_valida');
    expect(codigoDe(() => escribirSalienteVertical(c, i, 'inferior', Number.NaN))).toBe('valor_no_valido');
  });

  it('las partes bajas no tienen el saliente superior, y el pantógrafo no tiene ninguno', () => {
    const c = coleccion();
    const gi1 = indice(c, 'partes_bajas', 'GI1');
    expect(codigoDe(() => escribirSalienteVertical(c, gi1, 'superior', '50/Rv'))).toBe('saliente_vertical_no_aplicable');
    expect(codigoDe(() => escribirSalienteVertical(c, gi1, 'inferior', '40/Rv'))).toBe('sin_error');
    const p = anadirGalibo({ ...c, galibos: [] }, 'P', 'pantografo');
    expect(codigoDe(() => escribirSalienteVertical(p, 0, 'inferior', '50/Rv'))).toBe('saliente_vertical_no_aplicable');
  });

  it('con una referencia no se editan las fórmulas; usar las propias copia las del gálibo al que remitía', () => {
    const c = coleccion();
    const g2 = indice(c, 'partes_altas', 'G2');
    expect(codigoDe(() => escribirSalienteVertical(c, g2, 'inferior', 1))).toBe('verticales_no_propios');
    const propios = usarVerticalesPropios(c, g2);
    expect(propias(propios, 'partes_altas', 'G2')).toEqual(propias(c, 'partes_altas', 'G1'));
    expect(propias(propios, 'partes_altas', 'G2')).not.toBe(propias(c, 'partes_altas', 'G1'));
    expect(usarVerticalesPropios(propios, g2)).toBe(propios);
  });

  it('solo se hace referencia a gálibos del mismo tipo con fórmulas propias, y a ninguno si otro se refiere a este', () => {
    const c = coleccion();
    expect(galibosConVerticalesReferibles(c, indice(c, 'partes_altas', 'G2'))).toEqual(['G1']);
    expect(galibosConVerticalesReferibles(c, indice(c, 'partes_bajas', 'GI2'))).toEqual(['GI1']);
    expect(galibosConVerticalesReferibles(c, indice(c, 'partes_altas', 'G1'))).toEqual([]);
    const g2 = indice(c, 'partes_altas', 'G2');
    expect(codigoDe(() => usarVerticalesDe(c, g2, 'GI1'))).toBe('referencia_no_valida'); // de otro tipo
    expect(codigoDe(() => usarVerticalesDe(c, g2, 'GC'))).toBe('referencia_no_valida'); // GC es una referencia
    const propios = usarVerticalesPropios(c, g2);
    expect(propias(usarVerticalesDe(propios, g2, 'G1'), 'partes_altas', 'G1')).toEqual(propias(c, 'partes_altas', 'G1')); // y vuelve a ser referencia
    expect(usarVerticalesDe(propios, g2, 'G1').galibos[g2]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'G1' });
  });

  it('renombrar el gálibo referido actualiza la referencia solo en los de su tipo, y quitarlo la deja señalada', () => {
    const c = coleccion();
    const renombrado = renombrarGalibo(c, indice(c, 'partes_altas', 'G1'), 'G1 nuevo');
    expect(renombrado.galibos[indice(renombrado, 'partes_altas', 'G2')]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'G1 nuevo' });
    expect(renombrado.galibos[indice(renombrado, 'partes_bajas', 'GI2')]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'GI1' });
    const sin = quitarGalibo(c, indice(c, 'partes_bajas', 'GI1'));
    const gi2 = indice(sin, 'partes_bajas', 'GI2');
    expect(problemasDe(sin, gi2).map((p) => [p.codigo, p.detalle])).toEqual([['verticales_referencia_inexistente', 'GI1']]);
  });
});

describe('validación de los salientes verticales', () => {
  it('un gálibo nuevo señala sus fórmulas sin escribir, una por saliente que tiene su tipo, y el pantógrafo ninguna', () => {
    const base = { ...coleccion(), galibos: [] };
    const alto = anadirGalibo(base, 'X', 'partes_altas');
    expect(problemasDe(alto, 0).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_sin_escribir', 'inferior'], ['saliente_vertical_sin_escribir', 'superior']]);
    const bajo = anadirGalibo(base, 'X', 'partes_bajas');
    expect(problemasDe(bajo, 0).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_sin_escribir', 'inferior']]);
    expect(problemasDe(anadirGalibo(base, 'X', 'pantografo'), 0)).toEqual([]);
  });

  it('señala unas fórmulas que faltan, que sobran o que no se leen, en su celda', () => {
    const c = coleccion();
    const i = indice(c, 'partes_altas', 'G1');
    const con = (v: unknown) => ({ ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, reglas: { ...g.reglas, salientes_verticales: v as TablaVerticales } } : g)) });
    expect(problemasDe(con({ inferior: '50/(', superior: Number.NaN }), i).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_no_valido', 'inferior'], ['saliente_vertical_no_valido', 'superior']]);
    expect(problemasDe(con({ inferior: '50/R', superior: '50/Rv' }), i).map((p) => p.codigo)).toEqual(['saliente_vertical_no_valido']); // R no es una variable de aquí
    expect(problemasDe(con({ inferior: 'min(hCR;50/Rv)' }), i).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_no_valido', 'superior']]);
    const gi1 = indice(c, 'partes_bajas', 'GI1');
    const conSuperior = { ...c, galibos: c.galibos.map((g, k) => (k === gi1 ? { ...g, reglas: { ...g.reglas, salientes_verticales: { inferior: '50/Rv', superior: '50/Rv' } } } : g)) };
    expect(problemasDe(conSuperior, gi1).map((p) => [p.codigo, p.donde.vertical])).toEqual([['saliente_vertical_no_aplicable', 'superior']]);
  });

  it('un gálibo sin la clave, si su tipo la necesita, o con ella, si no la necesita, se señala', () => {
    const c = coleccion();
    const sin = { ...c, galibos: c.galibos.map((g) => (g.nombre === 'G1' ? { ...g, reglas: { datos: g.reglas.datos, salientes: g.reglas.salientes } } : g)) };
    expect(problemasDe(sin, indice(sin, 'partes_altas', 'G1')).map((p) => p.codigo)).toEqual(['verticales_faltan']);
    const p = anadirGalibo({ ...c, galibos: [] }, 'P', 'pantografo');
    const con = { ...p, galibos: p.galibos.map((g) => ({ ...g, reglas: { ...g.reglas, salientes_verticales: { inferior: '50/Rv' } } })) };
    expect(problemasDe(con, 0).map((x) => x.codigo)).toEqual(['verticales_no_aplicables']);
  });

  it('una referencia a una que tampoco es propia se señala', () => {
    const c = coleccion();
    const cadena = { ...c, galibos: c.galibos.map((g) => (g.tipo === 'partes_altas' && g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, salientes_verticales: { mismos_salientes_verticales_que: 'GA' } } } : g)) };
    expect(problemasDe(cadena, indice(cadena, 'partes_altas', 'G2')).map((p) => [p.codigo, p.detalle])).toEqual([['verticales_referencia_no_propia', 'G1']]);
  });

  it('los problemas de una celda se señalan en ella, y los demás van a la lista', () => {
    for (const codigo of ['saliente_vertical_no_valido', 'saliente_vertical_sin_escribir'] as const) expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(true);
    for (const codigo of ['verticales_faltan', 'verticales_no_aplicables', 'verticales_referencia_inexistente', 'verticales_referencia_no_propia', 'saliente_vertical_no_aplicable'] as const) expect(PROBLEMAS_EN_REGLAS.has(codigo), codigo).toBe(false);
  });
});

describe('fichero con salientes verticales', () => {
  it('se vuelve a guardar igual', () => {
    expect(serializarColeccionGalibos(coleccion())).toBe(TEXTO);
    const c = escribirSalienteVertical(coleccion(), indice(coleccion(), 'partes_altas', 'G1'), 'inferior', 0.5);
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('un fichero sin la clave se abre, con el problema señalado, y las claves de más se rechazan', () => {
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
