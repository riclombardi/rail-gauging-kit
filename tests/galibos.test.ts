import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  anadirGalibo,
  anadirPunto,
  duplicarGalibo,
  ErrorEdicionGalibos,
  escribirCoordenada,
  galiboNuevo,
  nombreLibre,
  quitarGalibo,
  quitarUltimoPunto,
  renombrarGalibo,
} from '../src/core/galibos/edicion';
import { conExtensionGalibos, leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { alturaMarcada, contornoCompleto, marcas, rangoDeDibujo } from '../src/core/galibos/geometria';
import type { ColeccionGalibos } from '../src/core/galibos/modelo';
import { CONDICIONES_ORDEN, respetaOrden, rompeOrden } from '../src/core/galibos/orden';
import { salientesIniciales } from '../src/core/galibos/salientes';
import { verticalesIniciales } from '../src/core/galibos/salientesVerticales';
import { nombresDePuntos, posicionP, posicionPT, puntoDelEje, puntosCompletos, tienePuntosPPT } from '../src/core/galibos/reglas';
import { ALTURA_DE_SEPARACION, enRango, rangoDe, RANGO_B, RANGOS_H } from '../src/core/galibos/rangos';
import { ampliacionDe, AMPLIACION_MAXIMA, ampliar, centroDe, desplazar, metrosPorPixel, PASO_ZOOM, viewBoxDe, vistaCompleta } from '../src/core/galibos/vista';
import { datosNulos } from '../src/core/galibos/datosBasicos';
import { PROBLEMAS_EN_PUNTO, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('./datos/galibos-prueba.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

/**
 * The problems of a collection without those of the rules (basic data and projections, which the rules tests look at): new gauges and several of the
 * example ones have them at 0, and here the ones about the points are of interest.
 */
const problemas = (c: ColeccionGalibos) => problemasColeccion(c).filter((p) => p.codigo !== 'dato_no_positivo' && !p.codigo.startsWith('salientes_') && !p.codigo.startsWith('saliente_vertical') && !p.codigo.startsWith('verticales_'));

const codigoDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErrorEdicionGalibos) return e.codigo;
    throw e;
  }
  return 'sin_error';
};

describe('example gauge collection', () => {
  it('it has the nine gauges, with their points (without the axis one, which is deduced), and no problems', () => {
    const c = coleccion();
    expect(c.galibos.map((g) => [g.nombre, g.puntos.length])).toEqual([
      ['G1', 7], ['G2', 6], ['GA', 7], ['GB', 6], ['GC', 5], ['GEA16', 7], ['GEB16', 7], ['GEC16', 5], ['GHE16', 9],
    ]);
    expect(problemas(c)).toEqual([]);
  });

  it('G1 is the starting table: points from bottom to top, without the names of the points or the axis one, which are deduced', () => {
    const g1 = coleccion().galibos[0]!;
    expect(g1.puntos.map((p) => [p.b, p.h])).toEqual([[1.62, 0.4], [1.62, 1.17], [1.645, 1.17], [1.645, 3.25], [1.425, 3.7], [1.12, 4.01], [0.525, 4.31]]);
    expect(g1).not.toHaveProperty('descripcion');
  });

  it('the axis point is deduced from the PT: b = 0 and the maximum height, that of the last point of the starting table', () => {
    const alturas: Record<string, number> = { G1: 4.31, G2: 4.68, GA: 4.35, GB: 4.35, GC: 4.7, GEA16: 4.35, GEB16: 4.35, GEC16: 4.7, GHE16: 4.33 };
    for (const g of coleccion().galibos) {
      expect(puntoDelEje(g.puntos, g.tipo), g.nombre).toEqual({ b: 0, h: alturas[g.nombre] });
      expect(puntosCompletos(g.puntos, g.tipo)).toHaveLength(g.puntos.length + 1);
      expect(puntosCompletos(g.puntos, g.tipo).at(-1)).toEqual(puntoDelEje(g.puntos, g.tipo));
    }
  });

});

