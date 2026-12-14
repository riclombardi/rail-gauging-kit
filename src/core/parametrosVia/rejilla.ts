// Layout of the table of the track parameter editor (SPEC.md, section 6), as a pure function: which columns there are, how their headers are grouped
// and which merged cells each value occupies. The columns are all the combinations of values of the list criteria, in catalogue order (track type
// and, below, side). Each parameter has one row per segment of its interval criterion, or a single row. A value occupies the cells whose scenario
// leads to its leaf; contiguous ones are merged into a rectangle.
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

/** A header cell: the value of the criterion (its name is in the translations) and how many columns it spans. */
export interface CeldaCabecera {
  criterio: string;
  valor: string;
  columnas: number;
}

/** Segment row of a parameter: `from ≤|< V ≤|< to`. */
export interface FilaTramo {
  desde: number;
  /** Whether the start belongs to the segment: always in the first one, in the others if the previous one does not include it. */
  desdeIncluido: boolean;
  hasta: number | null;
  incluido: boolean;
}

/** Merged cells of a value: the rectangle of rows and columns it occupies, and the path of its leaf. */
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
  /** Criterion of the segment rows, or null if the parameter does not depend on any interval one. */
  criterioTramos: string | null;
  tramos: readonly FilaTramo[];
  /** Number of rows: one per segment, or one. */
  filas: number;
  rectangulos: readonly Rectangulo[];
  /** Criteria the parameter depends on. */
  depende: ReadonlySet<string>;
  /** Why it cannot be drawn (a malformed tree or more than one interval criterion), or null. */
  problema: 'mas_de_un_criterio_de_tramos' | 'arbol_no_representable' | null;
}

export interface Disposicion {
  criteriosColumnas: readonly CriterioLista[];
  criteriosTramos: readonly CriterioIntervalos[];
  /** One header row per list criterion. */
  cabeceras: readonly CeldaCabecera[][];
  /** Values of each column, one per list criterion. */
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

/** The leaf a cell leads to: the values of its column and the segment of its row. null if the tree does not allow it. */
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

/** Merges contiguous cells that lead to the same leaf: first to the right and then downwards. */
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
