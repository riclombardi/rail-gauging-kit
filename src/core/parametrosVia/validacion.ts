// Problems of a track parameter collection. A collection without problems can be queried without surprises: each parameter gives a value for any
// scenario within the declared ranges. Problems are codes with their location, and the interface translates them.
import { CATALOGO_PARAMETROS_VIA, criterioDe, definicionDe, ordenDeCriterio } from './catalogo';
import {
  type ColeccionParametrosVia,
  desdeDe,
  DIRECCIONES_K,
  PUNTOS_K,
  esHoja,
  esNodoIntervalos,
  type GrupoParametrosVia,
  type CriterioLista,
  type Nodo,
  type NodoIntervalos,
  type NodoLista,
  type Parametro,
  type Tramificacion,
} from './modelo';

/** Where a problem is: the parameter and the path inside its tree (branch or segment of each criterion). */
export type Paso = { criterio: string; rama: number } | { criterio: string; tramo: number };

export interface Ubicacion {
  parametro?: string;
  camino: readonly Paso[];
}

export type CodigoProblema =
  | 'sin_grupos'
  | 'grupo_sin_nombre'
  | 'grupo_repetido'
  | 'parametro_repetido'
  | 'parametro_fuera_de_catalogo'
  | 'falta_parametro'
  | 'criterio_desconocido'
  | 'criterio_fuera_de_orden'
  | 'criterio_de_otro_tipo'
  | 'rama_vacia'
  | 'rama_no_contigua'
  | 'valor_desconocido'
  | 'valor_en_varias_ramas'
  | 'valor_sin_rama'
  | 'tramificacion_repetida'
  | 'tramificacion_sin_uso'
  | 'tramificacion_ausente'
  | 'sin_tramos'
  | 'tramo_no_creciente'
  | 'tramo_no_entero'
  | 'tramo_abierto_no_final'
  | 'ultimo_tramo_cerrado'
  | 'numero_de_tramos'
  | 'valor_no_valido'
  | 'valor_no_positivo'
  | 'seguridad_no_positiva';

export interface Problema {
  codigo: CodigoProblema;
  donde: Ubicacion;
  /** The identifier, value or number concerned, if any. */
  detalle?: string;
}

const EN_LA_COLECCION: Ubicacion = { camino: [] };

