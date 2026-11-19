// Disposición de la tabla del editor de parámetros de vía (SPEC.md, sección 6), como función pura: qué
// columnas hay, cómo se agrupan sus cabeceras y qué celdas combinadas ocupa cada valor. Las columnas son
// todas las combinaciones de valores de los criterios de lista, en el orden del catálogo (tipo de vía y,
// debajo, lado). Cada parámetro tiene una fila por tramo de su criterio de intervalos, o una sola fila.
// Un valor ocupa las celdas cuyo escenario lleva a su hoja; las contiguas se combinan en un rectángulo.
import { CRITERIOS } from './catalogo';
import {
  desdeDe,
  esHoja,
  esNodoIntervalos,
  type GrupoParametrosVia,
  type CriterioIntervalos,
  type CriterioLista,
  type Nodo,
  type Parametro,
} from './modelo';
import { dependeDe } from './edicion';
import type { Paso } from './validacion';

/** Una celda de cabecera: el valor del criterio (su nombre está en las traducciones) y cuántas columnas abarca. */
export interface CeldaCabecera {
  criterio: string;
  valor: string;
  columnas: number;
}

/** Fila de tramo de un parámetro: `desde ≤|< V ≤|< hasta`. */
export interface FilaTramo {
  desde: number;
  /** Si el inicio pertenece al tramo: en el primero siempre, en los demás si el anterior no lo incluye. */
  desdeIncluido: boolean;
  hasta: number | null;
  incluido: boolean;
}

/** Celdas combinadas de un valor: el rectángulo de filas y columnas que ocupa, y el camino de su hoja. */
export interface Rectangulo {
  fila: number;
  columna: number;
  filas: number;
  columnas: number;
  camino: readonly Paso[];
  valor: number;
}

export interface DisposicionParametro {
  parametro: Parametro;
  /** Criterio de las filas de tramos, o null si el parámetro no depende de ninguno de intervalos. */
  criterioTramos: string | null;
  tramos: readonly FilaTramo[];
  /** Número de filas: una por tramo, o una. */
  filas: number;
  rectangulos: readonly Rectangulo[];
  /** Criterios de los que depende el parámetro, para los botones de dependencia. */
  depende: ReadonlySet<string>;
  /** Por qué no se puede dibujar (un árbol mal formado o más de un criterio de intervalos), o null. */
  problema: 'mas_de_un_criterio_de_tramos' | 'arbol_no_representable' | null;
}

export interface Disposicion {
  criteriosColumnas: readonly CriterioLista[];
  criteriosTramos: readonly CriterioIntervalos[];
  /** Una fila de cabecera por criterio de lista. */
  cabeceras: readonly CeldaCabecera[][];
  /** Valores de cada columna, uno por criterio de lista. */
  columnas: readonly (readonly string[])[];
  parametros: readonly DisposicionParametro[];
}

function combinaciones(criterios: readonly CriterioLista[]): string[][] {
  return criterios.reduce<string[][]>((acc, c) => acc.flatMap((prefijo) => c.valores.map((v) => [...prefijo, v])), [[]]);
}

function cabecerasDe(criterios: readonly CriterioLista[]): CeldaCabecera[][] {
  return criterios.map((c, nivel) => {
    const repeticiones = criterios.slice(0, nivel).reduce((n, x) => n * x.valores.length, 1);
    const ancho = criterios.slice(nivel + 1).reduce((n, x) => n * x.valores.length, 1);
    return Array.from({ length: repeticiones }, () => c.valores.map((v) => ({ criterio: c.id, valor: v, columnas: ancho }))).flat();
  });
}

function filasTramo(tramos: Parametro['tramificaciones'][number]['tramos'], minimo: number): FilaTramo[] {
  return tramos.map((t, k) => ({
    desde: desdeDe(tramos, k, minimo),
    desdeIncluido: k === 0 || !tramos[k - 1]!.incluido,
    hasta: t.hasta,
    incluido: t.incluido,
  }));
}