describe('rules that name the points', () => {
  // The position of P and PT of each example gauge, in the starting table.
  const esperados: Record<string, [number, number]> = { G1: [3, 6], G2: [3, 5], GA: [3, 6], GB: [3, 5], GC: [3, 4], GEA16: [3, 6], GEB16: [3, 6], GEC16: [3, 4], GHE16: [5, 8] };

  it('P is the highest of those with the greatest b and PT the outermost of those with the greatest h, in the nine gauges', () => {
    for (const g of coleccion().galibos) expect([posicionP(g.puntos), posicionPT(g.puntos)], g.nombre).toEqual(esperados[g.nombre]);
  });

  it('each stored point carries its name: almost all none, and the axis one neither', () => {
    const nombres = nombresDePuntos(coleccion().galibos[0]!.puntos, 'partes_altas');
    expect(nombres.map((n) => n.join('/'))).toEqual(['', '', '', 'P', '', '', 'PT']);
  });

  it('the axis point follows the PT when it changes, and does not exist without valid points', () => {
    const c = escribirCoordenada(coleccion(), 0, 6, 'h', 4.5);
    expect(puntoDelEje(c.galibos[0]!.puntos, 'partes_altas')).toEqual({ b: 0, h: 4.5 });
    expect(puntoDelEje([], 'partes_altas')).toBeNull();
    expect(puntosCompletos([], 'partes_altas')).toEqual([]);
    expect(puntoDelEje([{ b: Number.NaN, h: 1 }], 'partes_altas')).toBeNull();
  });

  it('they are recalculated when the gauge changes: P and PT follow the points, not their position', () => {
    const c = escribirCoordenada(coleccion(), 0, 4, 'b', 1.7); // point 5 becomes the widest
    expect(posicionP(c.galibos[0]!.puntos)).toBe(4);
    const subido = escribirCoordenada(c, 0, 6, 'h', 4.5); // and point 7 the highest
    expect(posicionPT(subido.galibos[0]!.puntos)).toBe(6);
  });

  it('the same point can be P and PT, and ties are won by the first one', () => {
    const rectangulo = [{ b: 1, h: 0 }, { b: 1, h: 2 }, { b: 0, h: 2 }];
    expect(nombresDePuntos(rectangulo, 'partes_altas').map((n) => n.join('/'))).toEqual(['', 'P/PT', '']);
    expect(posicionP([{ b: 1, h: 2 }, { b: 1, h: 2 }])).toBe(0);
  });

  it('without valid points there is no P or PT, and points with a value that is not a number are ignored', () => {
    expect([posicionP([]), posicionPT([])]).toEqual([null, null]);
    expect(posicionP([{ b: Number.NaN, h: 1 }, { b: 1, h: 1 }])).toBe(1);
    expect(nombresDePuntos([{ b: Number.NaN, h: Number.NaN }], 'partes_altas')).toEqual([[]]);
  });
});

describe('gauge file', () => {
  const cambiado = (cambio: (j: any) => void) => {
    const j = JSON.parse(TEXTO);
    cambio(j);
    return JSON.stringify(j);
  };

  it('serializing and reading again gives the same collection', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('rejects badly written JSON and an unknown schema version', () => {
    expect(leerColeccionGalibos('{')).toEqual({ ok: false, errores: [{ codigo: 'json_no_valido' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.version_esquema = 2)))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: '2' }] });
  });

  it('the type of each gauge is one of the three fixed ones', () => {
    expect(coleccion().galibos.every((g) => g.tipo === 'partes_altas')).toBe(true);
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].tipo = 'pantografo')))).toMatchObject({ ok: true });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].tipo = 'otro')))).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].tipo', esperado: '"partes_altas", "partes_bajas", "pantografo"' }],
    });
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[0].tipo))).toMatchObject({ ok: false });
  });

  it('rejects unknown keys, such as the name of a point (which is not stored) or a result, and wrong types', () => {
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].resultado = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].resultado' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].puntos[3].nombre_punto = 'P')))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].puntos[3].nombre_punto' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].descripcion = '')))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].descripcion' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].puntos[0].b = '1,62')))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].puntos[0].b', esperado: 'número' }] });
  });

  it('the double extension is added when saving, and a bare .json becomes .gauge.json', () => {
    expect(conExtensionGalibos('C:\\obras\\galibos')).toBe('C:\\obras\\galibos.gauge.json');
    expect(conExtensionGalibos('C:\\obras\\galibos.json')).toBe('C:\\obras\\galibos.gauge.json');
    expect(conExtensionGalibos('C:\\obras\\galibos.GAUGE.json')).toBe('C:\\obras\\galibos.GAUGE.json');
  });
});

