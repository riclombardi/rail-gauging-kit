// Niveles de valores de un parámetro de vía según el tipo de vía (SPEC.md, sección 6): un valor para las seis celdas,
// dos (balasto y sin balasto) o tres (balasto en mal estado, balasto en buen estado y sin balasto). Es la forma en que
// el editor deja cambiar cómo se reparten los valores entre tipos de vía; cada nivel es una forma del árbol (sin nodo de
// tipo de vía, o con dos o tres ramas), así que el fichero no necesita nada más. Funciones puras que componen las
// ediciones de `edicion.ts`.
import { criterioDe } from './catalogo';
import { activarDependencia, dependeDe, quitarDependencia, separarRama, unirRamaConSiguiente } from './edicion';
import { esHoja, esNodoLista, type CriterioLista, type GrupoParametrosVia, type Parametro } from './modelo';
import { disposicion } from './rejilla';

export const NIVELES_TIPO_VIA = [1, 2, 3] as const;
export type NivelTipoVia = (typeof NIVELES_TIPO_VIA)[number];

const TIPO_VIA = 'tipo_via';
const LADO = 'lado';

/**
 * El nivel de un parámetro: 1 si no depende del tipo de vía, 2 si tiene una rama para el balasto (mal y buen estado
 * juntos) y otra para sin balasto, y 3 si tiene una por tipo. null si el árbol tiene otra forma (el validador admite,
 * por ejemplo, unir el buen estado con sin balasto, pero el editor no lo produce).
 */
export function nivelTipoVia(p: Parametro): NivelTipoVia | null {
  const raiz = p.arbol;
  if (esHoja(raiz) || raiz.criterio !== TIPO_VIA) return 1;
  if (!esNodoLista(raiz)) return null;
  if (raiz.ramas.length === 3) return 3;
  return raiz.ramas.length === 2 && raiz.ramas[0]!.valores.length === 2 ? 2 : null;
}

/** El parámetro con una rama por tipo de vía, venga de donde venga. */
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
  if (!p) throw new Error(`parámetro desconocido: ${id}`);
  return p;
}

/**
 * Cambia cuántos valores tiene el parámetro según el tipo de vía. Al subir de nivel, los valores nuevos son copias; al
 * bajar, las celdas que se unen conservan el valor de la primera (en el nivel 1, además, el interior y el exterior pasan a
 * compartir un valor). Si el parámetro ya está en ese nivel no cambia nada.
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
  // el balasto en mal estado y en buen estado son los dos primeros valores del tipo de vía, y siguen contiguos
  const valores = (criterioDe(TIPO_VIA) as CriterioLista).valores;
  return valores.length > 2 ? unirRamaConSiguiente(tres, id, [], 0) : tres;
}

/** El valor de cada una de las celdas del parámetro, fila a fila (una por tramo de velocidad) y de izquierda a derecha; null si no se puede dibujar. */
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

/** ¿Cambiaría el valor de alguna celda al fijar el nivel? Sí al bajar de nivel si las celdas que se unen tenían valores distintos. */
export function fijarNivelCambiaValores(c: GrupoParametrosVia, id: string, nivel: NivelTipoVia): boolean {
  const antes = valoresDeCeldas(c, id);
  const despues = valoresDeCeldas(fijarNivelTipoVia(c, id, nivel), id);
  return antes === null || despues === null || antes.some((v, i) => v !== despues[i]);
}