function repetidos(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

/** What the review of a tree needs: the branchings of the parameter. */
interface Contexto {
  tramificaciones: ReadonlyMap<string, Tramificacion>;
  /** Interval criteria that appear in the tree, to detect unused branchings. */
  usados: Set<string>;
}

function enPaso(donde: Ubicacion, paso: Paso): Ubicacion {
  return { ...donde, camino: [...donde.camino, paso] };
}

/** The segments of a branching are integers, contiguous and increasing from the minimum, and the last one is open. */
function problemasTramificacion(t: Tramificacion, donde: Ubicacion): Problema[] {
  const criterio = criterioDe(t.criterio);
  if (!criterio) return [{ codigo: 'criterio_desconocido', donde, detalle: t.criterio }];
  if (criterio.tipo !== 'intervalos') return [{ codigo: 'criterio_de_otro_tipo', donde, detalle: t.criterio }];
  if (t.tramos.length === 0) return [{ codigo: 'sin_tramos', donde, detalle: t.criterio }];
  const ultimo = t.tramos.length - 1;
  const cerrado: Problema[] = t.tramos[ultimo]!.hasta === null ? [] : [{ codigo: 'ultimo_tramo_cerrado', donde: enPaso(donde, { criterio: t.criterio, tramo: ultimo }) }];
  return [...cerrado, ...t.tramos.flatMap((limite, k): Problema[] => {
    const enTramo = enPaso(donde, { criterio: t.criterio, tramo: k });
    if (limite.hasta === null) return k === t.tramos.length - 1 ? [] : [{ codigo: 'tramo_abierto_no_final', donde: enTramo }];
    if (Number.isFinite(limite.hasta) && !Number.isInteger(limite.hasta)) return [{ codigo: 'tramo_no_entero', donde: enTramo, detalle: String(limite.hasta) }];
    const creciente = Number.isFinite(limite.hasta) && limite.hasta > desdeDe(t.tramos, k, criterio.minimo);
    return creciente ? [] : [{ codigo: 'tramo_no_creciente', donde: enTramo, detalle: String(limite.hasta) }];
  })];
}

/** A value of the tables is valid if it is a positive number. */
export const esValorValido = (valor: number): boolean => Number.isFinite(valor) && valor > 0;

/**
 * Problems that the editor flags on the cell itself (with a red background) and does not repeat in the list: values that are not positive and badly
 * placed speed segments. The rest has no cell, and goes in the list.
 */
export const PROBLEMAS_EN_CELDA: ReadonlySet<CodigoProblema> = new Set<CodigoProblema>([
  'valor_no_valido',
  'valor_no_positivo',
  'seguridad_no_positiva',
  'tramo_no_creciente',
  'tramo_no_entero',
  'tramo_abierto_no_final',
]);

/** A value of the tables is a positive number. */
function problemasValor(valor: number, donde: Ubicacion, detalle?: string): Problema[] {
  const con = detalle === undefined ? {} : { detalle };
  if (!Number.isFinite(valor)) return [{ codigo: 'valor_no_valido', donde, ...con }];
  return esValorValido(valor) ? [] : [{ codigo: detalle === undefined ? 'valor_no_positivo' : 'seguridad_no_positiva', donde, ...con }];
}

/** The safety factors K and k' are positive numbers; the detail says which one (`K.lateral.pt`, `k_pantografo`). */
function problemasSeguridad(s: GrupoParametrosVia['seguridad']): Problema[] {
  const k = DIRECCIONES_K.flatMap((d) => PUNTOS_K.flatMap((p) => problemasValor(s.K[d][p], EN_LA_COLECCION, `K.${d}.${p}`)));
  return [...k, ...problemasValor(s.k_pantografo, EN_LA_COLECCION, 'k_pantografo')];
}

function problemasNodo(n: Nodo, donde: Ubicacion, ordenMinimo: number, ctx: Contexto): Problema[] {
  if (esHoja(n)) return problemasValor(n.valor, donde);
  const criterio = criterioDe(n.criterio);
  if (!criterio) return [{ codigo: 'criterio_desconocido', donde, detalle: n.criterio }];
  const orden = ordenDeCriterio(n.criterio);
  // In each path, the criteria appear only once and in catalogue order.
  if (orden < ordenMinimo) return [{ codigo: 'criterio_fuera_de_orden', donde, detalle: n.criterio }];
  if ((criterio.tipo === 'intervalos') !== esNodoIntervalos(n)) return [{ codigo: 'criterio_de_otro_tipo', donde, detalle: n.criterio }];
  return esNodoIntervalos(n)
    ? problemasTramos(n, donde, orden + 1, ctx)
    : problemasRamas(n as NodoLista, criterio as CriterioLista, donde, orden + 1, ctx);
}

/**
 * The branches of a list criterion share out its values: each value in a single branch and none without a branch. Each branch covers contiguous
 * values of the criterion and in its order, because in the editor it is a merged cell.
 */
function problemasRamas(n: NodoLista, criterio: CriterioLista, donde: Ubicacion, siguiente: number, ctx: Contexto): Problema[] {
  const problemas: Problema[] = [];
  const posicion = new Map(criterio.valores.map((v, i) => [v, i]));
  const vistos = new Set<string>();
  n.ramas.forEach((rama, k) => {
    const enRama = enPaso(donde, { criterio: n.criterio, rama: k });
    if (rama.valores.length === 0) problemas.push({ codigo: 'rama_vacia', donde: enRama });
    for (const v of rama.valores) {
      if (!posicion.has(v)) problemas.push({ codigo: 'valor_desconocido', donde: enRama, detalle: v });
      else if (vistos.has(v)) problemas.push({ codigo: 'valor_en_varias_ramas', donde: enRama, detalle: v });
      vistos.add(v);
    }
    const posiciones = rama.valores.map((v) => posicion.get(v)).filter((p) => p !== undefined);
    if (posiciones.some((p, i) => i > 0 && p !== posiciones[i - 1]! + 1)) problemas.push({ codigo: 'rama_no_contigua', donde: enRama });
    problemas.push(...problemasNodo(rama.arbol, enRama, siguiente, ctx));
  });
  for (const v of criterio.valores) {
    if (!vistos.has(v)) problemas.push({ codigo: 'valor_sin_rama', donde, detalle: v });
  }
  return problemas;
}

/** One subtree per segment of the branching the parameter declares for this criterion. */
function problemasTramos(n: NodoIntervalos, donde: Ubicacion, siguiente: number, ctx: Contexto): Problema[] {
  ctx.usados.add(n.criterio);
  const tramificacion = ctx.tramificaciones.get(n.criterio);
  if (!tramificacion) return [{ codigo: 'tramificacion_ausente', donde, detalle: n.criterio }];
  if (n.tramos.length !== tramificacion.tramos.length) {
    return [{ codigo: 'numero_de_tramos', donde, detalle: `${n.tramos.length}/${tramificacion.tramos.length}` }];
  }
  return n.tramos.flatMap((arbol, k) => problemasNodo(arbol, enPaso(donde, { criterio: n.criterio, tramo: k }), siguiente, ctx));
}

function problemasParametro(p: Parametro): Problema[] {
  const donde: Ubicacion = { parametro: p.id, camino: [] };
  const ctx: Contexto = { tramificaciones: new Map(), usados: new Set() };
  const problemas: Problema[] = [];
  for (const t of p.tramificaciones) {
    if (ctx.tramificaciones.has(t.criterio)) {
      problemas.push({ codigo: 'tramificacion_repetida', donde, detalle: t.criterio });
      continue;
    }
    (ctx.tramificaciones as Map<string, Tramificacion>).set(t.criterio, t);
    problemas.push(...problemasTramificacion(t, donde));
  }
  problemas.push(...problemasNodo(p.arbol, donde, 0, ctx));
  for (const criterio of ctx.tramificaciones.keys()) {
    if (!ctx.usados.has(criterio)) problemas.push({ codigo: 'tramificacion_sin_uso', donde, detalle: criterio });
  }
  return problemas;
}

export function problemasGrupo(c: GrupoParametrosVia): Problema[] {
  const problemas: Problema[] = [];
  for (const id of repetidos(c.parametros.map((p) => p.id))) problemas.push({ codigo: 'parametro_repetido', donde: EN_LA_COLECCION, detalle: id });
  for (const p of c.parametros) if (!definicionDe(p.id)) problemas.push({ codigo: 'parametro_fuera_de_catalogo', donde: EN_LA_COLECCION, detalle: p.id });
  for (const d of CATALOGO_PARAMETROS_VIA) if (!c.parametros.some((p) => p.id === d.id)) problemas.push({ codigo: 'falta_parametro', donde: EN_LA_COLECCION, detalle: d.id });
  for (const p of c.parametros) problemas.push(...problemasParametro(p));
  problemas.push(...problemasSeguridad(c.seguridad));
  return problemas;
}

/**
 * Problems of the collection itself: no groups, or groups without a name or with the same name (the name identifies them). Those of each group are
 * given by `problemasGrupo`.
 */
export function problemasColeccion(c: ColeccionParametrosVia): Problema[] {
  if (c.grupos.length === 0) return [{ codigo: 'sin_grupos', donde: EN_LA_COLECCION }];
  const nombres = c.grupos.map((g) => g.nombre.trim());
  return [
    ...nombres.flatMap((n, i): Problema[] => (n === '' ? [{ codigo: 'grupo_sin_nombre', donde: EN_LA_COLECCION, detalle: String(i + 1) }] : [])),
    ...repetidos(nombres.filter((n) => n !== '')).map((n): Problema => ({ codigo: 'grupo_repetido', donde: EN_LA_COLECCION, detalle: n })),
  ];
}