describe('point edits', () => {
  it('escribirCoordenada changes only that coordinate, without touching the starting collection', () => {
    const c = coleccion();
    const nueva = escribirCoordenada(c, 0, 1, 'b', 1.7);
    expect(nueva.galibos[0]!.puntos[1]).toEqual({ b: 1.7, h: 1.17 });
    expect(nueva.galibos[1]).toBe(c.galibos[1]);
    expect(c.galibos[0]!.puntos[1]!.b).toBe(1.62);
  });

  it('accepts zero (the track axis) and rejects non-numbers and points that do not exist', () => {
    const c = coleccion();
    expect(escribirCoordenada(c, 0, 0, 'b', 0).galibos[0]!.puntos[0]!.b).toBe(0);
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirCoordenada(c, 0, 99, 'h', 1))).toBe('punto_inexistente');
    expect(codigoDe(() => escribirCoordenada(c, 99, 0, 'h', 1))).toBe('galibo_inexistente');
  });

  it('adding puts at the end a point with the coordinates of the last one, which is flagged as repeated until changed', () => {
    const c = anadirPunto(coleccion(), 0);
    const p = c.galibos[0]!.puntos;
    expect(p).toHaveLength(8);
    expect(p[7]).toEqual({ b: 0.525, h: 4.31 });
    expect(problemas(c).map((x) => x.codigo)).toEqual(['punto_repetido']);
    expect(coleccion().galibos[0]!.puntos).toHaveLength(7);
  });

  it('removing deletes the last point and a gauge keeps at least two', () => {
    const c = quitarUltimoPunto(coleccion(), 0);
    expect(c.galibos[0]!.puntos).toHaveLength(6);
    expect(c.galibos[0]!.puntos.at(-1)).toEqual({ b: 1.12, h: 4.01 });
    const minimo = { ...c, galibos: [{ ...c.galibos[0]!, puntos: c.galibos[0]!.puntos.slice(0, 2) }] };
    expect(codigoDe(() => quitarUltimoPunto(minimo, 0))).toBe('puntos_minimos');
    expect(codigoDe(() => anadirPunto(coleccion(), 99))).toBe('galibo_inexistente');
  });

});

describe('coordinate ranges by type', () => {
  it('widths go from 0 to 2 m in all types and heights depend on the type', () => {
    expect(RANGO_B).toEqual({ min: 0, max: 2, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.partes_altas).toEqual({ min: 0.1, max: 5, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.partes_bajas).toEqual({ min: 0, max: 0.4, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.pantografo).toEqual({ min: 4, max: 6.5, minIncluido: false, maxIncluido: false });
    for (const tipo of ['partes_altas', 'partes_bajas', 'pantografo'] as const) expect(rangoDe(tipo, 'b')).toBe(RANGO_B);
    expect(rangoDe('pantografo', 'h')).toBe(RANGOS_H.pantografo);
  });

  it('in the upper parts h goes from 0,1 to 5, ends included', () => {
    const r = rangoDe('partes_altas', 'h');
    expect([0.1, 0.4, 0.4001, 3, 4.999, 5].every((v) => enRango(v, r))).toBe(true);
    expect([0.0999, 0, 5.0001, -1].some((v) => enRango(v, r))).toBe(false);
  });

  it('in the lower parts h goes from 0 to 0,4, ends included', () => {
    const r = rangoDe('partes_bajas', 'h');
    expect([0, 0.2, 0.4].every((v) => enRango(v, r))).toBe(true);
    expect([-0.0001, 0.4001, 1].some((v) => enRango(v, r))).toBe(false);
  });

  it('in the pantograph h is greater than 4 and smaller than 6,5, ends excluded', () => {
    const r = rangoDe('pantografo', 'h');
    expect([4.0001, 5, 6.4999].every((v) => enRango(v, r))).toBe(true);
    expect([4, 6.5, 3.9, 7].some((v) => enRango(v, r))).toBe(false);
  });

  it('b goes from 0 to 2, ends included, and a value that is not a number is in no range', () => {
    expect([0, 1.72, 2].every((v) => enRango(v, RANGO_B))).toBe(true);
    expect([-0.001, 2.001].some((v) => enRango(v, RANGO_B))).toBe(false);
    expect([Number.NaN, Number.POSITIVE_INFINITY].some((v) => enRango(v, RANGO_B))).toBe(false);
  });

  it('the nine example upper-parts gauges meet the ranges, and their ends are valid', () => {
    for (const g of coleccion().galibos) {
      expect(g.puntos.every((p) => enRango(p.b, rangoDe(g.tipo, 'b')) && enRango(p.h, rangoDe(g.tipo, 'h'))), g.nombre).toBe(true);
    }
    expect(coleccion().galibos[0]!.puntos[0]!.h).toBe(0.4); // the first point of G1 is right at the lower limit
  });

  it('writing a coordinate outside the range of its type is rejected, and inside it is accepted', () => {
    const c = coleccion();
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', 0.05))).toBe('fuera_de_rango');
    expect(codigoDe(() => escribirCoordenada(c, 0, 6, 'h', 5.01))).toBe('fuera_de_rango');
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'b', 2.01))).toBe('fuera_de_rango');
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'b', -0.1))).toBe('fuera_de_rango');
    expect(escribirCoordenada(c, 0, 6, 'h', 5).galibos[0]!.puntos[6]!.h).toBe(5);
    expect(escribirCoordenada(c, 0, 0, 'b', 2).galibos[0]!.puntos[0]!.b).toBe(2);
    const bajas = anadirGalibo({ ...c, galibos: [] }, 'bajas', 'partes_bajas');
    expect(codigoDe(() => escribirCoordenada(bajas, 0, 0, 'h', 0.5))).toBe('fuera_de_rango');
    expect(escribirCoordenada(bajas, 0, 0, 'h', 0.1).galibos[0]!.puntos[0]!.h).toBe(0.1);
    const pantografo = anadirGalibo({ ...c, galibos: [] }, 'pantografo', 'pantografo');
    expect(codigoDe(() => escribirCoordenada(pantografo, 0, 0, 'h', 4))).toBe('fuera_de_rango');
    expect(escribirCoordenada(pantografo, 0, 0, 'h', 6.4).galibos[0]!.puntos[0]!.h).toBe(6.4);
  });

  it('a new gauge of each type starts with two points at 0, which are flagged if they do not fit its type', () => {
    const vacia = { ...coleccion(), galibos: [] };
    expect(problemas(anadirGalibo(vacia, 'X', 'partes_bajas')).map((p) => p.codigo)).toEqual(['punto_repetido']); // 0 is in the range of the lower parts
    expect(problemas(anadirGalibo(vacia, 'X', 'partes_altas')).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']); // h = 0 < 0,4
    expect(problemas(anadirGalibo(vacia, 'X', 'pantografo')).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']);
  });

});

