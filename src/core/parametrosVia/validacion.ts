// Problemas de una colección de parámetros de vía. Una colección sin problemas se puede consultar sin
// sorpresas: cada parámetro da un valor para cualquier escenario dentro de los rangos declarados. Los
// problemas son códigos con su ubicación, y los traduce la interfaz.
import { CATALOGO_PARAMETROS_VIA, definicionDe } from './catalogo';
import {
  type ColeccionParametrosVia,
  desdeDe,
  DIRECCIONES_K,
  PUNTOS_K,
  esHoja,
  esNodoIntervalos,
  type GrupoParametrosVia,
  type Criterio,
  type CriterioLista,
  type Nodo,
  type NodoIntervalos,
  type NodoLista,
  type Parametro,
  type Tramificacion,
} from './modelo';

/** Dónde está un problema: el parámetro y el camino dentro de su árbol (rama o tramo de cada criterio). */
export type Paso = { criterio: string; rama: number } | { criterio: string; tramo: number };

export interface Ubicacion {
  parametro?: string;
  camino: readonly Paso[];
}

export type CodigoProblema =
  | 'sin_grupos'
  | 'grupo_sin_nombre'
  | 'grupo_repetido'
  | 'criterio_repetido'
  | 'criterio_sin_valores'
  | 'valor_de_lista_repetido'
  | 'minimo_no_valido'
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
  /** El identificador, valor o número del que se trata, si lo hay. */
  detalle?: string;
}

const EN_LA_COLECCION: Ubicacion = { camino: [] };

