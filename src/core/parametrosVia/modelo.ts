// Modelo de una colección de parámetros de vía (SPEC.md, sección 6). Una colección declara sus criterios
// (listas de valores como el tipo de vía o el lado, e intervalos como la velocidad) y, para cada parámetro,
// un árbol que usa solo los criterios de los que depende, siempre en el orden en que la colección los
// declara. Un criterio que no aparece en el árbol de un parámetro no le afecta: vale para todos sus valores.

export const VERSION_ESQUEMA = 1;

export interface ValorLista {
  id: string;
  nombre: string;
}

/** Criterio con una lista cerrada de valores: tipo de vía, lado... */
export interface CriterioLista {
  id: string;
  nombre: string;
  tipo: 'lista';
  valores: ValorLista[];
}

/** Criterio numérico dividido en tramos contiguos: la velocidad... El primer tramo empieza en `minimo`. */
export interface CriterioIntervalos {
  id: string;
  nombre: string;
  tipo: 'intervalos';
  unidad: string;
  minimo: number;
}

export type Criterio = CriterioLista | CriterioIntervalos;

/** Final del árbol: el valor del parámetro. */
export interface Hoja {
  valor: number;
}

/** Una rama de un criterio de lista: los valores que cubre y el árbol que vale para todos ellos. */
export interface Rama {
  valores: string[];
  arbol: Nodo;
}

export interface NodoLista {
  criterio: string;
  ramas: Rama[];
}

/**
 * Tramo de un criterio de intervalos. Empieza donde acaba el anterior (en `minimo` el primero) y llega
 * hasta `hasta`, que pertenece a este tramo si `incluido` y al siguiente si no. Solo el último puede
 * quedar abierto (`hasta` null) y abarcar todo lo que queda por encima.
 */
export interface Tramo {
  hasta: number | null;
  incluido: boolean;
  arbol: Nodo;
}

export interface NodoIntervalos {
  criterio: string;
  tramos: Tramo[];
}

export type Nodo = Hoja | NodoLista | NodoIntervalos;

export interface Parametro {
  id: string;
  nombre: string;
  unidad: string;
  arbol: Nodo;
}

export interface ColeccionParametrosVia {
  version_esquema: typeof VERSION_ESQUEMA;
  nombre: string;
  criterios: Criterio[];
  parametros: Parametro[];
}

export const esHoja = (n: Nodo): n is Hoja => 'valor' in n;
export const esNodoLista = (n: Nodo): n is NodoLista => 'ramas' in n;
export const esNodoIntervalos = (n: Nodo): n is NodoIntervalos => 'tramos' in n;

/** Inicio de un tramo: el mínimo del criterio en el primero y el final del anterior en los demás. */
export function desdeDe(tramos: readonly Tramo[], k: number, minimo: number): number {
  return k === 0 ? minimo : (tramos[k - 1]?.hasta ?? Number.NaN);
}