describe('P and PT only exist in the upper parts', () => {
  const puntos = coleccion().galibos[0]!.puntos;

  it('only the upper parts have P and PT points', () => {
    expect(tienePuntosPPT('partes_altas')).toBe(true);
    expect(tienePuntosPPT('partes_bajas')).toBe(false);
    expect(tienePuntosPPT('pantografo')).toBe(false);
  });

  it('in the lower parts and the pantograph no point has a name', () => {
    for (const tipo of ['partes_bajas', 'pantografo'] as const) {
      expect(nombresDePuntos(puntos, tipo).every((n) => n.length === 0), tipo).toBe(true);
    }
    expect(nombresDePuntos(puntos, 'partes_altas').some((n) => n.length > 0)).toBe(true);
  });

  it('without PT there is no axis point: in the lower parts and the pantograph the last point is joined to its mirror image', () => {
    for (const tipo of ['partes_bajas', 'pantografo'] as const) {
      expect(puntoDelEje(puntos, tipo), tipo).toBeNull();
      expect(puntosCompletos(puntos, tipo), tipo).toHaveLength(puntos.length);
    }
    const c = contornoCompleto([{ b: 1, h: 1 }, { b: 0.5, h: 2 }], 'partes_bajas');
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0.5, 2], [1, 1]]);
  });
});