function repetidos(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

function problemasCriterio(c: Criterio): Problema[] {
  if (c.tipo === 'lista') {
    if (c.valores.length === 0) return [{ codigo: 'criterio_sin_valores', donde: EN_LA_COLECCION, detalle: c.id }];
    return repetidos(c.valores.map((v) => v.id)).map((v) => ({ codigo: 'valor_de_lista_repetido', donde: EN_LA_COLECCION, detalle: `${c.id}.${v}` }));
  }
  return Number.isFinite(c.minimo) ? [] : [{ codigo: 'minimo_no_valido', donde: EN_LA_COLECCION, detalle: c.id }];
}

/** Lo que necesita la revisión de un árbol: los criterios con su posición, y las tramificaciones del parámetro. */
interface Contexto {
  criterios: ReadonlyMap<string, { criterio: Criterio; orden: number }>;
  tramificaciones: ReadonlyMap<string, Tramificacion>;
  /** Criterios de intervalos que aparecen en el árbol, para detectar tramificaciones sin uso. */
  usados: Set<string>;
}

function enPaso(donde: Ubicacion, paso: Paso): Ubicacion {
  return { ...donde, camino: [...donde.camino, paso] };
}

/** Los tramos de una tramificación son enteros, contiguos y crecientes desde el mínimo, y el último es abierto. */
function problemasTramificacion(t: Tramificacion, donde: Ubicacion, ctx: Contexto): Problema[] {
  const encontrado = ctx.criterios.get(t.criterio);
  if (!encontrado) return [{ codigo: 'criterio_desconocido', donde, detalle: t.criterio }];
  const { criterio } = encontrado;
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

/** Un valor de las tablas es válido si es un número positivo. */
export const esValorValido = (valor: number): boolean => Number.isFinite(valor) && valor > 0;

/**
 * Problemas que el editor señala en la propia celda (con un fondo rojo) y no repite en la lista: valores que
 * no son positivos y tramos de velocidad mal puestos. El resto no tiene celda, y va en la lista.
 */
export const PROBLEMAS_EN_CELDA: ReadonlySet<CodigoProblema> = new Set<CodigoProblema>([
  'valor_no_valido',
  'valor_no_positivo',
  'seguridad_no_positiva',
  'tramo_no_creciente',
  'tramo_no_entero',
  'tramo_abierto_no_final',
]);

/** Un valor de las tablas es un número positivo. */
function problemasValor(valor: number, donde: Ubicacion, detalle?: string): Problema[] {
  const con = detalle === undefined ? {} : { detalle };
  if (!Number.isFinite(valor)) return [{ codigo: 'valor_no_valido', donde, ...con }];
  return esValorValido(valor) ? [] : [{ codigo: detalle === undefined ? 'valor_no_positivo' : 'seguridad_no_positiva', donde, ...con }];
}

/** Los factores de seguridad K y k' son números positivos; el detalle dice cuál (`K.lateral.pt`, `k_pantografo`). */
function problemasSeguridad(s: GrupoParametrosVia['seguridad']): Problema[] {
  const k = DIRECCIONES_K.flatMap((d) => PUNTOS_K.flatMap((p) => problemasValor(s.K[d][p], EN_LA_COLECCION, `K.${d}.${p}`)));
  return [...k, ...problemasValor(s.k_pantografo, EN_LA_COLECCION, 'k_pantografo')];
}

function problemasNodo(n: Nodo, donde: Ubicacion, ordenMinimo: number, ctx: Contexto): Problema[] {
  if (esHoja(n)) return problemasValor(n.valor, donde);
  const encontrado = ctx.criterios.get(n.criterio);
  if (!encontrado) return [{ codigo: 'criterio_desconocido', donde, detalle: n.criterio }];
  const { criterio, orden } = encontrado;
  // En cada camino, los criterios aparecen una sola vez y en el orden de la colección.
  if (orden < ordenMinimo) return [{ codigo: 'criterio_fuera_de_orden', donde, detalle: n.criterio }];
  if ((criterio.tipo === 'intervalos') !== esNodoIntervalos(n)) return [{ codigo: 'criterio_de_otro_tipo', donde, detalle: n.criterio }];
  return esNodoIntervalos(n)
    ? problemasTramos(n, donde, orden + 1, ctx)
    : problemasRamas(n as NodoLista, criterio as CriterioLista, donde, orden + 1, ctx);
}

/**
 * Las ramas de un criterio de lista reparten sus valores: cada valor en una sola rama y ninguno sin rama.
 * Cada rama cubre valores contiguos del criterio y en su orden, porque en el editor es una celda combinada.
 */
function problemasRamas(n: NodoLista, criterio: CriterioLista, donde: Ubicacion, siguiente: number, ctx: Contexto): Problema[] {
  const problemas: Problema[] = [];
  const posicion = new Map(criterio.valores.map((v, i) => [v.id, i]));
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
    if (!vistos.has(v.id)) problemas.push({ codigo: 'valor_sin_rama', donde, detalle: v.id });
  }
  return problemas;
}

/** Un subárbol por tramo de la tramificación que el parámetro declara para este criterio. */
function problemasTramos(n: NodoIntervalos, donde: Ubicacion, siguiente: number, ctx: Contexto): Problema[] {
  ctx.usados.add(n.criterio);
  const tramificacion = ctx.tramificaciones.get(n.criterio);
  if (!tramificacion) return [{ codigo: 'tramificacion_ausente', donde, detalle: n.criterio }];
  if (n.tramos.length !== tramificacion.tramos.length) {
    return [{ codigo: 'numero_de_tramos', donde, detalle: `${n.tramos.length}/${tramificacion.tramos.length}` }];
  }
  return n.tramos.flatMap((arbol, k) => problemasNodo(arbol, enPaso(donde, { criterio: n.criterio, tramo: k }), siguiente, ctx));
}

function problemasParametro(p: Parametro, criterios: Contexto['criterios']): Problema[] {
  const donde: Ubicacion = { parametro: p.id, camino: [] };
  const ctx: Contexto = { criterios, tramificaciones: new Map(), usados: new Set() };
  const problemas: Problema[] = [];
  for (const t of p.tramificaciones) {
    if (ctx.tramificaciones.has(t.criterio)) {
      problemas.push({ codigo: 'tramificacion_repetida', donde, detalle: t.criterio });
      continue;
    }
    (ctx.tramificaciones as Map<string, Tramificacion>).set(t.criterio, t);
    problemas.push(...problemasTramificacion(t, donde, ctx));
  }
  problemas.push(...problemasNodo(p.arbol, donde, 0, ctx));
  for (const criterio of ctx.tramificaciones.keys()) {
    if (!ctx.usados.has(criterio)) problemas.push({ codigo: 'tramificacion_sin_uso', donde, detalle: criterio });
  }
  return problemas;
}

export function problemasGrupo(c: GrupoParametrosVia): Problema[] {
  const problemas: Problema[] = [];
  for (const id of repetidos(c.criterios.map((x) => x.id))) problemas.push({ codigo: 'criterio_repetido', donde: EN_LA_COLECCION, detalle: id });
  for (const criterio of c.criterios) problemas.push(...problemasCriterio(criterio));
  for (const id of repetidos(c.parametros.map((p) => p.id))) problemas.push({ codigo: 'parametro_repetido', donde: EN_LA_COLECCION, detalle: id });
  for (const p of c.parametros) if (!definicionDe(p.id)) problemas.push({ codigo: 'parametro_fuera_de_catalogo', donde: EN_LA_COLECCION, detalle: p.id });
  for (const d of CATALOGO_PARAMETROS_VIA) if (!c.parametros.some((p) => p.id === d.id)) problemas.push({ codigo: 'falta_parametro', donde: EN_LA_COLECCION, detalle: d.id });
  // Con un criterio repetido vale el primero: el repetido ya es un problema, y así no se multiplican los demás.
  const criterios = new Map<string, { criterio: Criterio; orden: number }>();
  c.criterios.forEach((criterio, orden) => {
    if (!criterios.has(criterio.id)) criterios.set(criterio.id, { criterio, orden });
  });
  for (const p of c.parametros) problemas.push(...problemasParametro(p, criterios));
  problemas.push(...problemasSeguridad(c.seguridad));
  return problemas;
}

/**
 * Problemas de la colección en sí: sin grupos, o grupos sin nombre o con el mismo nombre (el nombre los
 * identifica). Los de cada grupo los da `problemasGrupo`.
 */
export function problemasColeccion(c: ColeccionParametrosVia): Problema[] {
  if (c.grupos.length === 0) return [{ codigo: 'sin_grupos', donde: EN_LA_COLECCION }];
  const nombres = c.grupos.map((g) => g.nombre.trim());
  return [
    ...nombres.flatMap((n, i): Problema[] => (n === '' ? [{ codigo: 'grupo_sin_nombre', donde: EN_LA_COLECCION, detalle: String(i + 1) }] : [])),
    ...repetidos(nombres.filter((n) => n !== '')).map((n): Problema => ({ codigo: 'grupo_repetido', donde: EN_LA_COLECCION, detalle: n })),
  ];
}
