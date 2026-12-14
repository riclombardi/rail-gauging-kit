// Model of a track parameter collection (SPEC.md, section 6). A collection is a file with one or several groups of values ("standard",
// "experimental"...), independent of each other. The criteria the parameters depend on (track type, side and speed) and the parameters themselves are
// fixed (catalogo.ts) and are not stored: each group stores, for each parameter, a tree that uses only the criteria it depends on, always in the
// order of the criteria catalogue. A criterion that does not appear in the tree of a parameter does not affect it: it holds for all its values.
//
// The segments of an interval criterion are unique to each parameter: the parameter declares its cuts (its branching) and, in the tree, a node of
// that criterion has one subtree per segment. So the editor shows one row per segment, common to the whole parameter; where the criterion does not
// appear, the value covers all the segments.

export const VERSION_ESQUEMA = 4;

/** Criterion with a closed list of values, in the order in which they are seen in the table: track type, side. */
export interface CriterioLista {
  id: string;
  tipo: 'lista';
  valores: readonly string[];
}

/** Numeric criterion divided into contiguous segments: the speed. The first segment starts at `minimo`. */
export interface CriterioIntervalos {
  id: string;
  tipo: 'intervalos';
  unidad: string;
  minimo: number;
}

export type Criterio = CriterioLista | CriterioIntervalos;

/**
 * End of a segment, an integer. The segment starts where the previous one ends (at the criterion minimum for the first) and extends up to `hasta`,
 * which belongs to this segment if `incluido` and to the next one if not. The last segment is always open (`hasta` null): it covers everything that
 * remains above. A parameter that depends on an interval criterion has at least two segments.
 */
export interface LimiteTramo {
  hasta: number | null;
  incluido: boolean;
}

/** The segments of an interval criterion in a parameter. */
export interface Tramificacion {
  criterio: string;
  tramos: LimiteTramo[];
}

/** End of the tree: the value of the parameter. */
export interface Hoja {
  valor: number;
}

/**
 * A branch of a list criterion: the values it covers, contiguous and in the order of the criterion (in the editor, a merged cell), and the tree that
 * holds for all of them.
 */
export interface Rama {
  valores: string[];
  arbol: Nodo;
}

export interface NodoLista {
  criterio: string;
  ramas: Rama[];
}

/** One subtree for each segment of the branching of the parameter for this criterion, in order. */
export interface NodoIntervalos {
  criterio: string;
  tramos: Nodo[];
}

export type Nodo = Hoja | NodoLista | NodoIntervalos;

/** The values of a parameter of the catalogue (catalogo.ts): its identifier, its segments and its tree. */
export interface Parametro {
  id: string;
  tramificaciones: Tramificacion[];
  arbol: Nodo;
}

// Safety factors. K (limit installation gauge of obstacles) and k' (pantograph gauge) are not parameters of the catalogue, with their criteria tree:
// they are small, fixed tables, which each group stores separately. K depends on the direction and the point of the contour; k' is a single value.

/** Direction of K: lateral or vertical. */
export const DIRECCIONES_K = ['lateral', 'vertical'] as const;
export type DireccionK = (typeof DIRECCIONES_K)[number];

/** Point of the contour to which K applies: the PT point, the other points with h > 0,5 m and the others with h ≤ 0,5 m. */
export const PUNTOS_K = ['pt', 'otros_altos', 'otros_bajos'] as const;
export type PuntoK = (typeof PUNTOS_K)[number];

/** The values of K in a direction, one per point of the contour. */
export type ValoresK = Record<PuntoK, number>;

export interface SeguridadParametrosVia {
  /** K, safety factor of the limit installation gauge of obstacles. */
  K: Record<DireccionK, ValoresK>;
  /** k', safety factor of the pantograph gauge. */
  k_pantografo: number;
}

/** Safety factors at 0, like the values of a new group: the person writes them. */
export function seguridadNula(): SeguridadParametrosVia {
  const nulos = (): ValoresK => ({ pt: 0, otros_altos: 0, otros_bajos: 0 });
  return { K: { lateral: nulos(), vertical: nulos() }, k_pantografo: 0 };
}

/** A group of values: its name, which identifies it in the collection, a free description, its parameters and its safety factors. */
export interface GrupoParametrosVia {
  nombre: string;
  descripcion: string;
  parametros: Parametro[];
  seguridad: SeguridadParametrosVia;
}

/** The file: one or several groups, each with a different name. */
export interface ColeccionParametrosVia {
  version_esquema: typeof VERSION_ESQUEMA;
  grupos: GrupoParametrosVia[];
}

export const esHoja = (n: Nodo): n is Hoja => 'valor' in n;
export const esNodoLista = (n: Nodo): n is NodoLista => 'ramas' in n;
export const esNodoIntervalos = (n: Nodo): n is NodoIntervalos => 'tramos' in n;

/** Start of a segment: the criterion minimum in the first one and the end of the previous one in the others. */
export function desdeDe(tramos: readonly LimiteTramo[], k: number, minimo: number): number {
  return k === 0 ? minimo : (tramos[k - 1]?.hasta ?? Number.NaN);
}