/** La hoja a la que lleva una celda: los valores de su columna y el tramo de su fila. null si el árbol no lo permite. */
function hojaDeCelda(arbol: Nodo, columna: ReadonlyMap<string, string>, tramo: number): { camino: Paso[]; valor: number } | null {
  const camino: Paso[] = [];
  let n = arbol;
  while (!esHoja(n)) {
    if (esNodoIntervalos(n)) {
      const siguiente = n.tramos[tramo];
      if (!siguiente) return null;
      camino.push({ criterio: n.criterio, tramo });
      n = siguiente;
    } else {
      const v = columna.get(n.criterio);
      const k = n.ramas.findIndex((r) => v !== undefined && r.valores.includes(v));
      if (k === -1) return null;
      camino.push({ criterio: n.criterio, rama: k });
      n = n.ramas[k]!.arbol;
    }
  }
  return { camino, valor: n.valor };
}

/** Combina las celdas contiguas que llevan a la misma hoja: primero hacia la derecha y luego hacia abajo. */
function rectangulos(celdas: ({ camino: Paso[]; valor: number } | null)[][]): Rectangulo[] {
  const filas = celdas.length;
  const columnas = celdas[0]?.length ?? 0;
  const clave = celdas.map((fila) => fila.map((c) => (c ? JSON.stringify(c.camino) : null)));
  const cubierta = celdas.map((fila) => fila.map(() => false));
  const resultado: Rectangulo[] = [];
  for (let f = 0; f < filas; f++) {
    for (let col = 0; col < columnas; col++) {
      const k = clave[f]![col];
      if (cubierta[f]![col] || k === null || k === undefined) continue;
      let ancho = 1;
      while (col + ancho < columnas && clave[f]![col + ancho] === k && !cubierta[f]![col + ancho]) ancho++;
      let alto = 1;
      const filaIgual = (g: number) => Array.from({ length: ancho }, (_, i) => clave[g]![col + i] === k && !cubierta[g]![col + i]).every(Boolean);
      while (f + alto < filas && filaIgual(f + alto)) alto++;
      for (let g = f; g < f + alto; g++) for (let i = col; i < col + ancho; i++) cubierta[g]![i] = true;
      const celda = celdas[f]![col]!;
      resultado.push({ fila: f, columna: col, filas: alto, columnas: ancho, camino: celda.camino, valor: celda.valor });
    }
  }
  return resultado;
}

function disposicionParametro(
  p: Parametro,
  criteriosColumnas: readonly CriterioLista[],
  columnas: readonly (readonly string[])[],
  criteriosTramos: readonly CriterioIntervalos[],
): DisposicionParametro {
  const depende = new Set([...criteriosColumnas, ...criteriosTramos].map((c) => c.id).filter((id) => dependeDe(p.arbol, id)));
  const base = { parametro: p, depende };
  if (p.tramificaciones.length > 1) return { ...base, criterioTramos: null, tramos: [], filas: 1, rectangulos: [], problema: 'mas_de_un_criterio_de_tramos' };
  const tramificacion = p.tramificaciones[0];
  const criterio = tramificacion && criteriosTramos.find((c) => c.id === tramificacion.criterio);
  const tramos = tramificacion && criterio ? filasTramo(tramificacion.tramos, criterio.minimo) : [];
  const filas = Math.max(1, tramos.length);
  const celdas = Array.from({ length: filas }, (_, f) =>
    columnas.map((valores) => hojaDeCelda(p.arbol, new Map(valores.map((v, i) => [criteriosColumnas[i]!.id, v])), f)),
  );
  const representable = celdas.every((fila) => fila.every((c) => c !== null));
  return {
    ...base,
    criterioTramos: tramificacion?.criterio ?? null,
    tramos,
    filas,
    rectangulos: representable ? rectangulos(celdas) : [],
    problema: representable ? null : 'arbol_no_representable',
  };
}

const CRITERIOS_COLUMNAS = CRITERIOS.filter((x): x is CriterioLista => x.tipo === 'lista');
const CRITERIOS_TRAMOS = CRITERIOS.filter((x): x is CriterioIntervalos => x.tipo === 'intervalos');

export function disposicion(c: GrupoParametrosVia): Disposicion {
  const criteriosColumnas = CRITERIOS_COLUMNAS;
  const criteriosTramos = CRITERIOS_TRAMOS;
  const columnas = combinaciones(criteriosColumnas);
  return {
    criteriosColumnas,
    criteriosTramos,
    cabeceras: cabecerasDe(criteriosColumnas),
    columnas,
    parametros: c.parametros.map((p) => disposicionParametro(p, criteriosColumnas, columnas, criteriosTramos)),
  };
}
