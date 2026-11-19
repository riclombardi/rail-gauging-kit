// Ediciones de una colección de parámetros de vía (SPEC.md, sección 6). Cada una devuelve una colección
// nueva sin tocar la anterior, así el historial de deshacer solo guarda colecciones, y nunca deja una
// forma imposible: las ramas siguen siendo contiguas y en orden, y cada nodo de un criterio de intervalos
// sigue teniendo un subárbol por tramo de su parámetro. Los valores sí pueden quedar a medio escribir.
// Los errores son códigos, que traduce la interfaz. Adaptado de las ediciones de normativa de alineaciones-planta.
import {
  desdeDe,
  esHoja,
  esNodoIntervalos,
  esNodoLista,
  type ColeccionParametrosVia,
  type Criterio,
  type CriterioIntervalos,
  type CriterioLista,
  type LimiteTramo,
  type Nodo,
  type NodoLista,
  type Parametro,
  type Rama,
} from './modelo';
import type { Paso } from './validacion';

export type CodigoEdicion =
  | 'parametro_desconocido'
  | 'camino_no_valido'
  | 'no_es_valor'
  | 'valor_no_valido'
  | 'criterio_desconocido'
  | 'ya_depende'
  | 'no_depende'
  | 'rama_de_un_valor'
  | 'sin_rama_siguiente'
  | 'tramo_inexistente'
  | 'tramo_unico'
  | 'hasta_no_valido'
  | 'identificador_vacio'
  | 'identificador_repetido';

export class ErrorEdicion extends Error {
  constructor(
    readonly codigo: CodigoEdicion,
    readonly detalle?: string,
  ) {
    super(detalle === undefined ? codigo : `${codigo}: ${detalle}`);
  }
}

/** Salto de un tramo nuevo cuando se divide el último tramo abierto. */
const SALTO_TRAMO_ABIERTO = 50;

const copia = <T>(x: T): T => structuredClone(x);

// --- Acceso por camino ---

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

/** El nodo al que lleva un camino desde la raíz del árbol. */
export function nodoEn(arbol: Nodo, camino: readonly Paso[]): Nodo {
  return camino.reduce(hijo, arbol);
}

/** Un árbol igual con el nodo al que lleva el camino sustituido por `cambio(nodo)`. */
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

function parametroDe(c: ColeccionParametrosVia, id: string): Parametro {
  const p = c.parametros.find((x) => x.id === id);
  if (!p) throw new ErrorEdicion('parametro_desconocido', id);
  return p;
}

function conParametro(c: ColeccionParametrosVia, id: string, cambio: (p: Parametro) => Parametro): ColeccionParametrosVia {
  parametroDe(c, id);
  return { ...c, parametros: c.parametros.map((p) => (p.id === id ? cambio(p) : p)) };
}

function criterioDe(c: ColeccionParametrosVia, id: string): { criterio: Criterio; orden: number } {
  const orden = c.criterios.findIndex((x) => x.id === id);
  if (orden === -1) throw new ErrorEdicion('criterio_desconocido', id);
  return { criterio: c.criterios[orden]!, orden };
}

/** Aplica `cambio` a cada nodo del árbol, de las hojas hacia la raíz. */
function transformar(n: Nodo, cambio: (n: Nodo) => Nodo): Nodo {
  if (esHoja(n)) return cambio(n);
  if (esNodoLista(n)) return cambio({ ...n, ramas: n.ramas.map((r) => ({ ...r, arbol: transformar(r.arbol, cambio) })) });
  return cambio({ ...n, tramos: n.tramos.map((t) => transformar(t, cambio)) });
}

/** ¿Aparece el criterio en algún nodo del árbol? */
export function dependeDe(arbol: Nodo, criterio: string): boolean {
  if (esHoja(arbol)) return false;
  if (arbol.criterio === criterio) return true;
  return esNodoLista(arbol) ? arbol.ramas.some((r) => dependeDe(r.arbol, criterio)) : arbol.tramos.some((t) => dependeDe(t, criterio));
}

// --- Valores ---

/** Escribe el valor de la hoja a la que lleva el camino. */
export function escribirValor(c: ColeccionParametrosVia, id: string, camino: readonly Paso[], valor: number): ColeccionParametrosVia {
  if (!Number.isFinite(valor)) throw new ErrorEdicion('valor_no_valido');
  return conParametro(c, id, (p) => ({
    ...p,
    arbol: conNodoEn(p.arbol, camino, (n) => {
      if (!esHoja(n)) throw new ErrorEdicion('no_es_valor');
      return { valor };
    }),
  }));
}

