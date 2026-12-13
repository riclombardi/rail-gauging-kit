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
 * Los problemas de una colección sin los de las reglas (datos básicos y salientes, que miran las pruebas de las reglas):
 * los gálibos nuevos y varios de los de ejemplo los tienen a 0, y aquí interesan los de los puntos.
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

describe('colección de gálibos de ejemplo', () => {
  it('tiene los nueve gálibos, con sus puntos (sin el del eje, que se deduce), y ningún problema', () => {
    const c = coleccion();
    expect(c.galibos.map((g) => [g.nombre, g.puntos.length])).toEqual([
      ['G1', 7], ['G2', 6], ['GA', 7], ['GB', 6], ['GC', 5], ['GEA16', 7], ['GEB16', 7], ['GEC16', 5], ['GHE16', 9],
    ]);
    expect(problemas(c)).toEqual([]);
  });

  it('G1 es la tabla de partida: puntos de abajo arriba, sin el nombre de los puntos ni el del eje, que se deducen', () => {
    const g1 = coleccion().galibos[0]!;
    expect(g1.puntos.map((p) => [p.b, p.h])).toEqual([[1.62, 0.4], [1.62, 1.17], [1.645, 1.17], [1.645, 3.25], [1.425, 3.7], [1.12, 4.01], [0.525, 4.31]]);
    expect(g1).not.toHaveProperty('descripcion');
  });

  it('el punto del eje se deduce del PT: b = 0 y la altura máxima, la del último punto de la tabla de partida', () => {
    const alturas: Record<string, number> = { G1: 4.31, G2: 4.68, GA: 4.35, GB: 4.35, GC: 4.7, GEA16: 4.35, GEB16: 4.35, GEC16: 4.7, GHE16: 4.33 };
    for (const g of coleccion().galibos) {
      expect(puntoDelEje(g.puntos, g.tipo), g.nombre).toEqual({ b: 0, h: alturas[g.nombre] });
      expect(puntosCompletos(g.puntos, g.tipo)).toHaveLength(g.puntos.length + 1);
      expect(puntosCompletos(g.puntos, g.tipo).at(-1)).toEqual(puntoDelEje(g.puntos, g.tipo));
    }
  });

});

describe('reglas que dan nombre a los puntos', () => {
  // La posición de P y de PT de cada gálibo de ejemplo, en la tabla de partida.
  const esperados: Record<string, [number, number]> = { G1: [3, 6], G2: [3, 5], GA: [3, 6], GB: [3, 5], GC: [3, 4], GEA16: [3, 6], GEB16: [3, 6], GEC16: [3, 4], GHE16: [5, 8] };

  it('P es el más alto de los de mayor b y PT el más exterior de los de mayor h, en los nueve gálibos', () => {
    for (const g of coleccion().galibos) expect([posicionP(g.puntos), posicionPT(g.puntos)], g.nombre).toEqual(esperados[g.nombre]);
  });

  it('cada punto guardado lleva su nombre: casi todos ninguno, y el del eje tampoco', () => {
    const nombres = nombresDePuntos(coleccion().galibos[0]!.puntos, 'partes_altas');
    expect(nombres.map((n) => n.join('/'))).toEqual(['', '', '', 'P', '', '', 'PT']);
  });

  it('el punto del eje sigue al PT cuando este cambia, y no existe sin puntos válidos', () => {
    const c = escribirCoordenada(coleccion(), 0, 6, 'h', 4.5);
    expect(puntoDelEje(c.galibos[0]!.puntos, 'partes_altas')).toEqual({ b: 0, h: 4.5 });
    expect(puntoDelEje([], 'partes_altas')).toBeNull();
    expect(puntosCompletos([], 'partes_altas')).toEqual([]);
    expect(puntoDelEje([{ b: Number.NaN, h: 1 }], 'partes_altas')).toBeNull();
  });

  it('se recalculan al cambiar el gálibo: P y PT siguen a los puntos, no a su posición', () => {
    const c = escribirCoordenada(coleccion(), 0, 4, 'b', 1.7); // el punto 5 pasa a ser el más ancho
    expect(posicionP(c.galibos[0]!.puntos)).toBe(4);
    const subido = escribirCoordenada(c, 0, 6, 'h', 4.5); // y el 7 el más alto
    expect(posicionPT(subido.galibos[0]!.puntos)).toBe(6);
  });

  it('un mismo punto puede ser P y PT, y los empates los gana el primero', () => {
    const rectangulo = [{ b: 1, h: 0 }, { b: 1, h: 2 }, { b: 0, h: 2 }];
    expect(nombresDePuntos(rectangulo, 'partes_altas').map((n) => n.join('/'))).toEqual(['', 'P/PT', '']);
    expect(posicionP([{ b: 1, h: 2 }, { b: 1, h: 2 }])).toBe(0);
  });

  it('sin puntos válidos no hay P ni PT, y los puntos con un valor que no es número se ignoran', () => {
    expect([posicionP([]), posicionPT([])]).toEqual([null, null]);
    expect(posicionP([{ b: Number.NaN, h: 1 }, { b: 1, h: 1 }])).toBe(1);
    expect(nombresDePuntos([{ b: Number.NaN, h: Number.NaN }], 'partes_altas')).toEqual([[]]);
  });
});

