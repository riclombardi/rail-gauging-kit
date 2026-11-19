import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  anadirGalibo,
  cambiarTipo,
  duplicarGalibo,
  ErrorEdicionGalibos,
  escribirCoordenada,
  galiboNuevo,
  insertarPuntoDespues,
  moverPunto,
  nombreLibre,
  quitarGalibo,
  quitarPunto,
  renombrarGalibo,
} from '../src/core/galibos/edicion';
import { conExtensionGalibos, leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { contornoCompleto, marcas, rangoDeDibujo } from '../src/core/galibos/geometria';
import type { ColeccionGalibos } from '../src/core/galibos/modelo';
import { nombresDePuntos, posicionP, posicionPT } from '../src/core/galibos/reglas';
import { enRango, rangoDe, RANGO_B, RANGOS_H } from '../src/core/galibos/rangos';
import { ampliacionDe, AMPLIACION_MAXIMA, ampliar, centroDe, desplazar, metrosPorPixel, PASO_ZOOM, viewBoxDe, vistaCompleta } from '../src/core/galibos/vista';
import { PROBLEMAS_EN_PUNTO, problemasColeccion } from '../src/core/galibos/validacion';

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

  it('G1 es la tabla de partida: puntos de abajo arriba, sin el nombre de los puntos, que se deduce', () => {
    const g1 = coleccion().galibos[0]!;
    expect(g1.puntos.map((p) => [p.b, p.h])).toEqual([[1.62, 0.4], [1.62, 1.17], [1.645, 1.17], [1.645, 3.25], [1.425, 3.7], [1.12, 4.01], [0.525, 4.31], [0, 4.31]]);
    expect(g1).not.toHaveProperty('descripcion');
  });

  it('todos acaban en el eje de vía', () => {
    for (const g of coleccion().galibos) expect(g.puntos.at(-1)!.b).toBe(0);
  });
});

