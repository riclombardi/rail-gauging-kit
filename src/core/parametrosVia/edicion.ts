// Edits of a track parameter collection (SPEC.md, section 6). Each one returns a new collection without touching the old one, so the undo history
// only stores collections, and never leaves an impossible shape: branches stay contiguous and in order, and each node of an interval criterion keeps
// having one subtree per segment of its parameter. Values can indeed be left half written. Errors are codes, which the interface translates. Adapted
// from the normative edits of alineaciones-planta.
import { CATALOGO_PARAMETROS_VIA, criterioDe, ordenDeCriterio } from './catalogo';
import {
  desdeDe,
  esHoja,
  esNodoIntervalos,
  esNodoLista,
  type GrupoParametrosVia,
  type Criterio,
  type CriterioIntervalos,
  type CriterioLista,
  type DireccionK,
  type LimiteTramo,
  type Nodo,
  type NodoLista,
  type Parametro,
  type PuntoK,
  type Rama,
  seguridadNula,
} from './modelo';
import type { Paso } from './validacion';

export type CodigoEdicion =
  | 'parametro_desconocido'
  | 'camino_no_valido'
  | 'no_es_valor'
  | 'valor_no_valido'
  | 'valor_no_positivo'
  | 'criterio_desconocido'
  | 'ya_depende'
  | 'no_depende'
  | 'rama_de_un_valor'
  | 'sin_rama_siguiente'
  | 'tramo_inexistente'
  | 'tramo_unico'
  | 'hasta_no_valido'
  | 'tramo_final_abierto'
  | 'hasta_no_entero'
  | 'tramo_demasiado_corto'
  | 'grupo_inexistente'
  | 'grupo_sin_nombre'
  | 'grupo_repetido'
  | 'ultimo_grupo';

export class ErrorEdicion extends Error {
  constructor(
    readonly codigo: CodigoEdicion,
    readonly detalle?: string,
  ) {
    super(detalle === undefined ? codigo : `${codigo}: ${detalle}`);
  }
}

/** Step of a new segment when the last segment, which is open, is split. */
const SALTO_TRAMO_ABIERTO = 50;

/**
 * Cut of the two segments a parameter starts with when it comes to depend on an interval criterion: from the minimum to 80 and from 80 onwards. It is
 * only a proposal to edit, not a normative value; if the minimum of the criterion is not below it, the cut is placed 50 above the minimum.
 */
const CORTE_INICIAL = 80;

function tramosIniciales(minimo: number): LimiteTramo[] {
  const corte = CORTE_INICIAL > minimo ? CORTE_INICIAL : minimo + SALTO_TRAMO_ABIERTO;
  return [{ hasta: corte, incluido: true }, { hasta: null, incluido: true }];
}

const copia = <T>(x: T): T => structuredClone(x);

// --- Access by path ---

function hijo(n: Nodo, paso: Paso): Nodo {
  if ('rama' in paso && esNodoLista(n) && n.criterio === paso.criterio) {
    const rama = n.ramas[paso.rama];
    if (rama) return rama.arbol;
  }
  if ('tramo' in paso && esNodoIntervalos(n) && n.criterio === paso.criterio) {
    const tramo = n.tramos[paso.tramo];
    if (tramo) return tramo;
  }
  throw new ErrorEdicion('camino_no_valido');
}

/** The node a path leads to from the root of the tree. */
export function nodoEn(arbol: Nodo, camino: readonly Paso[]): Nodo {
  return camino.reduce(hijo, arbol);
}

/** An identical tree with the node the path leads to replaced by `cambio(nodo)`. */
function conNodoEn(arbol: Nodo, camino: readonly Paso[], cambio: (n: Nodo) => Nodo): Nodo {
  if (camino.length === 0) return cambio(arbol);
  const [paso, ...resto] = camino as [Paso, ...Paso[]];
  const actual = hijo(arbol, paso);
  const nuevo = conNodoEn(actual, resto, cambio);
  if ('rama' in paso) {
    const n = arbol as NodoLista;
    return { ...n, ramas: n.ramas.map((r, k) => (k === paso.rama ? { ...r, arbol: nuevo } : r)) };
  }
  const n = arbol as Extract<Nodo, { tramos: unknown }>;
  return { ...n, tramos: n.tramos.map((t, k) => (k === paso.tramo ? nuevo : t)) };
}

