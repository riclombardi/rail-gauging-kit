// Ediciones de una colección de parámetros de vía (SPEC.md, sección 6). Cada una devuelve una colección
// nueva sin tocar la anterior, así el historial de deshacer solo guarda colecciones, y nunca deja una
// forma imposible: las ramas siguen siendo contiguas y en orden, y cada nodo de un criterio de intervalos
// sigue teniendo un subárbol por tramo de su parámetro. Los valores sí pueden quedar a medio escribir.
// Los errores son códigos, que traduce la interfaz. Adaptado de las ediciones de normativa de alineaciones-planta.
import { CATALOGO_PARAMETROS_VIA } from './catalogo';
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

/** Salto de un tramo nuevo cuando se divide el último tramo, que es abierto. */
const SALTO_TRAMO_ABIERTO = 50;

/**
 * Corte de los dos tramos con los que empieza un parámetro al depender de un criterio de intervalos:
 * del mínimo a 80 y de 80 en adelante. Es solo una propuesta para editar, no un valor normativo; si el
 * mínimo del criterio no queda por debajo, el corte se pone 50 por encima del mínimo.
 */
const CORTE_INICIAL = 80;

function tramosIniciales(minimo: number): LimiteTramo[] {
  const corte = CORTE_INICIAL > minimo ? CORTE_INICIAL : minimo + SALTO_TRAMO_ABIERTO;
  return [{ hasta: corte, incluido: true }, { hasta: null, incluido: true }];
}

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

function parametroDe(c: GrupoParametrosVia, id: string): Parametro {
  const p = c.parametros.find((x) => x.id === id);
  if (!p) throw new ErrorEdicion('parametro_desconocido', id);
  return p;
}

function conParametro(c: GrupoParametrosVia, id: string, cambio: (p: Parametro) => Parametro): GrupoParametrosVia {
  parametroDe(c, id);
  return { ...c, parametros: c.parametros.map((p) => (p.id === id ? cambio(p) : p)) };
}