// --- Dependencias ---

/** Nodo del criterio con una rama por valor (o un subárbol por tramo), todos con una copia de `n`. */
function envolver(n: Nodo, criterio: Criterio, tramos: readonly LimiteTramo[]): Nodo {
  if (criterio.tipo === 'lista') return { criterio: criterio.id, ramas: criterio.valores.map((v) => ({ valores: [v.id], arbol: copia(n) })) };
  return { criterio: criterio.id, tramos: tramos.map(() => copia(n)) };
}

/**
 * Hace que el parámetro dependa del criterio, con el mismo valor en todas sus celdas: en un criterio de
 * lista, una rama por valor; en uno de intervalos, los tramos que ya tuviera el parámetro o, si no tenía,
 * un único tramo abierto desde el mínimo. El nodo nuevo se coloca en el lugar que le toca según el orden
 * de los criterios de la colección.
 */
export function activarDependencia(c: ColeccionParametrosVia, id: string, criterioId: string): ColeccionParametrosVia {
  const { criterio, orden } = criterioDe(c, criterioId);
  const posicion = new Map(c.criterios.map((x, i) => [x.id, i]));
  return conParametro(c, id, (p) => {
    if (dependeDe(p.arbol, criterioId)) throw new ErrorEdicion('ya_depende', criterioId);
    const existente = p.tramificaciones.find((t) => t.criterio === criterioId);
    const tramos = existente?.tramos ?? [{ hasta: null, incluido: true }];
    const insertar = (n: Nodo): Nodo => {
      if (esHoja(n) || (posicion.get(n.criterio) ?? Infinity) > orden) return envolver(n, criterio, tramos);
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

function hijos(n: Nodo): Nodo[] {
  if (esHoja(n)) return [];
  return esNodoLista(n) ? n.ramas.map((r) => r.arbol) : n.tramos;
}

/**
 * ¿Se perderían valores al quitar la dependencia? Sí, si en algún nodo del criterio sus subárboles no son
 * todos iguales: al quitarla se conserva el primero (la primera rama o el primer tramo).
 */
export function quitarDependenciaPierdeValores(c: ColeccionParametrosVia, id: string, criterioId: string): boolean {
  const p = parametroDe(c, id);
  let pierde = false;
  transformar(p.arbol, (n) => {
    if (!esHoja(n) && n.criterio === criterioId) {
      const [primero, ...resto] = hijos(n).map((h) => JSON.stringify(h));
      pierde ||= resto.some((h) => h !== primero);
    }
    return n;
  });
  return pierde;
}

/** Quita la dependencia del criterio conservando, en cada nodo suyo, el primer subárbol. */
export function quitarDependencia(c: ColeccionParametrosVia, id: string, criterioId: string): ColeccionParametrosVia {
  criterioDe(c, criterioId);
  return conParametro(c, id, (p) => {
    if (!dependeDe(p.arbol, criterioId)) throw new ErrorEdicion('no_depende', criterioId);
    const arbol = transformar(p.arbol, (n) => (!esHoja(n) && n.criterio === criterioId ? primerHijo(n) : n));
    return { ...p, arbol, tramificaciones: p.tramificaciones.filter((t) => t.criterio !== criterioId) };
  });
}

// --- Celdas de los criterios de lista ---

function nodoListaEn(p: Parametro, camino: readonly Paso[]): NodoLista {
  const n = nodoEn(p.arbol, camino);
  if (!esNodoLista(n)) throw new ErrorEdicion('camino_no_valido');
  return n;
}

/** Ramas ordenadas por la posición de su primer valor en el criterio, como se ven de izquierda a derecha. */
function ordenadas(ramas: readonly Rama[], criterio: CriterioLista): Rama[] {
  const posicion = new Map(criterio.valores.map((v, i) => [v.id, i]));
  const de = (r: Rama) => posicion.get(r.valores[0] ?? '') ?? Infinity;
  return [...ramas].sort((a, b) => de(a) - de(b));
}

/** Separa una celda combinada: la rama `k` del nodo del camino pasa a ser una rama por valor, con el mismo valor. */
export function separarRama(c: ColeccionParametrosVia, id: string, caminoNodo: readonly Paso[], k: number): ColeccionParametrosVia {
  return conParametro(c, id, (p) => {
    const nodo = nodoListaEn(p, caminoNodo);
    const rama = nodo.ramas[k];
    if (!rama) throw new ErrorEdicion('camino_no_valido');
    if (rama.valores.length < 2) throw new ErrorEdicion('rama_de_un_valor');
    const separadas = rama.valores.map((v) => ({ valores: [v], arbol: copia(rama.arbol) }));
    const criterio = criterioDe(c, nodo.criterio).criterio as CriterioLista;
    const ramas = ordenadas([...nodo.ramas.filter((_, i) => i !== k), ...separadas], criterio);
    return { ...p, arbol: conNodoEn(p.arbol, caminoNodo, () => ({ ...nodo, ramas })) };
  });
}

/** Une una celda con la que tiene a la derecha en el mismo criterio. Se conserva el valor de la de la izquierda. */
export function unirRamaConSiguiente(c: ColeccionParametrosVia, id: string, caminoNodo: readonly Paso[], k: number): ColeccionParametrosVia {
  return conParametro(c, id, (p) => {
    const nodo = nodoListaEn(p, caminoNodo);
    const rama = nodo.ramas[k];
    if (!rama) throw new ErrorEdicion('camino_no_valido');
    const criterio = criterioDe(c, nodo.criterio).criterio as CriterioLista;
    const ultimo = criterio.valores.findIndex((v) => v.id === rama.valores.at(-1));
    const siguienteValor = criterio.valores[ultimo + 1]?.id;
    const j = nodo.ramas.findIndex((r) => r.valores[0] === siguienteValor);
    if (siguienteValor === undefined || j === -1) throw new ErrorEdicion('sin_rama_siguiente');
    const unida: Rama = { valores: [...rama.valores, ...nodo.ramas[j]!.valores], arbol: rama.arbol };
    const ramas = ordenadas([...nodo.ramas.filter((_, i) => i !== k && i !== j), unida], criterio);
    return { ...p, arbol: conNodoEn(p.arbol, caminoNodo, () => ({ ...nodo, ramas })) };
  });
}

/** ¿Tiene la rama `k` del nodo una rama a su derecha con la que unirse? */
export function puedeUnirConSiguiente(c: ColeccionParametrosVia, nodo: NodoLista, k: number): boolean {
  const criterio = c.criterios.find((x) => x.id === nodo.criterio);
  const rama = nodo.ramas[k];
  if (!rama || criterio?.tipo !== 'lista') return false;
  const ultimo = criterio.valores.findIndex((v) => v.id === rama.valores.at(-1));
  const siguiente = criterio.valores[ultimo + 1]?.id;
  return siguiente !== undefined && nodo.ramas.some((r) => r.valores[0] === siguiente);
}

// --- Tramos de un criterio de intervalos ---

function tramosDe(p: Parametro, criterioId: string): LimiteTramo[] {
  const t = p.tramificaciones.find((x) => x.criterio === criterioId);
  if (!t) throw new ErrorEdicion('no_depende', criterioId);
  return t.tramos;
}

/** El parámetro con otros tramos para el criterio y `cambioNodo` aplicado a la lista de subárboles de cada nodo suyo. */
function conTramos(p: Parametro, criterioId: string, tramos: LimiteTramo[], cambioNodo: (subarboles: Nodo[]) => Nodo[]): Parametro {
  const arbol = transformar(p.arbol, (n) => (esNodoIntervalos(n) && n.criterio === criterioId ? { ...n, tramos: cambioNodo(n.tramos) } : n));
  return { ...p, arbol, tramificaciones: p.tramificaciones.map((t) => (t.criterio === criterioId ? { ...t, tramos } : t)) };
}

function minimoDe(c: ColeccionParametrosVia, criterioId: string): number {
  return (criterioDe(c, criterioId).criterio as CriterioIntervalos).minimo;
}

/** Punto donde se divide un tramo: su punto medio, redondeado a entero si el tramo es ancho; si es el último abierto, 50 por encima de su inicio. */
function puntoDeDivision(desde: number, hasta: number | null): number {
  if (hasta === null) return desde + SALTO_TRAMO_ABIERTO;
  const medio = (desde + hasta) / 2;
  return hasta - desde >= 2 ? Math.round(medio) : medio;
}

/** Divide el tramo `k` en dos con el mismo valor. El extremo nuevo pertenece al primero de los dos. */
export function dividirTramo(c: ColeccionParametrosVia, id: string, criterioId: string, k: number): ColeccionParametrosVia {
  const minimo = minimoDe(c, criterioId);
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    const tramo = tramos[k];
    if (!tramo) throw new ErrorEdicion('tramo_inexistente');
    const corte = { hasta: puntoDeDivision(desdeDe(tramos, k, minimo), tramo.hasta), incluido: true };
    const nuevos = [...tramos.slice(0, k), corte, ...tramos.slice(k)];
    return conTramos(p, criterioId, nuevos, (s) => [...s.slice(0, k + 1), copia(s[k]!), ...s.slice(k + 1)]);
  });
}

/** Une el tramo `k` con el anterior. El tramo unido acaba donde acababa el `k` y conserva el valor del anterior. */
export function unirTramoConAnterior(c: ColeccionParametrosVia, id: string, criterioId: string, k: number): ColeccionParametrosVia {
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    if (k === 0) throw new ErrorEdicion('tramo_unico');
    const nuevos = tramos.filter((_, i) => i !== k - 1);
    return conTramos(p, criterioId, nuevos, (s) => s.filter((_, i) => i !== k));
  });
}