function parametroDe(c: GrupoParametrosVia, id: string): Parametro {
  const p = c.parametros.find((x) => x.id === id);
  if (!p) throw new ErrorEdicion('parametro_desconocido', id);
  return p;
}

function conParametro(c: GrupoParametrosVia, id: string, cambio: (p: Parametro) => Parametro): GrupoParametrosVia {
  parametroDe(c, id);
  return { ...c, parametros: c.parametros.map((p) => (p.id === id ? cambio(p) : p)) };
}

function criterioFijo(id: string): { criterio: Criterio; orden: number } {
  const criterio = criterioDe(id);
  if (!criterio) throw new ErrorEdicion('criterio_desconocido', id);
  return { criterio, orden: ordenDeCriterio(id) };
}

/** Applies `cambio` to every node of the tree, from the leaves towards the root. */
function transformar(n: Nodo, cambio: (n: Nodo) => Nodo): Nodo {
  if (esHoja(n)) return cambio(n);
  if (esNodoLista(n)) return cambio({ ...n, ramas: n.ramas.map((r) => ({ ...r, arbol: transformar(r.arbol, cambio) })) });
  return cambio({ ...n, tramos: n.tramos.map((t) => transformar(t, cambio)) });
}

/** Does the criterion appear in any node of the tree? */
export function dependeDe(arbol: Nodo, criterio: string): boolean {
  if (esHoja(arbol)) return false;
  if (arbol.criterio === criterio) return true;
  return esNodoLista(arbol) ? arbol.ramas.some((r) => dependeDe(r.arbol, criterio)) : arbol.tramos.some((t) => dependeDe(t, criterio));
}

// --- Values ---

/** Writes the value of the leaf the path leads to. */
/** The values of the tables are positive numbers: fails with a code if it is not. */
function exigirPositivo(valor: number): void {
  if (!Number.isFinite(valor)) throw new ErrorEdicion('valor_no_valido');
  if (valor <= 0) throw new ErrorEdicion('valor_no_positivo');
}

export function escribirValor(c: GrupoParametrosVia, id: string, camino: readonly Paso[], valor: number): GrupoParametrosVia {
  exigirPositivo(valor);
  return conParametro(c, id, (p) => ({
    ...p,
    arbol: conNodoEn(p.arbol, camino, (n) => {
      if (!esHoja(n)) throw new ErrorEdicion('no_es_valor');
      return { valor };
    }),
  }));
}

// --- Dependencies ---

/** Criterion node with one branch per value (or one subtree per segment), all with a copy of `n`. */
function envolver(n: Nodo, criterio: Criterio, tramos: readonly LimiteTramo[]): Nodo {
  if (criterio.tipo === 'lista') return { criterio: criterio.id, ramas: criterio.valores.map((v) => ({ valores: [v], arbol: copia(n) })) };
  return { criterio: criterio.id, tramos: tramos.map(() => copia(n)) };
}

/**
 * Makes the parameter depend on the criterion, with the same value in all its cells: in a list criterion, one branch per value; in an interval one,
 * the segments the parameter already had or, if it had none, two segments (from the minimum to 80 and from 80 onwards). The new node is placed where
 * it belongs according to the order of the criteria catalogue.
 */
export function activarDependencia(c: GrupoParametrosVia, id: string, criterioId: string): GrupoParametrosVia {
  const { criterio, orden } = criterioFijo(criterioId);
  return conParametro(c, id, (p) => {
    if (dependeDe(p.arbol, criterioId)) throw new ErrorEdicion('ya_depende', criterioId);
    const existente = p.tramificaciones.find((t) => t.criterio === criterioId);
    const tramos = existente?.tramos ?? (criterio.tipo === 'intervalos' ? tramosIniciales(criterio.minimo) : []);
    const insertar = (n: Nodo): Nodo => {
      if (esHoja(n) || ordenDeCriterio(n.criterio) > orden) return envolver(n, criterio, tramos);
      if (esNodoLista(n)) return { ...n, ramas: n.ramas.map((r) => ({ ...r, arbol: insertar(r.arbol) })) };
      return { ...n, tramos: n.tramos.map(insertar) };
    };
    const tramificaciones = criterio.tipo === 'intervalos' && !existente ? [...p.tramificaciones, { criterio: criterioId, tramos }] : p.tramificaciones;
    return { ...p, tramificaciones, arbol: insertar(p.arbol) };
  });
}