describe('order conditions of the points by type', () => {
  it('upper parts: h does not decrease; lower parts: b does not increase; pantograph: no conditions', () => {
    expect(CONDICIONES_ORDEN.partes_altas).toEqual({ hNoDecrece: true, bNoCrece: false });
    expect(CONDICIONES_ORDEN.partes_bajas).toEqual({ hNoDecrece: false, bNoCrece: true });
    expect(CONDICIONES_ORDEN.pantografo).toEqual({ hNoDecrece: false, bNoCrece: false });
  });

  it('rompeOrden compares a point with the previous one in the coordinate that corresponds to the type', () => {
    expect(rompeOrden('partes_altas', 'h', 2, 1.9)).toBe(true);
    expect(rompeOrden('partes_altas', 'h', 2, 2)).toBe(false);
    expect(rompeOrden('partes_altas', 'h', 2, 3)).toBe(false);
    expect(rompeOrden('partes_altas', 'b', 1, 2)).toBe(false); // the b of the upper parts goes up (1,62 → 1,645 in G1)
    expect(rompeOrden('partes_bajas', 'b', 1, 1.1)).toBe(true);
    expect(rompeOrden('partes_bajas', 'b', 1, 1)).toBe(false);
    expect(rompeOrden('partes_bajas', 'h', 0.3, 0.1)).toBe(false);
    expect(rompeOrden('pantografo', 'h', 6, 4)).toBe(false);
    expect(rompeOrden('pantografo', 'b', 0, 2)).toBe(false);
  });

  it('a value respects the order if it satisfies it with the previous point and with the next one', () => {
    const p = coleccion().galibos[0]!.puntos; // h: 0,4 · 1,17 · 1,17 · 3,25 · 3,7 · 4,01 · 4,31
    expect(respetaOrden('partes_altas', p, 3, 'h', 3.25)).toBe(true);
    expect(respetaOrden('partes_altas', p, 3, 'h', 3.7)).toBe(true); // equal to the next one
    expect(respetaOrden('partes_altas', p, 3, 'h', 3.71)).toBe(false); // greater than the next one
    expect(respetaOrden('partes_altas', p, 3, 'h', 1.16)).toBe(false); // smaller than the previous one
    expect(respetaOrden('partes_altas', p, 0, 'h', 0.4)).toBe(true); // the first one only has a next one
    expect(respetaOrden('partes_altas', p, 6, 'h', 5)).toBe(true); // the last one only has a previous one
  });

  it('in the upper parts, writing an h that goes below the previous point or above the next one is rejected', () => {
    const c = coleccion();
    expect(codigoDe(() => escribirCoordenada(c, 0, 3, 'h', 1.0))).toBe('orden_h');
    expect(codigoDe(() => escribirCoordenada(c, 0, 3, 'h', 3.8))).toBe('orden_h');
    expect(escribirCoordenada(c, 0, 3, 'h', 3.7).galibos[0]!.puntos[3]!.h).toBe(3.7);
    // The b of the upper parts has no conditions: it may go up.
    expect(escribirCoordenada(c, 0, 1, 'b', 1.9).galibos[0]!.puntos[1]!.b).toBe(1.9);
  });

  it('in the lower parts, a b that grows with respect to the previous one or shrinks with respect to the next one is rejected', () => {
    const bajas = { ...coleccion(), galibos: [{ nombre: 'GI', tipo: 'partes_bajas' as const, puntos: [{ b: 1.5, h: 0.1 }, { b: 1.2, h: 0.2 }, { b: 0.5, h: 0.3 }], reglas: galiboNuevo('GI', 'partes_bajas').reglas }] };
    expect(problemas(bajas)).toEqual([]);
    expect(codigoDe(() => escribirCoordenada(bajas, 0, 1, 'b', 1.6))).toBe('orden_b');
    expect(codigoDe(() => escribirCoordenada(bajas, 0, 1, 'b', 0.4))).toBe('orden_b');
    expect(escribirCoordenada(bajas, 0, 1, 'b', 1.5).galibos[0]!.puntos[1]!.b).toBe(1.5);
    expect(escribirCoordenada(bajas, 0, 1, 'h', 0.05).galibos[0]!.puntos[1]!.h).toBe(0.05); // the h of the lower parts has no conditions
  });

  it('in the pantograph there are no order conditions', () => {
    const p = { ...coleccion(), galibos: [{ nombre: 'P', tipo: 'pantografo' as const, puntos: [{ b: 0.5, h: 6 }, { b: 1.5, h: 4.5 }, { b: 0.2, h: 5 }], reglas: coleccion().galibos[0]!.reglas }] };
    expect(problemas(p)).toEqual([]);
    expect(escribirCoordenada(p, 0, 1, 'h', 6.4).galibos[0]!.puntos[1]!.h).toBe(6.4);
    expect(escribirCoordenada(p, 0, 2, 'b', 2).galibos[0]!.puntos[2]!.b).toBe(2);
  });

  it('the validation flags the point that breaks the order with respect to the previous one, and the example ones meet it', () => {
    const c = coleccion();
    expect(problemas(c)).toEqual([]);
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [{ ...g, puntos: g.puntos.map((p, k) => (k === 4 ? { ...p, h: 1 } : p)) }, ...c.galibos.slice(1)] };
    expect(problemas(mal)).toEqual([
      { codigo: 'orden_h', donde: { galibo: 0, punto: 4, coordenada: 'h' } },
    ]);
  });
});

