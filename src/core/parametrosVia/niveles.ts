// Value levels of a track parameter according to the track type (SPEC.md, section 6): one value for the six cells, two (ballast and no ballast) or
// three (ballast in poor condition, ballast in good condition and no ballast). It is the way the editor lets the user change how values are
// distributed among track types; each level is a shape of the tree (without a track type node, or with two or three branches), so the file needs
// nothing else. Pure functions that compose the edits of `edicion.ts`.
import { criterioDe } from './catalogo';
import { activarDependencia, dependeDe, quitarDependencia, separarRama, unirRamaConSiguiente } from './edicion';
import { esHoja, esNodoLista, type CriterioLista, type GrupoParametrosVia, type Parametro } from './modelo';
import { disposicion } from './rejilla';

export const NIVELES_TIPO_VIA = [1, 2, 3] as const;
export type NivelTipoVia = (typeof NIVELES_TIPO_VIA)[number];

const TIPO_VIA = 'tipo_via';
const LADO = 'lado';

/**
 * The level of a parameter: 1 if it does not depend on the track type, 2 if it has one branch for ballast (poor and good condition together) and
 * another for no ballast, and 3 if it has one per type. null if the tree has another shape (the validator allows, for example, joining good condition
 * with no ballast, but the editor does not produce it).
 */
export function nivelTipoVia(p: Parametro): NivelTipoVia | null {
  const raiz = p.arbol;
  if (esHoja(raiz) || raiz.criterio !== TIPO_VIA) return 1;
  if (!esNodoLista(raiz)) return null;
  if (raiz.ramas.length === 3) return 3;
  return raiz.ramas.length === 2 && raiz.ramas[0]!.valores.length === 2 ? 2 : null;
}

/** The parameter with one branch per track type, wherever it comes from. */
function aTresRamas(c: GrupoParametrosVia, id: string): GrupoParametrosVia {
  let resultado = dependeDe(parametro(c, id).arbol, TIPO_VIA) ? c : activarDependencia(c, id, TIPO_VIA);
  for (;;) {
    const raiz = parametro(resultado, id).arbol;
    if (esHoja(raiz) || !esNodoLista(raiz)) return resultado;
    const k = raiz.ramas.findIndex((r) => r.valores.length > 1);
    if (k === -1) return resultado;
    resultado = separarRama(resultado, id, [], k);
  }
}

function parametro(c: GrupoParametrosVia, id: string): Parametro {
  const p = c.parametros.find((x) => x.id === id);
  if (!p) throw new Error(`unknown parameter: ${id}`);
  return p;
}

/**
 * Changes how many values the parameter has according to the track type. When going up a level, the new values are copies; when going down, the cells
 * that merge keep the value of the first one (at level 1, besides, the inside and the outside start sharing a value). If the parameter is already at
 * that level nothing changes.
 */
export function fijarNivelTipoVia(c: GrupoParametrosVia, id: string, nivel: NivelTipoVia): GrupoParametrosVia {
  const p = parametro(c, id);
  if (nivel === 1) {
    const sinTipo = dependeDe(p.arbol, TIPO_VIA) ? quitarDependencia(c, id, TIPO_VIA) : c;
    return dependeDe(parametro(sinTipo, id).arbol, LADO) ? quitarDependencia(sinTipo, id, LADO) : sinTipo;
  }
  if (nivelTipoVia(p) === nivel) return c;
  const tres = aTresRamas(c, id);
  if (nivel === 3) return tres;
  // ballast in poor condition and in good condition are the first two values of the track type, and they stay contiguous
  const valores = (criterioDe(TIPO_VIA) as CriterioLista).valores;
  return valores.length > 2 ? unirRamaConSiguiente(tres, id, [], 0) : tres;
}

/** The value of each of the cells of the parameter, row by row (one per speed segment) and from left to right; null if it cannot be drawn. */
function valoresDeCeldas(c: GrupoParametrosVia, id: string): number[] | null {
  const d = disposicion(c);
  const dp = d.parametros.find((x) => x.parametro.id === id);
  if (!dp || dp.problema !== null) return null;
  const columnas = d.columnas.length;
  const celdas = Array.from({ length: dp.filas * columnas }, () => Number.NaN);
  for (const r of dp.rectangulos) {
    for (let f = r.fila; f < r.fila + r.filas; f++) for (let k = r.columna; k < r.columna + r.columnas; k++) celdas[f * columnas + k] = r.valor;
  }
  return celdas;
}

/** Would the value of any cell change when fixing the level? Yes when going down a level if the cells that merge had different values. */
export function fijarNivelCambiaValores(c: GrupoParametrosVia, id: string, nivel: NivelTipoVia): boolean {
  const antes = valoresDeCeldas(c, id);
  const despues = valoresDeCeldas(fijarNivelTipoVia(c, id, nivel), id);
  return antes === null || despues === null || antes.some((v, i) => v !== despues[i]);
}