function primerHijo(n: Nodo): Nodo {
  if (esNodoLista(n)) return n.ramas[0]!.arbol;
  return (n as Extract<Nodo, { tramos: unknown }>).tramos[0]!;
}

/** Removes the dependency on the criterion keeping, in each of its nodes, the first subtree. */
export function quitarDependencia(c: GrupoParametrosVia, id: string, criterioId: string): GrupoParametrosVia {
  criterioFijo(criterioId);
  return conParametro(c, id, (p) => {
    if (!dependeDe(p.arbol, criterioId)) throw new ErrorEdicion('no_depende', criterioId);
    const arbol = transformar(p.arbol, (n) => (!esHoja(n) && n.criterio === criterioId ? primerHijo(n) : n));
    return { ...p, arbol, tramificaciones: p.tramificaciones.filter((t) => t.criterio !== criterioId) };
  });
}

// --- Simplification ---

/**
 * Removes the dependencies that no longer distinguish anything, so that the dependency buttons stay consistent with the cells: a list node with a
 * single branch (which covers all its values) is replaced by its subtree, and an interval criterion with a single segment (which, being the last, is
 * open from the minimum) is removed together with its segments.
 */
function simplificar(p: Parametro): Parametro {
  const sinDistinguir = new Set(p.tramificaciones.filter((t) => t.tramos.length === 1).map((t) => t.criterio));
  const arbol = transformar(p.arbol, (n) => {
    if (esNodoLista(n) && n.ramas.length === 1) return n.ramas[0]!.arbol;
    if (esNodoIntervalos(n) && sinDistinguir.has(n.criterio)) return n.tramos[0]!;
    return n;
  });
  return { ...p, arbol, tramificaciones: p.tramificaciones.filter((t) => !sinDistinguir.has(t.criterio)) };
}

// --- Cells of list criteria ---

function nodoListaEn(p: Parametro, camino: readonly Paso[]): NodoLista {
  const n = nodoEn(p.arbol, camino);
  if (!esNodoLista(n)) throw new ErrorEdicion('camino_no_valido');
  return n;
}

/** Branches ordered by the position of their first value in the criterion, as seen from left to right. */
function ordenadas(ramas: readonly Rama[], criterio: CriterioLista): Rama[] {
  const posicion = new Map(criterio.valores.map((v, i) => [v, i]));
  const de = (r: Rama) => posicion.get(r.valores[0] ?? '') ?? Infinity;
  return [...ramas].sort((a, b) => de(a) - de(b));
}

/** Splits a merged cell: branch `k` of the node of the path becomes one branch per value, with the same value. */
export function separarRama(c: GrupoParametrosVia, id: string, caminoNodo: readonly Paso[], k: number): GrupoParametrosVia {
  return conParametro(c, id, (p) => {
    const nodo = nodoListaEn(p, caminoNodo);
    const rama = nodo.ramas[k];
    if (!rama) throw new ErrorEdicion('camino_no_valido');
    if (rama.valores.length < 2) throw new ErrorEdicion('rama_de_un_valor');
    const separadas = rama.valores.map((v) => ({ valores: [v], arbol: copia(rama.arbol) }));
    const criterio = criterioFijo(nodo.criterio).criterio as CriterioLista;
    const ramas = ordenadas([...nodo.ramas.filter((_, i) => i !== k), ...separadas], criterio);
    return { ...p, arbol: conNodoEn(p.arbol, caminoNodo, () => ({ ...nodo, ramas })) };
  });
}

/**
 * Unlinks the inside and the outside of the cell the path leads to: until now they shared a value, and each comes to have its own, with a copy of the
 * value of the cell. It only changes the part of the tree hanging from its track type (or the whole tree if the parameter does not depend on the
 * track type): the side node is placed above the speed, which is its place in the catalogue. Fails if the cell already distinguishes between inside
 * and outside.
 */