describe('reglas que dan nombre a los puntos', () => {
  // La posición de P y de PT de cada gálibo de ejemplo, en la tabla de partida.
  const esperados: Record<string, [number, number]> = { G1: [3, 6], G2: [3, 5], GA: [3, 6], GB: [3, 5], GC: [3, 4], GEA16: [3, 6], GEB16: [3, 6], GEC16: [3, 4], GHE16: [5, 8] };

  it('P es el más alto de los de mayor b y PT el más exterior de los de mayor h, en los nueve gálibos', () => {
    for (const g of coleccion().galibos) expect([posicionP(g.puntos), posicionPT(g.puntos)], g.nombre).toEqual(esperados[g.nombre]);
  });

  it('cada punto lleva su nombre: casi todos ninguno', () => {
    const nombres = nombresDePuntos(coleccion().galibos[0]!.puntos);
    expect(nombres.map((n) => n.join('/'))).toEqual(['', '', '', 'P', '', '', 'PT', '']);
  });

  it('se recalculan al cambiar el gálibo: P y PT siguen a los puntos, no a su posición', () => {
    const c = escribirCoordenada(coleccion(), 0, 4, 'b', 1.7); // el punto 5 pasa a ser el más ancho
    expect(posicionP(c.galibos[0]!.puntos)).toBe(4);
    const subido = escribirCoordenada(c, 0, 6, 'h', 4.5); // y el 7 el más alto
    expect(posicionPT(subido.galibos[0]!.puntos)).toBe(6);
  });

  it('un mismo punto puede ser P y PT, y los empates los gana el primero', () => {
    const rectangulo = [{ b: 1, h: 0 }, { b: 1, h: 2 }, { b: 0, h: 2 }];
    expect(nombresDePuntos(rectangulo).map((n) => n.join('/'))).toEqual(['', 'P/PT', '']);
    expect(posicionP([{ b: 1, h: 2 }, { b: 1, h: 2 }])).toBe(0);
  });

  it('sin puntos válidos no hay P ni PT, y los puntos con un valor que no es número se ignoran', () => {
    expect([posicionP([]), posicionPT([])]).toEqual([null, null]);
    expect(posicionP([{ b: Number.NaN, h: 1 }, { b: 1, h: 1 }])).toBe(1);
    expect(nombresDePuntos([{ b: Number.NaN, h: Number.NaN }])).toEqual([[]]);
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

  it('insertar copia las coordenadas del punto justo después', () => {
    const c = insertarPuntoDespues(coleccion(), 0, 3);
    const p = c.galibos[0]!.puntos;
    expect(p).toHaveLength(9);
    expect(p[4]).toEqual({ b: 1.645, h: 3.25 });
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

describe('rangos de las coordenadas según el tipo', () => {
  it('las anchuras van de 0 a 2 m en todos los tipos y las alturas dependen del tipo', () => {
    expect(RANGO_B).toEqual({ min: 0, max: 2, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.partes_altas).toEqual({ min: 0.4, max: 5, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.partes_bajas).toEqual({ min: 0, max: 0.4, minIncluido: true, maxIncluido: true });
    expect(RANGOS_H.pantografo).toEqual({ min: 4, max: 6.5, minIncluido: false, maxIncluido: false });
    for (const tipo of ['partes_altas', 'partes_bajas', 'pantografo'] as const) expect(rangoDe(tipo, 'b')).toBe(RANGO_B);
    expect(rangoDe('pantografo', 'h')).toBe(RANGOS_H.pantografo);
  });

  it('en partes altas la h va de 0,4 a 5, extremos incluidos', () => {
    const r = rangoDe('partes_altas', 'h');
    expect([0.4, 0.4001, 3, 4.999, 5].every((v) => enRango(v, r))).toBe(true);
    expect([0.3999, 0, 5.0001, -1].some((v) => enRango(v, r))).toBe(false);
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
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', 0.3))).toBe('fuera_de_rango');
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'h', 5.01))).toBe('fuera_de_rango');
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'b', 2.01))).toBe('fuera_de_rango');
    expect(codigoDe(() => escribirCoordenada(c, 0, 0, 'b', -0.1))).toBe('fuera_de_rango');
    expect(escribirCoordenada(c, 0, 0, 'h', 5).galibos[0]!.puntos[0]!.h).toBe(5);
    expect(escribirCoordenada(c, 0, 0, 'b', 2).galibos[0]!.puntos[0]!.b).toBe(2);
    const bajas = cambiarTipo(c, 0, 'partes_bajas');
    expect(codigoDe(() => escribirCoordenada(bajas, 0, 0, 'h', 0.5))).toBe('fuera_de_rango');
    expect(escribirCoordenada(bajas, 0, 0, 'h', 0.1).galibos[0]!.puntos[0]!.h).toBe(0.1);
    const pantografo = cambiarTipo(c, 0, 'pantografo');
    expect(codigoDe(() => escribirCoordenada(pantografo, 0, 0, 'h', 4))).toBe('fuera_de_rango');
    expect(escribirCoordenada(pantografo, 0, 0, 'h', 6.4).galibos[0]!.puntos[0]!.h).toBe(6.4);
  });

  it('cambiar el tipo se permite aunque los puntos no encajen, y la validación los señala', () => {
    const c = cambiarTipo(coleccion(), 0, 'partes_bajas');
    const problemas = problemasColeccion(c);
    expect(problemas.every((p) => p.codigo === 'fuera_de_rango' && p.donde.galibo === 0 && p.donde.coordenada === 'h')).toBe(true);
    expect(problemas.map((p) => p.donde.punto)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('tipo de gálibo', () => {
  it('se cambia entre los tres tipos, sin tocar el resto, y no admite otro', () => {
    const c = coleccion();
    const bajas = cambiarTipo(c, 1, 'partes_bajas');
    expect(bajas.galibos[1]!.tipo).toBe('partes_bajas');
    expect(bajas.galibos[1]!.puntos).toBe(c.galibos[1]!.puntos);
    expect(bajas.galibos[0]).toBe(c.galibos[0]);
    expect(cambiarTipo(c, 0, 'pantografo').galibos[0]!.tipo).toBe('pantografo');
    expect(codigoDe(() => cambiarTipo(c, 0, 'otro' as never))).toBe('tipo_no_valido');
    expect(codigoDe(() => cambiarTipo(c, 99, 'pantografo'))).toBe('galibo_inexistente');
  });

  it('un gálibo nuevo es de partes altas, y un duplicado conserva el tipo', () => {
    expect(galiboNuevo('X').tipo).toBe('partes_altas');
    const c = duplicarGalibo(cambiarTipo(coleccion(), 0, 'pantografo'), 0);
    expect(c.galibos[1]!.tipo).toBe('pantografo');
  });
});

describe('mover puntos', () => {
  it('sube o baja un punto una posición, intercambiándolo con su vecino', () => {
    const c = coleccion();
    const baja = moverPunto(c, 0, 3, 1).galibos[0]!.puntos;
    expect(baja[3]).toEqual({ b: 1.425, h: 3.7 });
    expect(baja[4]).toEqual({ b: 1.645, h: 3.25 });
    expect(moverPunto(moverPunto(c, 0, 3, 1), 0, 4, -1)).toEqual(c);
    expect(c.galibos[0]!.puntos[3]).toEqual({ b: 1.645, h: 3.25 });
  });

  it('no sube el primero ni baja el último', () => {
    const c = coleccion();
    expect(codigoDe(() => moverPunto(c, 0, 0, -1))).toBe('punto_inexistente');
    expect(codigoDe(() => moverPunto(c, 0, 7, 1))).toBe('punto_inexistente');
    expect(codigoDe(() => moverPunto(c, 0, 99, 1))).toBe('punto_inexistente');
  });

  it('el contorno sigue el orden de los puntos: los nombres P y PT no dependen de él', () => {
    const subido = moverPunto(coleccion(), 0, 3, 1).galibos[0]!.puntos;
    expect(posicionP(subido)).toBe(4);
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
    const c = anadirGalibo({ ...coleccion(), galibos: [] }, 'Gálibo 1');
    expect(c.galibos[0]).toEqual(galiboNuevo('Gálibo 1'));
    expect(problemasColeccion(c).map((p) => p.codigo)).toEqual(['fuera_de_rango', 'fuera_de_rango', 'punto_repetido']);
    expect(nombreLibre(c, 'Gálibo 1')).toBe('Gálibo 1 2');
  });
});

describe('problemas de los gálibos', () => {
  it('señala valores fuera de rango o no numéricos, y puntos repetidos, en el punto que corresponda', () => {
    const c = coleccion();
    const g = c.galibos[0]!;
    const mal = { ...c, galibos: [{ ...g, puntos: g.puntos.map((p, k) => (k === 1 ? { ...p, b: -1, h: Number.NaN } : p)) }, ...c.galibos.slice(1)] };
    expect(problemasColeccion(mal)).toEqual([
      { codigo: 'fuera_de_rango', donde: { galibo: 0, punto: 1, coordenada: 'b' } },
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

  it('el contorno completo sube por la izquierda y baja por la derecha, sin repetir el punto del eje', () => {
    const puntos = coleccion().galibos[4]!.puntos; // GC: acaba en el eje
    const c = contornoCompleto(puntos);
    expect(c).toHaveLength(2 * puntos.length - 1);
    expect(c[0]).toEqual({ x: -1.62, h: 0.4 });
    expect(c.at(-1)).toEqual({ x: 1.62, h: 0.4 });
    expect(c[puntos.length - 1]).toEqual({ x: 0, h: 4.7 });
  });

  it('sigue los puntos en el orden de la lista, y si el último no está en el eje, se une con su simétrico', () => {
    const c = contornoCompleto([{ b: 1, h: 1 }, { b: 0.5, h: 2 }]);
    expect(c.map((p) => [p.x, p.h])).toEqual([[-1, 1], [-0.5, 2], [0.5, 2], [1, 1]]);
    const cambiado = contornoCompleto([{ b: 0.5, h: 2 }, { b: 1, h: 1 }]);
    expect(cambiado.map((p) => [p.x, p.h])).toEqual([[-0.5, 2], [-1, 1], [1, 1], [0.5, 2]]);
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