describe('gauge type', () => {
  it('the type is fixed when the gauge is created: each new gauge is of the type it is given, and the example ones, upper parts', () => {
    const vacia = { ...coleccion(), galibos: [] };
    for (const tipo of ['partes_altas', 'partes_bajas', 'pantografo'] as const) {
      expect(anadirGalibo(vacia, 'X', tipo).galibos[0]).toEqual({ nombre: 'X', tipo, puntos: [{ b: 0, h: 0 }, { b: 0, h: 0 }], reglas: { datos: datosNulos(tipo), salientes: salientesIniciales(), ...verticalesIniciales(tipo) } });
      expect(galiboNuevo('X', tipo).tipo).toBe(tipo);
    }
    expect(coleccion().galibos.every((g) => g.tipo === 'partes_altas')).toBe(true);
  });

  it('there is no way to change the type of a gauge: the edits module has no such function', async () => {
    const ediciones = await import('../src/core/galibos/edicion');
    expect('cambiarTipo' in ediciones).toBe(false);
  });

  it('a duplicate keeps the type, and gauges of several types can be in the same collection', () => {
    const c = anadirGalibo(coleccion(), 'bajo', 'partes_bajas');
    const d = duplicarGalibo(c, c.galibos.length - 1);
    expect(d.galibos.slice(-2).map((g) => [g.nombre, g.tipo])).toEqual([['bajo', 'partes_bajas'], ['bajo 2', 'partes_bajas']]);
    expect(d.galibos.filter((g) => g.tipo === 'partes_altas')).toHaveLength(9);
  });

  it('the name of a gauge is unique within its type: there can be an upper-parts one and a lower-parts one with the same name', () => {
    const c = anadirGalibo(coleccion(), 'bajo', 'partes_bajas');
    expect(anadirGalibo(c, 'G1', 'partes_bajas').galibos.at(-1)!.nombre).toBe('G1'); // there is no other G1 in the lower parts
    expect(anadirGalibo(c, 'G1', 'partes_altas').galibos.at(-1)!.nombre).toBe('G1 2');
    expect(codigoDe(() => renombrarGalibo(c, c.galibos.length - 1, 'G1'))).toBe('sin_error');
    expect(codigoDe(() => renombrarGalibo(c, 0, 'GA'))).toBe('galibo_repetido');
    const dos = anadirGalibo(c, 'G1', 'partes_bajas');
    expect(problemas(dos).filter((p) => p.codigo === 'galibo_repetido')).toEqual([]); // the lower G1 and the upper G1 are not repeated
    expect(problemas({ ...dos, galibos: [...dos.galibos, { ...dos.galibos.at(-1)! }] }).filter((p) => p.codigo === 'galibo_repetido')).toEqual([{ codigo: 'galibo_repetido', donde: {}, detalle: 'G1' }]);
  });
});

describe('gauge edits', () => {
  it('renaming removes spaces and does not accept an empty or repeated name', () => {
    const c = coleccion();
    expect(renombrarGalibo(c, 0, ' G1b ').galibos[0]!.nombre).toBe('G1b');
    expect(codigoDe(() => renombrarGalibo(c, 0, '  '))).toBe('galibo_sin_nombre');
    expect(codigoDe(() => renombrarGalibo(c, 0, 'GA'))).toBe('galibo_repetido');
    expect(renombrarGalibo(c, 0, 'G1').galibos[0]!.nombre).toBe('G1');
  });

  it('duplicating adds an independent copy right after, with a free name', () => {
    const c = duplicarGalibo(duplicarGalibo(coleccion(), 0), 0);
    expect(c.galibos.slice(0, 3).map((g) => g.nombre)).toEqual(['G1', 'G1 3', 'G1 2']);
    const editada = escribirCoordenada(c, 1, 0, 'b', 2);
    expect(editada.galibos[0]!.puntos[0]!.b).toBe(1.62);
  });

  it('removing always leaves at least one gauge', () => {
    const c = quitarGalibo(coleccion(), 0);
    expect(c.galibos).toHaveLength(8);
    expect(codigoDe(() => quitarGalibo({ ...c, galibos: [c.galibos[0]!] }, 0))).toBe('ultimo_galibo');
  });

  it('a new gauge has two points at 0 and is flagged until they are written', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'Gauge 1', 'partes_altas');
    expect(c.galibos[0]).toEqual(galiboNuevo('Gauge 1', 'partes_altas'));
    expect(problemas(c).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']);
    expect(nombreLibre(c, 'Gauge 1', 'partes_altas')).toBe('Gauge 1 2');
    expect(nombreLibre(c, 'Gauge 1', 'partes_bajas')).toBe('Gauge 1');
  });
});