describe('fichero de gálibos', () => {
  const cambiado = (cambio: (j: any) => void) => {
    const j = JSON.parse(TEXTO);
    cambio(j);
    return JSON.stringify(j);
  };

  it('serializar y volver a leer da la misma colección', () => {
    const c = coleccion();
    expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
  });

  it('rechaza un JSON mal escrito y una versión de esquema desconocida', () => {
    expect(leerColeccionGalibos('{')).toEqual({ ok: false, errores: [{ codigo: 'json_no_valido' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.version_esquema = 2)))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: '2' }] });
  });

  it('el tipo de cada gálibo es uno de los tres fijos', () => {
    expect(coleccion().galibos.every((g) => g.tipo === 'partes_altas')).toBe(true);
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].tipo = 'pantografo')))).toMatchObject({ ok: true });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].tipo = 'otro')))).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].tipo', esperado: '"partes_altas", "partes_bajas", "pantografo"' }],
    });
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[0].tipo))).toMatchObject({ ok: false });
  });

  it('rechaza claves desconocidas, como el nombre de un punto (que no se guarda) o un resultado, y tipos equivocados', () => {
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].resultado = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].resultado' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].puntos[3].nombre_punto = 'P')))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].puntos[3].nombre_punto' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].descripcion = '')))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].descripcion' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].puntos[0].b = '1,62')))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].puntos[0].b', esperado: 'número' }] });
  });

  it('la doble extensión se añade al guardar, y un .json suelto pasa a .gauge.json', () => {
    expect(conExtensionGalibos('C:\\obras\\galibos')).toBe('C:\\obras\\galibos.gauge.json');
    expect(conExtensionGalibos('C:\\obras\\galibos.json')).toBe('C:\\obras\\galibos.gauge.json');
    expect(conExtensionGalibos('C:\\obras\\galibos.GAUGE.json')).toBe('C:\\obras\\galibos.GAUGE.json');
  });
});

describe('ediciones de los puntos', () => {
  it('escribirCoordenada cambia solo esa coordenada, sin tocar la colección de partida', () => {
    const c = coleccion();
    const nueva = escribirCoordenada(c, 0, 1, 'b', 1.7);
    expect(nueva.galibos[0]!.puntos[1]).toEqual({ b: 1.7, h: 1.17 });
    expect(nueva.galibos[1]).toBe(c.galibos[1]);
    expect(c.galibos[0]!.puntos[1]!.b).toBe(1.62);
  });

  it('acepta el cero (el eje de vía) y rechaza números que no lo son y puntos que no existen', () => {
    const c = coleccion();
    expect(escribirCoordenada(c, 0, 0, 'b', 0).galibos[0]!.puntos[0]!.b).toBe(0);
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirCoordenada(c, 0, 99, 'h', 1))).toBe('punto_inexistente');
    expect(codigoDe(() => escribirCoordenada(c, 99, 0, 'h', 1))).toBe('galibo_inexistente');
  });

  it('añadir pone al final un punto con las coordenadas del último, que se señala como repetido hasta cambiarlo', () => {
    const c = anadirPunto(coleccion(), 0);
    const p = c.galibos[0]!.puntos;
    expect(p).toHaveLength(8);
    expect(p[7]).toEqual({ b: 0.525, h: 4.31 });
    expect(problemas(c).map((x) => x.codigo)).toEqual(['punto_repetido']);
    expect(coleccion().galibos[0]!.puntos).toHaveLength(7);
  });

  it('quitar borra el último punto y un gálibo conserva al menos dos', () => {
    const c = quitarUltimoPunto(coleccion(), 0);
    expect(c.galibos[0]!.puntos).toHaveLength(6);
    expect(c.galibos[0]!.puntos.at(-1)).toEqual({ b: 1.12, h: 4.01 });
    const minimo = { ...c, galibos: [{ ...c.galibos[0]!, puntos: c.galibos[0]!.puntos.slice(0, 2) }] };
    expect(codigoDe(() => quitarUltimoPunto(minimo, 0))).toBe('puntos_minimos');
    expect(codigoDe(() => anadirPunto(coleccion(), 99))).toBe('galibo_inexistente');
  });

});