/**
 * Cambia el final del tramo `k`; el inicio del siguiente lo sigue solo. Debe quedar por encima del
 * inicio del tramo y por debajo del final del siguiente. Solo el último puede quedar abierto (null).
 */
export function cambiarHasta(c: ColeccionParametrosVia, id: string, criterioId: string, k: number, hasta: number | null): ColeccionParametrosVia {
  const minimo = minimoDe(c, criterioId);
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    const ultimo = k === tramos.length - 1;
    if (hasta === null) {
      if (!ultimo) throw new ErrorEdicion('hasta_no_valido', 'abierto');
    } else {
      const desde = desdeDe(tramos, k, minimo);
      const siguiente = tramos[k + 1]?.hasta;
      if (!Number.isFinite(hasta) || hasta <= desde) throw new ErrorEdicion('hasta_no_valido', `>${desde}`);
      if (siguiente !== undefined && siguiente !== null && hasta >= siguiente) throw new ErrorEdicion('hasta_no_valido', `<${siguiente}`);
    }
    return conTramos(p, criterioId, tramos.map((t, i) => (i === k ? { ...t, hasta } : t)), (s) => s);
  });
}

/** Decide a qué tramo pertenece el valor que coincide con el final: a éste si `incluido`, al siguiente si no. */
export function cambiarIncluido(c: ColeccionParametrosVia, id: string, criterioId: string, k: number, incluido: boolean): ColeccionParametrosVia {
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    return conTramos(p, criterioId, tramos.map((t, i) => (i === k ? { ...t, incluido } : t)), (s) => s);
  });
}