describe('problems of the gauges', () => {
  it('flags out-of-range or non-numeric values, and repeated points, at the corresponding point', () => {
    const c = coleccion();
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [{ ...g, puntos: g.puntos.map((p, k) => (k === 1 ? { ...p, b: -1, h: Number.NaN } : p)) }, ...c.galibos.slice(1)] };
    expect(problemas(mal)).toEqual([
      { codigo: 'fuera_de_rango', donde: { galibo: 0, punto: 1, coordenada: 'b' } },
      { codigo: 'valor_no_valido', donde: { galibo: 0, punto: 1, coordenada: 'h' } },
    ]);
  });

  it('the collection needs named gauges, different in each one, and with at least two points', () => {
    const c = coleccion();
    expect(problemas({ ...c, galibos: [] }).map((p) => p.codigo)).toEqual(['sin_galibos']);
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [g, { ...g, nombre: ' ' }, { ...g, nombre: 'G1 ' }, { ...g, nombre: 'otro', puntos: g.puntos.slice(0, 1) }] };
    expect(problemas(mal).map((p) => [p.codigo, p.detalle])).toEqual([
      ['galibo_sin_nombre', '2'],
      ['galibo_repetido', 'G1'],
      ['pocos_puntos', 'otro'],
    ]);
  });

  it('the problems of a point are flagged on its cell and the others go in the list', () => {
    expect(PROBLEMAS_EN_PUNTO.has('punto_repetido')).toBe(true);
    expect(PROBLEMAS_EN_PUNTO.has('fuera_de_rango')).toBe(true);
    expect(PROBLEMAS_EN_PUNTO.has('pocos_puntos')).toBe(false);
  });
});

describe('drawing geometry', () => {
  it('the drawing range is 2 m on each side and from 0 to 5 m, except the pantograph, which reaches 6,5 m, and it covers the gauges', () => {
    expect(rangoDeDibujo('partes_altas')).toEqual({ semiancho: 2, alto: 5 });
    expect(rangoDeDibujo('partes_bajas')).toEqual({ semiancho: 2, alto: 5 });
    expect(rangoDeDibujo('pantografo')).toEqual({ semiancho: 2, alto: 6.5 });
    for (const g of coleccion().galibos) {
      const r = rangoDeDibujo(g.tipo);
      expect(Math.max(...g.puntos.map((p) => p.b))).toBeLessThanOrEqual(r.semiancho);
      expect(Math.max(...g.puntos.map((p) => p.h))).toBeLessThanOrEqual(r.alto);
    }
  });

  it('the complete contour goes up the left and comes down the right, passing through the axis point, which is not repeated', () => {
    const puntos = coleccion().galibos[4]!.puntos; // GC
    const c = contornoCompleto(puntos, 'partes_altas');
    expect(puntos).toHaveLength(5);
    expect(c).toHaveLength(2 * puntos.length + 1);
    expect(c[0]).toEqual({ x: -1.62, h: 0.4 });
    expect(c.at(-1)).toEqual({ x: 1.62, h: 0.4 });
    expect(c[puntos.length]).toEqual({ x: 0, h: 4.7 });
  });

  it('it follows the points in list order and closes on the axis, at the PT height', () => {
    const c = contornoCompleto([{ b: 1, h: 1 }, { b: 0.5, h: 2 }], 'partes_altas');
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0, 2], [0.5, 2], [1, 1]]);
    const cambiado = contornoCompleto([{ b: 0.5, h: 2 }, { b: 1, h: 1 }], 'partes_altas');
    expect(cambiado.map((p) => [p.x, p.h])).toEqual([[-0.5, 2], [-1, 1], [0, 2], [1, 1], [0.5, 2]]);
  });

  it('the marked height is the one that separates the lower parts from the upper ones, h = 0,4, and the pantograph does not have it', () => {
    expect(ALTURA_DE_SEPARACION).toBe(0.4);
    expect(RANGOS_H.partes_bajas.max).toBe(ALTURA_DE_SEPARACION);
    expect(RANGOS_H.partes_bajas.max).toBe(ALTURA_DE_SEPARACION);
    expect(alturaMarcada('partes_altas')).toBe(0.4);
    expect(alturaMarcada('partes_bajas')).toBe(0.4);
    expect(alturaMarcada('pantografo')).toBeNull();
  });

  it('the grid marks go from 0 to where it reaches, every step', () => {
    expect(marcas(2, 0.5)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(marcas(1.9, 0.5)).toEqual([0, 0.5, 1, 1.5]);
  });
});