describe('rangos de las coordenadas según el tipo', () => {
  it('las anchuras van de 0 a 2 m en todos los tipos y las alturas dependen del tipo', () => {
    expect(RANGO_B).toEqual({ min: 0, max: 2, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.partes_altas).toEqual({ min: 0.1, max: 5, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.partes_bajas).toEqual({ min: 0, max: 0.4, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.pantografo).toEqual({ min: 4, max: 6.5, minIncluido: false, maxIncluido: false });
    for (const tipo of ['partes_altas', 'partes_bajas', 'pantografo'] as const) expect(rangoDe(tipo, 'b')).toBe(RANGO_B);
    expect(rangoDe('pantografo', 'h')).toBe(RANGOS_H.pantografo);
  });

  it('en partes altas la h va de 0,1 a 5, extremos incluidos', () => {
    const r = rangoDe('partes_altas', 'h');
    expect([0.1, 0.4, 0.4001, 3, 4.999, 5].every((v) => enRango(v, r))).toBe(true);
    expect([0.0999, 0, 5.0001, -1].some((v) => enRango(v, r))).toBe(false);
  });

  it('en partes bajas la h va de 0 a 0,4, extremos incluidos', () => {
    const r = rangoDe('partes_bajas', 'h');
    expect([0, 0.2, 0.4].every((v) => enRango(v, r))).toBe(true);
    expect([-0.0001, 0.4001, 1].some((v) => enRango(v, r))).toBe(false);
  });

  it('en el pantógrafo la h es mayor que 4 y menor que 6,5, sin los extremos', () => {
    const r = rangoDe('pantografo', 'h');
    expect([4.0001, 5, 6.4999].every((v) => enRango(v, r))).toBe(true);
    expect([4, 6.5, 3.9, 7].some((v) => enRango(v, r))).toBe(false);
  });

  it('la b va de 0 a 2, extremos incluidos, y un valor que no es un número no está en ningún rango', () => {
    expect([0, 1.72, 2].every((v) => enRango(v, RANGO_B))).toBe(true);
    expect([-0.001, 2.001].some((v) => enRango(v, RANGO_B))).toBe(false);
    expect([Number.NaN, Number.POSITIVE_INFINITY].some((v) => enRango(v, RANGO_B))).toBe(false);
  });

  it('los nueve gálibos de ejemplo, de partes altas, cumplen los rangos, y sus extremos valen', () => {
    for (const g of coleccion().galibos) {
      expect(g.puntos.every((p) => enRango(p.b, rangoDe(g.tipo, 'b')) && enRango(p.h, rangoDe(g.tipo, 'h'))), g.nombre).toBe(true);
    }
    expect(coleccion().galibos[0]!.puntos[0]!.h).toBe(0.4); // el primer punto de G1 está justo en el límite inferior
  });

  it('escribir una coordenada fuera del rango de su tipo se rechaza, y dentro se acepta', () => {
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

  it('un gálibo nuevo de cada tipo empieza con dos puntos a 0, que se señalan si no caben en su tipo', () => {
    const vacia = { ...coleccion(), galibos: [] };
    expect(problemas(anadirGalibo(vacia, 'X', 'partes_bajas')).map((p) => p.codigo)).toEqual(['punto_repetido']); // 0 está en el rango de las partes bajas
    expect(problemas(anadirGalibo(vacia, 'X', 'partes_altas')).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']); // h = 0 < 0,4
    expect(problemas(anadirGalibo(vacia, 'X', 'pantografo')).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']);
  });

});

describe('P y PT solo existen en las partes altas', () => {
  const puntos = coleccion().galibos[0]!.puntos;

  it('solo las partes altas tienen puntos P y PT', () => {
    expect(tienePuntosPPT('partes_altas')).toBe(true);
    expect(tienePuntosPPT('partes_bajas')).toBe(false);
    expect(tienePuntosPPT('pantografo')).toBe(false);
  });

  it('en las partes bajas y el pantógrafo ningún punto lleva nombre', () => {
    for (const tipo of ['partes_bajas', 'pantografo'] as const) {
      expect(nombresDePuntos(puntos, tipo).every((n) => n.length === 0), tipo).toBe(true);
    }
    expect(nombresDePuntos(puntos, 'partes_altas').some((n) => n.length > 0)).toBe(true);
  });

  it('sin PT no hay punto del eje: en las partes bajas y el pantógrafo el último punto se une con su simétrico', () => {
    for (const tipo of ['partes_bajas', 'pantografo'] as const) {
      expect(puntoDelEje(puntos, tipo), tipo).toBeNull();
      expect(puntosCompletos(puntos, tipo), tipo).toHaveLength(puntos.length);
    }
    const c = contornoCompleto([{ b: 1, h: 1 }, { b: 0.5, h: 2 }], 'partes_bajas');
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0.5, 2], [1, 1]]);
  });
});

describe('condiciones de orden de los puntos según el tipo', () => {
  it('partes altas: la h no baja; partes bajas: la b no crece; pantógrafo: sin condiciones', () => {
    expect(CONDICIONES_ORDEN.partes_altas).toEqual({ hNoDecrece: true, bNoCrece: false });
    expect(CONDICIONES_ORDEN.partes_bajas).toEqual({ hNoDecrece: false, bNoCrece: true });
    expect(CONDICIONES_ORDEN.pantografo).toEqual({ hNoDecrece: false, bNoCrece: false });
  });

  it('rompeOrden compara un punto con el anterior en la coordenada que le toca al tipo', () => {
    expect(rompeOrden('partes_altas', 'h', 2, 1.9)).toBe(true);
    expect(rompeOrden('partes_altas', 'h', 2, 2)).toBe(false);
    expect(rompeOrden('partes_altas', 'h', 2, 3)).toBe(false);
    expect(rompeOrden('partes_altas', 'b', 1, 2)).toBe(false); // la b de las partes altas sube (1,62 → 1,645 en G1)
    expect(rompeOrden('partes_bajas', 'b', 1, 1.1)).toBe(true);
    expect(rompeOrden('partes_bajas', 'b', 1, 1)).toBe(false);
    expect(rompeOrden('partes_bajas', 'h', 0.3, 0.1)).toBe(false);
    expect(rompeOrden('pantografo', 'h', 6, 4)).toBe(false);
    expect(rompeOrden('pantografo', 'b', 0, 2)).toBe(false);
  });

  it('un valor respeta el orden si lo cumple con el punto anterior y con el siguiente', () => {
    const p = coleccion().galibos[0]!.puntos; // h: 0,4 · 1,17 · 1,17 · 3,25 · 3,7 · 4,01 · 4,31
    expect(respetaOrden('partes_altas', p, 3, 'h', 3.25)).toBe(true);
    expect(respetaOrden('partes_altas', p, 3, 'h', 3.7)).toBe(true); // igual al siguiente
    expect(respetaOrden('partes_altas', p, 3, 'h', 3.71)).toBe(false); // mayor que el siguiente
    expect(respetaOrden('partes_altas', p, 3, 'h', 1.16)).toBe(false); // menor que el anterior
    expect(respetaOrden('partes_altas', p, 0, 'h', 0.4)).toBe(true); // el primero solo tiene siguiente
    expect(respetaOrden('partes_altas', p, 6, 'h', 5)).toBe(true); // el último solo tiene anterior
  });

  it('en partes altas, escribir una h que baja del punto anterior o sube del siguiente se rechaza', () => {
    const c = coleccion();
    expect(codigoDe(() => escribirCoordenada(c, 0, 3, 'h', 1.0))).toBe('orden_h');
    expect(codigoDe(() => escribirCoordenada(c, 0, 3, 'h', 3.8))).toBe('orden_h');
    expect(escribirCoordenada(c, 0, 3, 'h', 3.7).galibos[0]!.puntos[3]!.h).toBe(3.7);
    // La b de las partes altas no tiene condiciones: puede subir.
    expect(escribirCoordenada(c, 0, 1, 'b', 1.9).galibos[0]!.puntos[1]!.b).toBe(1.9);
  });

  it('en partes bajas, una b que crece respecto al anterior o decrece respecto al siguiente se rechaza', () => {
    const bajas = { ...coleccion(), galibos: [{ nombre: 'GI', tipo: 'partes_bajas' as const, puntos: [{ b: 1.5, h: 0.1 }, { b: 1.2, h: 0.2 }, { b: 0.5, h: 0.3 }], reglas: galiboNuevo('GI', 'partes_bajas').reglas }] };
    expect(problemas(bajas)).toEqual([]);
    expect(codigoDe(() => escribirCoordenada(bajas, 0, 1, 'b', 1.6))).toBe('orden_b');
    expect(codigoDe(() => escribirCoordenada(bajas, 0, 1, 'b', 0.4))).toBe('orden_b');
    expect(escribirCoordenada(bajas, 0, 1, 'b', 1.5).galibos[0]!.puntos[1]!.b).toBe(1.5);
    expect(escribirCoordenada(bajas, 0, 1, 'h', 0.05).galibos[0]!.puntos[1]!.h).toBe(0.05); // la h de las partes bajas no tiene condiciones
  });

  it('en el pantógrafo no hay condiciones de orden', () => {
    const p = { ...coleccion(), galibos: [{ nombre: 'P', tipo: 'pantografo' as const, puntos: [{ b: 0.5, h: 6 }, { b: 1.5, h: 4.5 }, { b: 0.2, h: 5 }], reglas: coleccion().galibos[0]!.reglas }] };
    expect(problemas(p)).toEqual([]);
    expect(escribirCoordenada(p, 0, 1, 'h', 6.4).galibos[0]!.puntos[1]!.h).toBe(6.4);
    expect(escribirCoordenada(p, 0, 2, 'b', 2).galibos[0]!.puntos[2]!.b).toBe(2);
  });

  it('la validación señala el punto que rompe el orden respecto al anterior, y los de ejemplo lo cumplen', () => {
    const c = coleccion();
    expect(problemas(c)).toEqual([]);
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [{ ...g, puntos: g.puntos.map((p, k) => (k === 4 ? { ...p, h: 1 } : p)) }, ...c.galibos.slice(1)] };
    expect(problemas(mal)).toEqual([
      { codigo: 'orden_h', donde: { galibo: 0, punto: 4, coordenada: 'h' } },
    ]);
  });
});

describe('tipo de gálibo', () => {
  it('el tipo se fija al crear el gálibo: cada gálibo nuevo es del tipo que se le da, y los de ejemplo, de partes altas', () => {
    const vacia = { ...coleccion(), galibos: [] };
    for (const tipo of ['partes_altas', 'partes_bajas', 'pantografo'] as const) {
      expect(anadirGalibo(vacia, 'X', tipo).galibos[0]).toEqual({ nombre: 'X', tipo, puntos: [{ b: 0, h: 0 }, { b: 0, h: 0 }], reglas: { datos: datosNulos(tipo), salientes: salientesIniciales(), ...verticalesIniciales(tipo) } });
      expect(galiboNuevo('X', tipo).tipo).toBe(tipo);
    }
    expect(coleccion().galibos.every((g) => g.tipo === 'partes_altas')).toBe(true);
  });

  it('no hay forma de cambiar el tipo de un gálibo: el módulo de ediciones no tiene esa función', async () => {
    const ediciones = await import('../src/core/galibos/edicion');
    expect('cambiarTipo' in ediciones).toBe(false);
  });

  it('un duplicado conserva el tipo, y se pueden tener gálibos de varios tipos en la misma colección', () => {
    const c = anadirGalibo(coleccion(), 'bajo', 'partes_bajas');
    const d = duplicarGalibo(c, c.galibos.length - 1);
    expect(d.galibos.slice(-2).map((g) => [g.nombre, g.tipo])).toEqual([['bajo', 'partes_bajas'], ['bajo 2', 'partes_bajas']]);
    expect(d.galibos.filter((g) => g.tipo === 'partes_altas')).toHaveLength(9);
  });

  it('el nombre de un gálibo es único dentro de su tipo: puede haber uno de partes altas y otro de partes bajas con el mismo nombre', () => {
    const c = anadirGalibo(coleccion(), 'bajo', 'partes_bajas');
    expect(anadirGalibo(c, 'G1', 'partes_bajas').galibos.at(-1)!.nombre).toBe('G1'); // en las partes bajas no hay otro G1
    expect(anadirGalibo(c, 'G1', 'partes_altas').galibos.at(-1)!.nombre).toBe('G1 2');
    expect(codigoDe(() => renombrarGalibo(c, c.galibos.length - 1, 'G1'))).toBe('sin_error');
    expect(codigoDe(() => renombrarGalibo(c, 0, 'GA'))).toBe('galibo_repetido');
    const dos = anadirGalibo(c, 'G1', 'partes_bajas');
    expect(problemas(dos).filter((p) => p.codigo === 'galibo_repetido')).toEqual([]); // el G1 bajo y el G1 alto no se repiten
    expect(problemas({ ...dos, galibos: [...dos.galibos, { ...dos.galibos.at(-1)! }] }).filter((p) => p.codigo === 'galibo_repetido')).toEqual([{ codigo: 'galibo_repetido', donde: {}, detalle: 'G1' }]);
  });
});

describe('ediciones de los gálibos', () => {
  it('renombrar quita los espacios y no admite un nombre vacío ni repetido', () => {
    const c = coleccion();
    expect(renombrarGalibo(c, 0, ' G1b ').galibos[0]!.nombre).toBe('G1b');
    expect(codigoDe(() => renombrarGalibo(c, 0, '  '))).toBe('galibo_sin_nombre');
    expect(codigoDe(() => renombrarGalibo(c, 0, 'GA'))).toBe('galibo_repetido');
    expect(renombrarGalibo(c, 0, 'G1').galibos[0]!.nombre).toBe('G1');
  });

  it('duplicar añade una copia independiente justo después, con un nombre libre', () => {
    const c = duplicarGalibo(duplicarGalibo(coleccion(), 0), 0);
    expect(c.galibos.slice(0, 3).map((g) => g.nombre)).toEqual(['G1', 'G1 3', 'G1 2']);
    const editada = escribirCoordenada(c, 1, 0, 'b', 2);
    expect(editada.galibos[0]!.puntos[0]!.b).toBe(1.62);
  });

  it('quitar deja siempre al menos un gálibo', () => {
    const c = quitarGalibo(coleccion(), 0);
    expect(c.galibos).toHaveLength(8);
    expect(codigoDe(() => quitarGalibo({ ...c, galibos: [c.galibos[0]!] }, 0))).toBe('ultimo_galibo');
  });

  it('un gálibo nuevo tiene dos puntos a 0 y se señala hasta escribirlos', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'Gálibo 1', 'partes_altas');
    expect(c.galibos[0]).toEqual(galiboNuevo('Gálibo 1', 'partes_altas'));
    expect(problemas(c).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']);
    expect(nombreLibre(c, 'Gálibo 1', 'partes_altas')).toBe('Gálibo 1 2');
    expect(nombreLibre(c, 'Gálibo 1', 'partes_bajas')).toBe('Gálibo 1');
  });
});

describe('problemas de los gálibos', () => {
  it('señala valores fuera de rango o no numéricos, y puntos repetidos, en el punto que corresponda', () => {
    const c = coleccion();
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [{ ...g, puntos: g.puntos.map((p, k) => (k === 1 ? { ...p, b: -1, h: Number.NaN } : p)) }, ...c.galibos.slice(1)] };
    expect(problemas(mal)).toEqual([
      { codigo: 'fuera_de_rango', donde: { galibo: 0, punto: 1, coordenada: 'b' } },
      { codigo: 'valor_no_valido', donde: { galibo: 0, punto: 1, coordenada: 'h' } },
    ]);
  });

  it('la colección necesita gálibos con nombre, distinto en cada uno, y con al menos dos puntos', () => {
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

  it('los problemas de un punto se señalan en su celda y los demás van en la lista', () => {
    expect(PROBLEMAS_EN_PUNTO.has('punto_repetido')).toBe(true);
    expect(PROBLEMAS_EN_PUNTO.has('fuera_de_rango')).toBe(true);
    expect(PROBLEMAS_EN_PUNTO.has('pocos_puntos')).toBe(false);
  });
});

describe('geometría del dibujo', () => {
  it('el rango del dibujo es de 2 m a cada lado y de 0 a 5 m, salvo el pantógrafo, que llega a 6,5 m, y cubre los gálibos', () => {
    expect(rangoDeDibujo('partes_altas')).toEqual({ semiancho: 2, alto: 5 });
    expect(rangoDeDibujo('partes_bajas')).toEqual({ semiancho: 2, alto: 5 });
    expect(rangoDeDibujo('pantografo')).toEqual({ semiancho: 2, alto: 6.5 });
    for (const g of coleccion().galibos) {
      const r = rangoDeDibujo(g.tipo);
      expect(Math.max(...g.puntos.map((p) => p.b))).toBeLessThanOrEqual(r.semiancho);
      expect(Math.max(...g.puntos.map((p) => p.h))).toBeLessThanOrEqual(r.alto);
    }
  });

  it('el contorno completo sube por la izquierda y baja por la derecha, pasando por el punto del eje, que no se repite', () => {
    const puntos = coleccion().galibos[4]!.puntos; // GC
    const c = contornoCompleto(puntos, 'partes_altas');
    expect(puntos).toHaveLength(5);
    expect(c).toHaveLength(2 * puntos.length + 1);
    expect(c[0]).toEqual({ x: -1.62, h: 0.4 });
    expect(c.at(-1)).toEqual({ x: 1.62, h: 0.4 });
    expect(c[puntos.length]).toEqual({ x: 0, h: 4.7 });
  });

  it('sigue los puntos en el orden de la lista y se cierra en el eje, a la altura del PT', () => {
    const c = contornoCompleto([{ b: 1, h: 1 }, { b: 0.5, h: 2 }], 'partes_altas');
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0, 2], [0.5, 2], [1, 1]]);
    const cambiado = contornoCompleto([{ b: 0.5, h: 2 }, { b: 1, h: 1 }], 'partes_altas');
    expect(cambiado.map((p) => [p.x, p.h])).toEqual([[-0.5, 2], [-1, 1], [0, 2], [1, 1], [0.5, 2]]);
  });

  it('la altura marcada es la que separa las partes bajas de las altas, h = 0,4, y el pantógrafo no la tiene', () => {
    expect(ALTURA_DE_SEPARACION).toBe(0.4);
    expect(RANGOS_H.partes_bajas.max).toBe(ALTURA_DE_SEPARACION);
    expect(RANGOS_H.partes_bajas.max).toBe(ALTURA_DE_SEPARACION);
    expect(alturaMarcada('partes_altas')).toBe(0.4);
    expect(alturaMarcada('partes_bajas')).toBe(0.4);
    expect(alturaMarcada('pantografo')).toBeNull();
  });

  it('las marcas de la cuadrícula van de 0 a donde llega, cada paso', () => {
    expect(marcas(2, 0.5)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(marcas(1.9, 0.5)).toEqual([0, 0.5, 1, 1.5]);
  });
});

describe('zoom del dibujo', () => {
  const rango = rangoDeDibujo('partes_altas');
  const entero = vistaCompleta(rango);

  it('la vista completa cubre el rango con un margen y su ampliación es 1', () => {
    expect(entero).toEqual({ x: -2.4, y: -5.25, ancho: 4.8, alto: 5.65 });
    expect(ampliacionDe(entero, entero)).toBe(1);
    expect(viewBoxDe(entero)).toBe('-2.4 -5.25 4.8 5.65');
  });

  it('la vista completa del pantógrafo es más alta, porque su rango llega a 6,5 m', () => {
    expect(vistaCompleta(rangoDeDibujo('pantografo'))).toEqual({ x: -2.4, y: -6.75, ancho: 4.8, alto: 7.15 });
  });

  it('ampliar deja fijo el punto del dibujo que está bajo el ratón y conserva la proporción', () => {
    const v = ampliar(entero, 2, 1, -3, entero);
    expect(ampliacionDe(v, entero)).toBeCloseTo(2);
    expect(v.alto / v.ancho).toBeCloseTo(entero.alto / entero.ancho);
    // El punto (1, -3) ocupa la misma fracción de la vista antes y después.
    expect((1 - v.x) / v.ancho).toBeCloseTo((1 - entero.x) / entero.ancho);
    expect((-3 - v.y) / v.alto).toBeCloseTo((-3 - entero.y) / entero.alto);
  });

  it('no se reduce más que la vista completa ni se amplía más que la ampliación máxima', () => {
    expect(ampliar(entero, 0.5, 0, 0, entero)).toEqual(entero);
    const mucho = ampliar(entero, 1000, 0, -2, entero);
    expect(ampliacionDe(mucho, entero)).toBeCloseTo(AMPLIACION_MAXIMA);
    expect(ampliar(mucho, 2, 0, -2, entero)).toEqual(mucho);
  });

  it('con el zoom la vista no se sale del dibujo, ni al ampliar cerca del borde ni al desplazar', () => {
    const borde = ampliar(entero, 4, 2.4, -5.25, entero);
    expect(borde.x + borde.ancho).toBeLessThanOrEqual(entero.x + entero.ancho + 1e-9);
    expect(borde.y).toBeGreaterThanOrEqual(entero.y - 1e-9);
    const lejos = desplazar(borde, 100, 100, entero);
    expect(lejos.x + lejos.ancho).toBeCloseTo(entero.x + entero.ancho);
    expect(lejos.y + lejos.alto).toBeCloseTo(entero.y + entero.alto);
    expect(desplazar(borde, -100, -100, entero)).toMatchObject({ x: entero.x, y: entero.y });
  });

  it('sin zoom no hay a dónde desplazar; con zoom se desplaza tanto como se pide', () => {
    expect(desplazar(entero, 1, 1, entero)).toEqual(entero);
    const v = ampliar(entero, 2, 0, -2.5, entero);
    const movida = desplazar(v, 0.1, 0, entero);
    expect(movida.x).toBeCloseTo(v.x + 0.1);
    expect(movida.ancho).toBe(v.ancho);
  });

  it('los botones amplían alrededor del centro: ampliar y reducir devuelven la vista de partida', () => {
    const c = centroDe(entero);
    const dentro = ampliar(entero, PASO_ZOOM, c.x, c.y, entero);
    expect(centroDe(dentro).x).toBeCloseTo(c.x);
    expect(centroDe(dentro).y).toBeCloseTo(c.y);
    const vuelta = ampliar(dentro, 1 / PASO_ZOOM, centroDe(dentro).x, centroDe(dentro).y, entero);
    expect(vuelta.ancho).toBeCloseTo(entero.ancho);
    expect(vuelta.x).toBeCloseTo(entero.x);
  });

  it('los metros por píxel bajan al ampliar, para que un tamaño en píxeles no crezca con el zoom', () => {
    const enPantalla = 520;
    const completo = metrosPorPixel(entero, enPantalla);
    expect(completo).toBeCloseTo(4.8 / 520);
    const ampliado = metrosPorPixel(ampliar(entero, 4, 0, -2.5, entero), enPantalla);
    expect(ampliado).toBeCloseTo(completo / 4);
    // Un punto de 3 px mide lo mismo en pantalla: metros = píxeles × metros por píxel, y píxeles = metros / metros por píxel.
    expect((3 * ampliado) / ampliado).toBeCloseTo(3);
    expect(metrosPorPixel(entero, 0)).toBe(0);
  });
});