// --- Parámetros ---

function identificadorLibre(c: ColeccionParametrosVia, base: string): string {
  const usados = new Set(c.parametros.map((p) => p.id));
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) if (!usados.has(`${base}_${n}`)) return `${base}_${n}`;
}

/** Añade en la posición dada un parámetro nuevo sin dependencias, con valor 0 y un identificador libre. */
export function anadirParametro(c: ColeccionParametrosVia, posicion: number): ColeccionParametrosVia {
  const id = identificadorLibre(c, 'nuevo');
  const nuevo: Parametro = { id, nombre: '', unidad: '', tramificaciones: [], arbol: { valor: 0 } };
  const parametros = [...c.parametros];
  parametros.splice(Math.max(0, Math.min(posicion, parametros.length)), 0, nuevo);
  return { ...c, parametros };
}

export function eliminarParametro(c: ColeccionParametrosVia, id: string): ColeccionParametrosVia {
  parametroDe(c, id);
  return { ...c, parametros: c.parametros.filter((p) => p.id !== id) };
}

export function cambiarIdentificador(c: ColeccionParametrosVia, id: string, nuevo: string): ColeccionParametrosVia {
  const limpio = nuevo.trim();
  if (limpio === '') throw new ErrorEdicion('identificador_vacio');
  if (limpio !== id && c.parametros.some((p) => p.id === limpio)) throw new ErrorEdicion('identificador_repetido', limpio);
  return conParametro(c, id, (p) => ({ ...p, id: limpio }));
}

export function cambiarNombreParametro(c: ColeccionParametrosVia, id: string, nombre: string): ColeccionParametrosVia {
  return conParametro(c, id, (p) => ({ ...p, nombre }));
}

export function cambiarUnidad(c: ColeccionParametrosVia, id: string, unidad: string): ColeccionParametrosVia {
  return conParametro(c, id, (p) => ({ ...p, unidad }));
}

export function cambiarNombreColeccion(c: ColeccionParametrosVia, nombre: string): ColeccionParametrosVia {
  return { ...c, nombre };
}

/** Colección nueva con los mismos criterios que otra y un único parámetro, para empezar a escribir. */
export function coleccionNueva(base: ColeccionParametrosVia): ColeccionParametrosVia {
  return anadirParametro({ version_esquema: base.version_esquema, nombre: '', criterios: copia(base.criterios), parametros: [] }, 0);
}