export function separarLado(c: GrupoParametrosVia, id: string, camino: readonly Paso[]): GrupoParametrosVia {
  const { criterio, orden } = criterioFijo('lado');
  const prefijo = camino.filter((paso) => ordenDeCriterio(paso.criterio) < orden);
  return conParametro(c, id, (p) => {
    const subarbol = nodoEn(p.arbol, prefijo);
    if (!esHoja(subarbol) && subarbol.criterio === criterio.id) throw new ErrorEdicion('ya_depende', criterio.id);
    return { ...p, arbol: conNodoEn(p.arbol, prefijo, (n) => envolver(n, criterio, [])) };
  });
}

/**
 * Merges a cell with the one to its right in the same criterion. The value of the left one is kept. If the criterion then stops distinguishing
 * anything, the dependency disappears (`simplificar`).
 */
export function unirRamaConSiguiente(c: GrupoParametrosVia, id: string, caminoNodo: readonly Paso[], k: number): GrupoParametrosVia {
  return conParametro(c, id, (p) => {
    const nodo = nodoListaEn(p, caminoNodo);
    const rama = nodo.ramas[k];
    if (!rama) throw new ErrorEdicion('camino_no_valido');
    const criterio = criterioFijo(nodo.criterio).criterio as CriterioLista;
    const ultimo = criterio.valores.findIndex((v) => v === rama.valores.at(-1));
    const siguienteValor = criterio.valores[ultimo + 1];
    const j = nodo.ramas.findIndex((r) => r.valores[0] === siguienteValor);
    if (siguienteValor === undefined || j === -1) throw new ErrorEdicion('sin_rama_siguiente');
    const unida: Rama = { valores: [...rama.valores, ...nodo.ramas[j]!.valores], arbol: rama.arbol };
    const ramas = ordenadas([...nodo.ramas.filter((_, i) => i !== k && i !== j), unida], criterio);
    return simplificar({ ...p, arbol: conNodoEn(p.arbol, caminoNodo, () => ({ ...nodo, ramas })) });
  });
}

/** Does branch `k` of the node have a branch to its right to merge with? */
export function puedeUnirConSiguiente(nodo: NodoLista, k: number): boolean {
  const criterio = criterioDe(nodo.criterio);
  const rama = nodo.ramas[k];
  if (!rama || criterio?.tipo !== 'lista') return false;
  const ultimo = criterio.valores.findIndex((v) => v === rama.valores.at(-1));
  const siguiente = criterio.valores[ultimo + 1];
  return siguiente !== undefined && nodo.ramas.some((r) => r.valores[0] === siguiente);
}

// --- Segments of an interval criterion ---

function tramosDe(p: Parametro, criterioId: string): LimiteTramo[] {
  const t = p.tramificaciones.find((x) => x.criterio === criterioId);
  if (!t) throw new ErrorEdicion('no_depende', criterioId);
  return t.tramos;
}

/** The parameter with other segments for the criterion and `cambioNodo` applied to the list of subtrees of each of its nodes. */
function conTramos(p: Parametro, criterioId: string, tramos: LimiteTramo[], cambioNodo: (subarboles: Nodo[]) => Nodo[]): Parametro {
  const arbol = transformar(p.arbol, (n) => (esNodoIntervalos(n) && n.criterio === criterioId ? { ...n, tramos: cambioNodo(n.tramos) } : n));
  return { ...p, arbol, tramificaciones: p.tramificaciones.map((t) => (t.criterio === criterioId ? { ...t, tramos } : t)) };
}

function minimoDe(criterioId: string): number {
  return (criterioFijo(criterioId).criterio as CriterioIntervalos).minimo;
}

/** Point where a segment is split: its midpoint rounded to an integer; if it is the last, open one, 50 above its start. */
function puntoDeDivision(desde: number, hasta: number | null): number {
  if (hasta === null) return desde + SALTO_TRAMO_ABIERTO;
  const punto = Math.round((desde + hasta) / 2);
  if (punto <= desde || punto >= hasta) throw new ErrorEdicion('tramo_demasiado_corto');
  return punto;
}

