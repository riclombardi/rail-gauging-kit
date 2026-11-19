import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  anadirGalibo,
  cambiarDescripcion,
  duplicarGalibo,
  ErrorEdicionGalibos,
  escribirCoordenada,
  galiboNuevo,
  insertarPuntoDespues,
  nombreLibre,
  quitarGalibo,
  quitarPunto,
  renombrarGalibo,
} from '../src/core/galibos/edicion';
import { conExtensionGalibos, leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { contornoCompleto, limitesDeVista, marcas } from '../src/core/galibos/geometria';
import type { ColeccionGalibos } from '../src/core/galibos/modelo';
import { esCoordenadaValida, PROBLEMAS_EN_PUNTO, problemasColeccion } from '../src/core/galibos/validacion';

const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');

function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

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
  it('tiene los nueve gálibos, con sus puntos, y ningún problema', () => {
    const c = coleccion();
    expect(c.galibos.map((g) => [g.nombre, g.puntos.length])).toEqual([
      ['G1', 8], ['G2', 7], ['GA', 8], ['GB', 7], ['GC', 6], ['GEA16', 8], ['GEB16', 8], ['GEC16', 6], ['GHE16', 10],
    ]);
    expect(problemasColeccion(c)).toEqual([]);
  });

  it('G1 es la tabla de partida: puntos de abajo arriba, con P y PT', () => {
    const g1 = coleccion().galibos[0]!;
    expect(g1.puntos.map((p) => [p.b, p.h, p.nombre_punto])).toEqual([
      [1.62, 0.4, null], [1.62, 1.17, null], [1.645, 1.17, null], [1.645, 3.25, 'P'],
      [1.425, 3.7, null], [1.12, 4.01, null], [0.525, 4.31, 'PT'], [0, 4.31, null],
    ]);
  });

  it('todos acaban en el eje de vía y tienen un punto P y otro PT', () => {
    for (const g of coleccion().galibos) {
      expect(g.puntos.at(-1)!.b).toBe(0);
      expect(g.puntos.filter((p) => p.nombre_punto === 'P')).toHaveLength(1);
      expect(g.puntos.filter((p) => p.nombre_punto === 'PT')).toHaveLength(1);
    }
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

  it('rechaza claves desconocidas, tipos equivocados y nombres de punto que no son P, PT o null', () => {
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].resultado = 1)))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.galibos[0].resultado' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].puntos[0].b = '1,62')))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].puntos[0].b', esperado: 'número' }] });
    expect(leerColeccionGalibos(cambiado((j) => (j.galibos[0].puntos[0].nombre_punto = 'Q')))).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.galibos[0].puntos[0].nombre_punto', esperado: '"P", "PT" o null' }],
    });
    expect(leerColeccionGalibos(cambiado((j) => delete j.galibos[0].puntos[0].nombre_punto))).toMatchObject({ ok: false });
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
    expect(nueva.galibos[0]!.puntos[1]).toEqual({ b: 1.7, h: 1.17, nombre_punto: null });
    expect(nueva.galibos[1]).toBe(c.galibos[1]);
    expect(c.galibos[0]!.puntos[1]!.b).toBe(1.62);
  });

  it('acepta el cero (el eje de vía) y rechaza negativos, números que no lo son y puntos que no existen', () => {
    const c = coleccion();
    expect(escribirCoordenada(c, 0, 0, 'b', 0).galibos[0]!.puntos[0]!.b).toBe(0);
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', -0.1))).toBe('valor_negativo');
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirCoordenada(c, 0, 99, 'h', 1))).toBe('punto_inexistente');
    expect(codigoDe(() => escribirCoordenada(c, 99, 0, 'h', 1))).toBe('galibo_inexistente');
  });

  it('insertar copia las coordenadas del punto, sin nombre, justo después', () => {
    const c = insertarPuntoDespues(coleccion(), 0, 3);
    const p = c.galibos[0]!.puntos;
    expect(p).toHaveLength(9);
    expect(p[3]!.nombre_punto).toBe('P');
    expect(p[4]).toEqual({ b: 1.645, h: 3.25, nombre_punto: null });
    expect(problemasColeccion(c).map((x) => x.codigo)).toEqual(['punto_repetido']);
  });

  it('quitar un punto deja el resto, y un gálibo conserva al menos dos', () => {
    const c = quitarPunto(coleccion(), 0, 0);
    expect(c.galibos[0]!.puntos).toHaveLength(7);
    expect(c.galibos[0]!.puntos[0]!.h).toBe(1.17);
    const minimo = { ...c, galibos: [{ ...c.galibos[0]!, puntos: c.galibos[0]!.puntos.slice(0, 2) }] };
    expect(codigoDe(() => quitarPunto(minimo, 0, 0))).toBe('puntos_minimos');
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

  it('un gálibo nuevo tiene dos puntos a 0 y se señala hasta escribirlos; la descripción es texto libre', () => {
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'Gálibo 1');
    expect(c.galibos[0]).toEqual(galiboNuevo('Gálibo 1'));
    expect(problemasColeccion(c).map((p) => p.codigo)).toEqual(['punto_repetido']);
    expect(nombreLibre(c, 'Gálibo 1')).toBe('Gálibo 1 2');
    expect(cambiarDescripcion(coleccion(), 0, 'EN 15273').galibos[0]!.descripcion).toBe('EN 15273');
  });
});