describe('drawing zoom', () => {
  const rango = rangoDeDibujo('partes_altas');
  const entero = vistaCompleta(rango);

  it('the full view covers the range with a margin and its magnification is 1', () => {
    expect(entero).toEqual({ x: -2.4, y: -5.25, ancho: 4.8, alto: 5.65 });
    expect(ampliacionDe(entero, entero)).toBe(1);
    expect(viewBoxDe(entero)).toBe('-2.4 -5.25 4.8 5.65');
  });

  it('the full view of the pantograph is taller, because its range reaches 6,5 m', () => {
    expect(vistaCompleta(rangoDeDibujo('pantografo'))).toEqual({ x: -2.4, y: -6.75, ancho: 4.8, alto: 7.15 });
  });

  it('zooming in keeps fixed the point of the drawing under the mouse and keeps the proportions', () => {
    const v = ampliar(entero, 2, 1, -3, entero);
    expect(ampliacionDe(v, entero)).toBeCloseTo(2);
    expect(v.alto / v.ancho).toBeCloseTo(entero.alto / entero.ancho);
    // The point (1, -3) occupies the same fraction of the view before and after.
    expect((1 - v.x) / v.ancho).toBeCloseTo((1 - entero.x) / entero.ancho);
    expect((-3 - v.y) / v.alto).toBeCloseTo((-3 - entero.y) / entero.alto);
  });

  it('it does not zoom out beyond the full view nor in beyond the maximum magnification', () => {
    expect(ampliar(entero, 0.5, 0, 0, entero)).toEqual(entero);
    const mucho = ampliar(entero, 1000, 0, -2, entero);
    expect(ampliacionDe(mucho, entero)).toBeCloseTo(AMPLIACION_MAXIMA);
    expect(ampliar(mucho, 2, 0, -2, entero)).toEqual(mucho);
  });

  it('with zoom the view does not leave the drawing, neither when zooming in near the edge nor when panning', () => {
    const borde = ampliar(entero, 4, 2.4, -5.25, entero);
    expect(borde.x + borde.ancho).toBeLessThanOrEqual(entero.x + entero.ancho + 1e-9);
    expect(borde.y).toBeGreaterThanOrEqual(entero.y - 1e-9);
    const lejos = desplazar(borde, 100, 100, entero);
    expect(lejos.x + lejos.ancho).toBeCloseTo(entero.x + entero.ancho);
    expect(lejos.y + lejos.alto).toBeCloseTo(entero.y + entero.alto);
    expect(desplazar(borde, -100, -100, entero)).toMatchObject({ x: entero.x, y: entero.y });
  });

  it('without zoom there is nowhere to pan; with zoom it pans as much as asked', () => {
    expect(desplazar(entero, 1, 1, entero)).toEqual(entero);
    const v = ampliar(entero, 2, 0, -2.5, entero);
    const movida = desplazar(v, 0.1, 0, entero);
    expect(movida.x).toBeCloseTo(v.x + 0.1);
    expect(movida.ancho).toBe(v.ancho);
  });

  it('the buttons zoom around the centre: zooming in and out returns the starting view', () => {
    const c = centroDe(entero);
    const dentro = ampliar(entero, PASO_ZOOM, c.x, c.y, entero);
    expect(centroDe(dentro).x).toBeCloseTo(c.x);
    expect(centroDe(dentro).y).toBeCloseTo(c.y);
    const vuelta = ampliar(dentro, 1 / PASO_ZOOM, centroDe(dentro).x, centroDe(dentro).y, entero);
    expect(vuelta.ancho).toBeCloseTo(entero.ancho);
    expect(vuelta.x).toBeCloseTo(entero.x);
  });

  it('metres per pixel decrease when zooming in, so that a size in pixels does not grow with the zoom', () => {
    const enPantalla = 520;
    const completo = metrosPorPixel(entero, enPantalla);
    expect(completo).toBeCloseTo(4.8 / 520);
    const ampliado = metrosPorPixel(ampliar(entero, 4, 0, -2.5, entero), enPantalla);
    expect(ampliado).toBeCloseTo(completo / 4);
    // A 3 px point measures the same on screen: metres = pixels × metres per pixel, and pixels = metres / metres per pixel.
    expect((3 * ampliado) / ampliado).toBeCloseTo(3);
    expect(metrosPorPixel(entero, 0)).toBe(0);
  });
});