/** Splits segment `k` in two with the same value. The new end belongs to the first of the two. */
export function dividirTramo(c: GrupoParametrosVia, id: string, criterioId: string, k: number): GrupoParametrosVia {
  const minimo = minimoDe(criterioId);
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    const tramo = tramos[k];
    if (!tramo) throw new ErrorEdicion('tramo_inexistente');
    const corte = { hasta: puntoDeDivision(desdeDe(tramos, k, minimo), tramo.hasta), incluido: true };
    const nuevos = [...tramos.slice(0, k), corte, ...tramos.slice(k)];
    return conTramos(p, criterioId, nuevos, (s) => [...s.slice(0, k + 1), copia(s[k]!), ...s.slice(k + 1)]);
  });
}

/**
 * Merges segment `k` with the previous one. The merged segment ends where `k` ended and keeps the value of the previous one. If a single segment
 * remains, the dependency disappears (`simplificar`).
 */
export function unirTramoConAnterior(c: GrupoParametrosVia, id: string, criterioId: string, k: number): GrupoParametrosVia {
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    if (k === 0) throw new ErrorEdicion('tramo_unico');
    const nuevos = tramos.filter((_, i) => i !== k - 1);
    return simplificar(conTramos(p, criterioId, nuevos, (s) => s.filter((_, i) => i !== k)));
  });
}

/**
 * Changes the end of segment `k`; the start of the next one follows on its own. It must be an integer above the start of the segment and, if the next
 * one has an end, below it. The last segment is always open and its end is not changed.
 */
export function cambiarHasta(c: GrupoParametrosVia, id: string, criterioId: string, k: number, hasta: number): GrupoParametrosVia {
  const minimo = minimoDe(criterioId);
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    if (k === tramos.length - 1) throw new ErrorEdicion('tramo_final_abierto');
    const desde = desdeDe(tramos, k, minimo);
    const siguiente = tramos[k + 1]?.hasta;
    if (Number.isFinite(hasta) && !Number.isInteger(hasta)) throw new ErrorEdicion('hasta_no_entero');
    if (!Number.isFinite(hasta) || hasta <= desde) throw new ErrorEdicion('hasta_no_valido', `>${desde}`);
    if (siguiente !== undefined && siguiente !== null && hasta >= siguiente) throw new ErrorEdicion('hasta_no_valido', `<${siguiente}`);
    return conTramos(p, criterioId, tramos.map((t, i) => (i === k ? { ...t, hasta } : t)), (s) => s);
  });
}

/** Decides which segment the value that coincides with the end belongs to: this one if `incluido`, the next one if not. */
export function cambiarIncluido(c: GrupoParametrosVia, id: string, criterioId: string, k: number, incluido: boolean): GrupoParametrosVia {
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    return conTramos(p, criterioId, tramos.map((t, i) => (i === k ? { ...t, incluido } : t)), (s) => s);
  });
}

// --- Collection ---

export function cambiarDescripcion(c: GrupoParametrosVia, descripcion: string): GrupoParametrosVia {
  return { ...c, descripcion };
}

/** New group with all the parameters of the catalogue, without dependencies and at 0. */
export function grupoNuevo(nombre: string): GrupoParametrosVia {
  const parametros = CATALOGO_PARAMETROS_VIA.map((d): Parametro => ({ id: d.id, tramificaciones: [], arbol: { valor: 0 } }));
  return { nombre, descripcion: '', parametros, seguridad: seguridadNula() };
}

// --- Safety factors ---

/** Writes K for a direction and a point of the contour. */
export function escribirK(c: GrupoParametrosVia, direccion: DireccionK, punto: PuntoK, valor: number): GrupoParametrosVia {
  exigirPositivo(valor);
  const { K } = c.seguridad;
  return { ...c, seguridad: { ...c.seguridad, K: { ...K, [direccion]: { ...K[direccion], [punto]: valor } } } };
}

/** Writes k', the safety factor of the pantograph gauge. */
export function escribirKPantografo(c: GrupoParametrosVia, valor: number): GrupoParametrosVia {
  exigirPositivo(valor);
  return { ...c, seguridad: { ...c.seguridad, k_pantografo: valor } };
}