describe('problemas de los gálibos', () => {
  it('señala valores negativos o no numéricos, y puntos repetidos, en el punto que corresponda', () => {
    const c = coleccion();
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [{ ...g, puntos: g.puntos.map((p, k) => (k === 1 ? { ...p, b: -1, h: Number.NaN } : p)) }, ...c.galibos.slice(1)] };
    expect(problemasColeccion(mal)).toEqual([
      { codigo: 'valor_negativo', donde: { galibo: 0, punto: 1, coordenada: 'b' } },
      { codigo: 'valor_no_valido', donde: { galibo: 0, punto: 1, coordenada: 'h' } },
    ]);
  });

  it('la colección necesita gálibos con nombre, distinto en cada uno, y con al menos dos puntos', () => {
    const c = coleccion();
    expect(problemasColeccion({ ...c, galibos: [] }).map((p) => p.codigo)).toEqual(['sin_galibos']);
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [g, { ...g, nombre: ' ' }, { ...g, nombre: 'G1 ' }, { ...g, nombre: 'otro', puntos: g.puntos.slice(0, 1) }] };
    expect(problemasColeccion(mal).map((p) => [p.codigo, p.detalle])).toEqual([
      ['galibo_sin_nombre', '2'],
      ['galibo_repetido', 'G1'],
      ['pocos_puntos', 'otro'],
    ]);
  });

  it('las coordenadas son números finitos y no negativos; los problemas de un punto se señalan en su celda', () => {
    expect([0, 0.001, 4.7].every(esCoordenadaValida)).toBe(true);
    expect([-0.001, Number.NaN, Number.POSITIVE_INFINITY].some(esCoordenadaValida)).toBe(false);
    expect(PROBLEMAS_EN_PUNTO.has('punto_repetido')).toBe(true);
    expect(PROBLEMAS_EN_PUNTO.has('pocos_puntos')).toBe(false);
  });
});

describe('geometría del dibujo', () => {
  it('el contorno completo sube por la izquierda y baja por la derecha, sin repetir el punto del eje', () => {
    const puntos = coleccion().galibos[4]!.puntos; // GC: acaba en el eje
    const c = contornoCompleto(puntos);
    expect(c).toHaveLength(2 * puntos.length - 1);
    expect(c[0]).toEqual({ x: -1.62, h: 0.4 });
    expect(c.at(-1)).toEqual({ x: 1.62, h: 0.4 });
    expect(c[puntos.length - 1]).toEqual({ x: 0, h: 4.7 });
    expect(c.every((p, k) => Object.is(p.x, c[c.length - 1 - k]!.x * -1) || p.x === -c[c.length - 1 - k]!.x)).toBe(true);
  });

  it('si el último punto no está en el eje, no se junta en el centro', () => {
    const c = contornoCompleto([{ b: 1, h: 1, nombre_punto: null }, { b: 0.5, h: 2, nombre_punto: null }]);
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0.5, 2], [1, 1]]);
  });

  it('la vista cubre el contorno con un margen y tiene un tamaño mínimo', () => {
    const g = limitesDeVista(coleccion().galibos[4]!.puntos);
    expect(g.alto).toBeGreaterThan(4.7);
    expect(g.semiancho).toBeGreaterThanOrEqual(1.62);
    expect(limitesDeVista([])).toEqual({ semiancho: 2, alto: 4 });
  });

  it('las marcas de la cuadrícula van de 0 a donde llega, cada paso', () => {
    expect(marcas(2, 0.5)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(marcas(1.9, 0.5)).toEqual([0, 0.5, 1, 1.5]);
  });
});
