// Query of a track parameter collection. `prepararConsulta` turns each tree into a function once: list criteria become a direct-access index and
// interval criteria a search in their segments. The usual thing is to resolve all the parameters once per scenario (`resolverEscenario`) and have the
// calculation use the result, without querying the collection again.
import {
  desdeDe,
  esHoja,
  esNodoIntervalos,
  type GrupoParametrosVia,
  type Nodo,
  type LimiteTramo,
  type NodoIntervalos,
  type NodoLista,
} from './modelo';
import { criterioDe } from './catalogo';
import type { Paso } from './validacion';

/** Value of each criterion in the scenario: the identifier of the value in list criteria, a number in interval criteria. */
export type Escenario = Readonly<Record<string, string | number>>;

export type ErrorConsulta =
  | { codigo: 'parametro_desconocido'; parametro: string }
  | { codigo: 'falta_criterio'; criterio: string }
  | { codigo: 'valor_no_previsto'; criterio: string; valor: string | number }
  | { codigo: 'fuera_de_rango'; criterio: string; valor: number };

/** The value and the path of the tree it comes from, so as to be able to show where it comes from. */
export type Resolucion = { ok: true; valor: number; camino: readonly Paso[] } | { ok: false; error: ErrorConsulta };

export interface EscenarioResuelto {
  valores: Readonly<Record<string, number>>;
  errores: Readonly<Record<string, ErrorConsulta>>;
}

export interface ConsultaParametrosVia {
  readonly parametros: readonly string[];
  resolver(parametro: string, escenario: Escenario): Resolucion;
  resolverEscenario(escenario: Escenario): EscenarioResuelto;
}

type Resolutor = (escenario: Escenario, camino: Paso[]) => Resolucion;

/** What is needed to prepare the tree of a parameter: the branchings of the parameter. */
interface Contexto {
  tramificaciones: ReadonlyMap<string, readonly LimiteTramo[]>;
}

function preparar(n: Nodo, ctx: Contexto): Resolutor {
  if (esHoja(n)) {
    const valor = n.valor;
    return (_, camino) => ({ ok: true, valor, camino });
  }
  return esNodoIntervalos(n) ? prepararTramos(n, ctx) : prepararRamas(n as NodoLista, ctx);
}

function prepararRamas(n: NodoLista, ctx: Contexto): Resolutor {
  const indice = new Map<string, { rama: number; resolver: Resolutor }>();
  n.ramas.forEach((rama, k) => {
    const resolver = preparar(rama.arbol, ctx);
    for (const v of rama.valores) indice.set(v, { rama: k, resolver });
  });
  const criterio = n.criterio;
  return (escenario, camino) => {
    const valor = escenario[criterio];
    if (valor === undefined) return { ok: false, error: { codigo: 'falta_criterio', criterio } };
    const destino = typeof valor === 'string' ? indice.get(valor) : undefined;
    if (!destino) return { ok: false, error: { codigo: 'valor_no_previsto', criterio, valor } };
    camino.push({ criterio, rama: destino.rama });
    return destino.resolver(escenario, camino);
  };
}

/**
 * Segment of the parameter in which the value falls: the first whose end reaches it (if it coincides with the end, only if it includes it). -1 if it
 * is below the minimum or above the last closed segment.
 */
function tramoDe(limites: readonly LimiteTramo[], minimo: number, valor: number): number {
  if (valor < desdeDe(limites, 0, minimo)) return -1;
  return limites.findIndex((t) => t.hasta === null || valor < t.hasta || (valor === t.hasta && t.incluido));
}

function prepararTramos(n: NodoIntervalos, ctx: Contexto): Resolutor {
  const definicion = criterioDe(n.criterio);
  const minimo = definicion?.tipo === 'intervalos' ? definicion.minimo : 0;
  const limites = ctx.tramificaciones.get(n.criterio) ?? [];
  const resolutores = n.tramos.map((t) => preparar(t, ctx));
  const criterio = n.criterio;
  return (escenario, camino) => {
    const valor = escenario[criterio];
    if (valor === undefined) return { ok: false, error: { codigo: 'falta_criterio', criterio } };
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return { ok: false, error: { codigo: 'valor_no_previsto', criterio, valor } };
    const k = tramoDe(limites, minimo, valor);
    const resolver = resolutores[k];
    if (!resolver) return { ok: false, error: { codigo: 'fuera_de_rango', criterio, valor } };
    camino.push({ criterio, tramo: k });
    return resolver(escenario, camino);
  };
}

/** Prepares the query of a collection. It must have no problems (see `problemasGrupo`). */
export function prepararConsulta(coleccion: GrupoParametrosVia): ConsultaParametrosVia {
  const resolutores = new Map(
    coleccion.parametros.map((p) => {
      const tramificaciones = new Map(p.tramificaciones.map((t) => [t.criterio, t.tramos]));
      return [p.id, preparar(p.arbol, { tramificaciones })];
    }),
  );
  const parametros = coleccion.parametros.map((p) => p.id);

  function resolver(parametro: string, escenario: Escenario): Resolucion {
    const r = resolutores.get(parametro);
    return r ? r(escenario, []) : { ok: false, error: { codigo: 'parametro_desconocido', parametro } };
  }

  return {
    parametros,
    resolver,
    resolverEscenario(escenario) {
      const valores: Record<string, number> = {};
      const errores: Record<string, ErrorConsulta> = {};
      for (const p of parametros) {
        const r = resolver(p, escenario);
        if (r.ok) valores[p] = r.valor;
        else errores[p] = r.error;
      }
      return { valores, errores };
    },
  };
}
