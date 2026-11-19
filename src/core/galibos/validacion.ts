// Problemas de una colección de gálibos. Un gálibo sin problemas se puede dibujar y usar en los cálculos. Los
// problemas son códigos con su ubicación, y los traduce la interfaz.
import { PUNTOS_MINIMOS } from './edicion';
import { COORDENADAS, type ColeccionGalibos, type Coordenada, type Galibo } from './modelo';

export type CodigoProblema =
  | 'sin_galibos'
  | 'galibo_sin_nombre'
  | 'galibo_repetido'
  | 'pocos_puntos'
  | 'valor_no_valido'
  | 'valor_negativo'
  | 'punto_repetido';

export interface Ubicacion {
  /** Posición del gálibo en la colección; falta si el problema es de la colección entera. */
  galibo?: number;
  /** Posición del punto en el gálibo. */
  punto?: number;
  coordenada?: Coordenada;
}

export interface Problema {
  codigo: CodigoProblema;
  donde: Ubicacion;
  /** El nombre del gálibo, el valor o el número del que se trata, si lo hay. */
  detalle?: string;
}

/** Problemas que el editor señala en la propia celda o fila de la tabla de puntos, y no repite en la lista. */
export const PROBLEMAS_EN_PUNTO: ReadonlySet<CodigoProblema> = new Set<CodigoProblema>(['valor_no_valido', 'valor_negativo', 'punto_repetido']);

/** Una coordenada es válida si es un número finito y no negativo. */
export const esCoordenadaValida = (valor: number): boolean => Number.isFinite(valor) && valor >= 0;

function problemasPunto(g: Galibo, i: number): Problema[] {
  const problemas: Problema[] = [];
  g.puntos.forEach((p, k) => {
    for (const coordenada of COORDENADAS) {
      const valor = p[coordenada];
      if (!Number.isFinite(valor)) problemas.push({ codigo: 'valor_no_valido', donde: { galibo: i, punto: k, coordenada } });
      else if (valor < 0) problemas.push({ codigo: 'valor_negativo', donde: { galibo: i, punto: k, coordenada } });
    }
    const anterior = g.puntos[k - 1];
    if (anterior && anterior.b === p.b && anterior.h === p.h) problemas.push({ codigo: 'punto_repetido', donde: { galibo: i, punto: k } });
  });
  return problemas;
}

/** Problemas de un gálibo, que está en la posición `i` de su colección. */
export function problemasGalibo(g: Galibo, i: number): Problema[] {
  const pocos: Problema[] = g.puntos.length < PUNTOS_MINIMOS ? [{ codigo: 'pocos_puntos', donde: { galibo: i }, detalle: g.nombre }] : [];
  return [...pocos, ...problemasPunto(g, i)];
}

/** Problemas de la colección en sí (sin gálibos, nombres vacíos o repetidos) y los de cada gálibo. */
export function problemasColeccion(c: ColeccionGalibos): Problema[] {
  if (c.galibos.length === 0) return [{ codigo: 'sin_galibos', donde: {} }];
  const nombres = c.galibos.map((g) => g.nombre.trim());
  const repetidos = [...new Set(nombres.filter((n, i) => n !== '' && nombres.indexOf(n) !== i))];
  return [
    ...nombres.flatMap((n, i): Problema[] => (n === '' ? [{ codigo: 'galibo_sin_nombre', donde: { galibo: i }, detalle: String(i + 1) }] : [])),
    ...repetidos.map((n): Problema => ({ codigo: 'galibo_repetido', donde: {}, detalle: n })),
    ...c.galibos.flatMap(problemasGalibo),
  ];
}
