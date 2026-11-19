// Modelo de una colección de parámetros de vía (SPEC.md, sección 6). Una colección es un fichero con uno o
// varios grupos de valores ("standard", "experimental"...), independientes entre sí. Cada grupo declara sus
// criterios (listas de valores como el tipo de vía o el lado, e intervalos como la velocidad) y, para cada
// parámetro, un árbol que usa solo los criterios de los que depende, siempre en el orden en que el grupo los
// declara. Un criterio que no aparece en el árbol de un parámetro no le afecta: vale para todos sus valores.
//
// Los tramos de un criterio de intervalos son únicos para cada parámetro: el parámetro declara sus
// cortes (su tramificación) y, en el árbol, un nodo de ese criterio tiene un subárbol por tramo. Así el
// editor enseña una fila por tramo, común a todo el parámetro; donde el criterio no aparece, el valor
// abarca todos los tramos.

export const VERSION_ESQUEMA = 2;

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

/**
 * Final de un tramo, un número entero. El tramo empieza donde acaba el anterior (en el mínimo del
 * criterio el primero) y llega hasta `hasta`, que pertenece a este tramo si `incluido` y al siguiente si
 * no. El último tramo es siempre abierto (`hasta` null): abarca todo lo que queda por encima. Un
 * parámetro que depende de un criterio de intervalos tiene al menos dos tramos.
 */
export interface LimiteTramo {
  hasta: number | null;
  incluido: boolean;
}

/** Los tramos de un criterio de intervalos en un parámetro. */
export interface Tramificacion {
  criterio: string;
  tramos: LimiteTramo[];
}

/** Final del árbol: el valor del parámetro. */
export interface Hoja {
  valor: number;
}

/**
 * Una rama de un criterio de lista: los valores que cubre, contiguos y en el orden del criterio (en el
 * editor, una celda combinada), y el árbol que vale para todos ellos.
 */
export interface Rama {
  valores: string[];
  arbol: Nodo;
}

export interface NodoLista {
  criterio: string;
  ramas: Rama[];
}

/** Un subárbol por cada tramo de la tramificación del parámetro para este criterio, en orden. */
export interface NodoIntervalos {
  criterio: string;
  tramos: Nodo[];
}

export type Nodo = Hoja | NodoLista | NodoIntervalos;

/** Los valores de un parámetro del catálogo (catalogo.ts): su identificador, sus tramos y su árbol. */
export interface Parametro {
  id: string;
  tramificaciones: Tramificacion[];
  arbol: Nodo;
}

/** Un grupo de valores: su nombre, que lo identifica en la colección, una descripción libre, sus criterios y sus parámetros. */
export interface GrupoParametrosVia {
  nombre: string;
  descripcion: string;
  criterios: Criterio[];
  parametros: Parametro[];
}

/** El fichero: uno o varios grupos, cada uno con un nombre distinto. */
export interface ColeccionParametrosVia {
  version_esquema: typeof VERSION_ESQUEMA;
  grupos: GrupoParametrosVia[];
}

export const esHoja = (n: Nodo): n is Hoja => 'valor' in n;
export const esNodoLista = (n: Nodo): n is NodoLista => 'ramas' in n;
export const esNodoIntervalos = (n: Nodo): n is NodoIntervalos => 'tramos' in n;

/** Inicio de un tramo: el mínimo del criterio en el primero y el final del anterior en los demás. */
export function desdeDe(tramos: readonly LimiteTramo[], k: number, minimo: number): number {
  return k === 0 ? minimo : (tramos[k - 1]?.hasta ?? Number.NaN);
}