function criterioDe(c: GrupoParametrosVia, id: string): { criterio: Criterio; orden: number } {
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
/** Los valores de las tablas son números positivos: falla con un código si no lo es. */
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

// --- Dependencias ---

/** Nodo del criterio con una rama por valor (o un subárbol por tramo), todos con una copia de `n`. */
function envolver(n: Nodo, criterio: Criterio, tramos: readonly LimiteTramo[]): Nodo {
  if (criterio.tipo === 'lista') return { criterio: criterio.id, ramas: criterio.valores.map((v) => ({ valores: [v.id], arbol: copia(n) })) };
  return { criterio: criterio.id, tramos: tramos.map(() => copia(n)) };
}

/**
 * Hace que el parámetro dependa del criterio, con el mismo valor en todas sus celdas: en un criterio de
 * lista, una rama por valor; en uno de intervalos, los tramos que ya tuviera el parámetro o, si no tenía,
 * dos tramos (del mínimo a 80 y de 80 en adelante). El nodo nuevo se coloca en el lugar que le toca según
 * el orden de los criterios de la colección.
 */
export function activarDependencia(c: GrupoParametrosVia, id: string, criterioId: string): GrupoParametrosVia {
  const { criterio, orden } = criterioDe(c, criterioId);
  const posicion = new Map(c.criterios.map((x, i) => [x.id, i]));
  return conParametro(c, id, (p) => {
    if (dependeDe(p.arbol, criterioId)) throw new ErrorEdicion('ya_depende', criterioId);
    const existente = p.tramificaciones.find((t) => t.criterio === criterioId);
    const tramos = existente?.tramos ?? (criterio.tipo === 'intervalos' ? tramosIniciales(criterio.minimo) : []);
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
export function quitarDependenciaPierdeValores(c: GrupoParametrosVia, id: string, criterioId: string): boolean {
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
export function quitarDependencia(c: GrupoParametrosVia, id: string, criterioId: string): GrupoParametrosVia {
  criterioDe(c, criterioId);
  return conParametro(c, id, (p) => {
    if (!dependeDe(p.arbol, criterioId)) throw new ErrorEdicion('no_depende', criterioId);
    const arbol = transformar(p.arbol, (n) => (!esHoja(n) && n.criterio === criterioId ? primerHijo(n) : n));
    return { ...p, arbol, tramificaciones: p.tramificaciones.filter((t) => t.criterio !== criterioId) };
  });
}

// --- Simplificación ---

/**
 * Quita las dependencias que han dejado de distinguir algo, para que los botones de dependencia sigan
 * siendo coherentes con las celdas: un nodo de lista con una sola rama (que cubre todos sus valores) se
 * sustituye por su subárbol, y un criterio de intervalos con un único tramo (que, al ser el último, es
 * abierto desde el mínimo) se quita con sus tramos.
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
export function separarRama(c: GrupoParametrosVia, id: string, caminoNodo: readonly Paso[], k: number): GrupoParametrosVia {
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

/**
 * Une una celda con la que tiene a la derecha en el mismo criterio. Se conserva el valor de la de la
 * izquierda. Si con ello el criterio deja de distinguir algo, la dependencia desaparece (`simplificar`).
 */
export function unirRamaConSiguiente(c: GrupoParametrosVia, id: string, caminoNodo: readonly Paso[], k: number): GrupoParametrosVia {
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
    return simplificar({ ...p, arbol: conNodoEn(p.arbol, caminoNodo, () => ({ ...nodo, ramas })) });
  });
}

/** ¿Tiene la rama `k` del nodo una rama a su derecha con la que unirse? */
export function puedeUnirConSiguiente(c: GrupoParametrosVia, nodo: NodoLista, k: number): boolean {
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

function minimoDe(c: GrupoParametrosVia, criterioId: string): number {
  return (criterioDe(c, criterioId).criterio as CriterioIntervalos).minimo;
}

/** Punto donde se divide un tramo: su punto medio redondeado a entero; si es el último abierto, 50 por encima de su inicio. */
function puntoDeDivision(desde: number, hasta: number | null): number {
  if (hasta === null) return desde + SALTO_TRAMO_ABIERTO;
  const punto = Math.round((desde + hasta) / 2);
  if (punto <= desde || punto >= hasta) throw new ErrorEdicion('tramo_demasiado_corto');
  return punto;
}

/** Divide el tramo `k` en dos con el mismo valor. El extremo nuevo pertenece al primero de los dos. */
export function dividirTramo(c: GrupoParametrosVia, id: string, criterioId: string, k: number): GrupoParametrosVia {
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

/**
 * Une el tramo `k` con el anterior. El tramo unido acaba donde acababa el `k` y conserva el valor del
 * anterior. Si queda un único tramo, la dependencia desaparece (`simplificar`).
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
 * Cambia el final del tramo `k`; el inicio del siguiente lo sigue solo. Debe ser un entero por encima
 * del inicio del tramo y, si el siguiente tiene final, por debajo de él. El último tramo es siempre
 * abierto y su final no se cambia.
 */
export function cambiarHasta(c: GrupoParametrosVia, id: string, criterioId: string, k: number, hasta: number): GrupoParametrosVia {
  const minimo = minimoDe(c, criterioId);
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

/** Decide a qué tramo pertenece el valor que coincide con el final: a éste si `incluido`, al siguiente si no. */
export function cambiarIncluido(c: GrupoParametrosVia, id: string, criterioId: string, k: number, incluido: boolean): GrupoParametrosVia {
  return conParametro(c, id, (p) => {
    const tramos = tramosDe(p, criterioId);
    if (!tramos[k]) throw new ErrorEdicion('tramo_inexistente');
    return conTramos(p, criterioId, tramos.map((t, i) => (i === k ? { ...t, incluido } : t)), (s) => s);
  });
}

// --- Colección ---

export function cambiarDescripcion(c: GrupoParametrosVia, descripcion: string): GrupoParametrosVia {
  return { ...c, descripcion };
}

/** Grupo nuevo con los mismos criterios que otro y todos los parámetros del catálogo, sin dependencias y a 0. */
export function grupoNuevo(base: GrupoParametrosVia, nombre: string): GrupoParametrosVia {
  const parametros = CATALOGO_PARAMETROS_VIA.map((d): Parametro => ({ id: d.id, tramificaciones: [], arbol: { valor: 0 } }));
  return { nombre, descripcion: '', criterios: copia(base.criterios), parametros, seguridad: seguridadNula() };
}

// --- Factores de seguridad ---

/** Escribe K para una dirección y un punto del contorno. */
export function escribirK(c: GrupoParametrosVia, direccion: DireccionK, punto: PuntoK, valor: number): GrupoParametrosVia {
  exigirPositivo(valor);
  const { K } = c.seguridad;
  return { ...c, seguridad: { ...c.seguridad, K: { ...K, [direccion]: { ...K[direccion], [punto]: valor } } } };
}

/** Escribe k', el factor de seguridad del gálibo del pantógrafo. */
export function escribirKPantografo(c: GrupoParametrosVia, valor: number): GrupoParametrosVia {
  exigirPositivo(valor);
  return { ...c, seguridad: { ...c.seguridad, k_pantografo: valor } };
}
