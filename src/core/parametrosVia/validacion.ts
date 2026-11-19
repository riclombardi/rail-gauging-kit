// Problemas de una colección de parámetros de vía. Una colección sin problemas se puede consultar sin
// sorpresas: cada parámetro da un valor para cualquier escenario dentro de los rangos declarados. Los
// problemas son códigos con su ubicación, y los traduce la interfaz.
import {
  desdeDe,
  esHoja,
  esNodoIntervalos,
  type ColeccionParametrosVia,
  type Criterio,
  type CriterioIntervalos,
  type CriterioLista,
  type Nodo,
  type NodoIntervalos,
  type NodoLista,
} from './modelo';

/** Dónde está un problema: el parámetro y el camino dentro de su árbol (rama o tramo de cada criterio). */
export type Paso = { criterio: string; rama: number } | { criterio: string; tramo: number };

export interface Ubicacion {
  parametro?: string;
  camino: readonly Paso[];
}

export type CodigoProblema =
  | 'nombre_vacio'
  | 'criterio_repetido'
  | 'criterio_sin_valores'
  | 'valor_de_lista_repetido'
  | 'minimo_no_valido'
  | 'parametro_repetido'
  | 'criterio_desconocido'
  | 'criterio_fuera_de_orden'
  | 'criterio_de_otro_tipo'
  | 'rama_vacia'
  | 'valor_desconocido'
  | 'valor_en_varias_ramas'
  | 'valor_sin_rama'
  | 'sin_tramos'
  | 'tramo_no_creciente'
  | 'tramo_abierto_no_final'
  | 'valor_no_valido';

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

/** Todo lo que necesita la revisión de un árbol: los criterios por identificador y su posición en la colección. */
interface Contexto {
  criterios: ReadonlyMap<string, { criterio: Criterio; orden: number }>;
}

function problemasNodo(n: Nodo, donde: Ubicacion, ordenMinimo: number, ctx: Contexto): Problema[] {
  if (esHoja(n)) return Number.isFinite(n.valor) ? [] : [{ codigo: 'valor_no_valido', donde }];
  const encontrado = ctx.criterios.get(n.criterio);
  if (!encontrado) return [{ codigo: 'criterio_desconocido', donde, detalle: n.criterio }];
  const { criterio, orden } = encontrado;
  // En cada camino, los criterios aparecen una sola vez y en el orden de la colección.
  if (orden < ordenMinimo) return [{ codigo: 'criterio_fuera_de_orden', donde, detalle: n.criterio }];
  const esperaTramos = criterio.tipo === 'intervalos';
  if (esperaTramos !== esNodoIntervalos(n)) return [{ codigo: 'criterio_de_otro_tipo', donde, detalle: n.criterio }];
  return esNodoIntervalos(n)
    ? problemasTramos(n, criterio as CriterioIntervalos, donde, orden + 1, ctx)
    : problemasRamas(n as NodoLista, criterio as CriterioLista, donde, orden + 1, ctx);
}

/** Las ramas de un criterio de lista reparten sus valores: cada valor en una sola rama, y ninguno sin rama. */
function problemasRamas(n: NodoLista, criterio: CriterioLista, donde: Ubicacion, siguiente: number, ctx: Contexto): Problema[] {
  const problemas: Problema[] = [];
  const conocidos = new Set(criterio.valores.map((v) => v.id));
  const vistos = new Set<string>();
  n.ramas.forEach((rama, k) => {
    const enRama: Ubicacion = { ...donde, camino: [...donde.camino, { criterio: n.criterio, rama: k }] };
    if (rama.valores.length === 0) problemas.push({ codigo: 'rama_vacia', donde: enRama });
    for (const v of rama.valores) {
      if (!conocidos.has(v)) problemas.push({ codigo: 'valor_desconocido', donde: enRama, detalle: v });
      else if (vistos.has(v)) problemas.push({ codigo: 'valor_en_varias_ramas', donde: enRama, detalle: v });
      vistos.add(v);
    }
    problemas.push(...problemasNodo(rama.arbol, enRama, siguiente, ctx));
  });
  for (const v of criterio.valores) {
    if (!vistos.has(v.id)) problemas.push({ codigo: 'valor_sin_rama', donde, detalle: v.id });
  }
  return problemas;
}

/** Los tramos son contiguos y crecientes desde el mínimo del criterio; solo el último puede quedar abierto. */
function problemasTramos(n: NodoIntervalos, criterio: CriterioIntervalos, donde: Ubicacion, siguiente: number, ctx: Contexto): Problema[] {
  if (n.tramos.length === 0) return [{ codigo: 'sin_tramos', donde, detalle: n.criterio }];
  return n.tramos.flatMap((t, k) => {
    const enTramo: Ubicacion = { ...donde, camino: [...donde.camino, { criterio: n.criterio, tramo: k }] };
    const problemas: Problema[] = [];
    if (t.hasta === null) {
      if (k !== n.tramos.length - 1) problemas.push({ codigo: 'tramo_abierto_no_final', donde: enTramo });
    } else if (!Number.isFinite(t.hasta) || !(t.hasta > desdeDe(n.tramos, k, criterio.minimo))) {
      problemas.push({ codigo: 'tramo_no_creciente', donde: enTramo, detalle: String(t.hasta) });
    }
    return [...problemas, ...problemasNodo(t.arbol, enTramo, siguiente, ctx)];
  });
}

export function problemasColeccion(c: ColeccionParametrosVia): Problema[] {
  const problemas: Problema[] = [];
  if (c.nombre.trim() === '') problemas.push({ codigo: 'nombre_vacio', donde: EN_LA_COLECCION });
  for (const id of repetidos(c.criterios.map((x) => x.id))) problemas.push({ codigo: 'criterio_repetido', donde: EN_LA_COLECCION, detalle: id });
  for (const criterio of c.criterios) problemas.push(...problemasCriterio(criterio));
  for (const id of repetidos(c.parametros.map((p) => p.id))) problemas.push({ codigo: 'parametro_repetido', donde: EN_LA_COLECCION, detalle: id });
  // Con un criterio repetido vale el primero: el repetido ya es un problema, y así no se multiplican los demás.
  const criterios = new Map<string, { criterio: Criterio; orden: number }>();
  c.criterios.forEach((criterio, orden) => {
    if (!criterios.has(criterio.id)) criterios.set(criterio.id, { criterio, orden });
  });
  const ctx: Contexto = { criterios };
  for (const p of c.parametros) problemas.push(...problemasNodo(p.arbol, { parametro: p.id, camino: [] }, 0, ctx));
  return problemas;
}
