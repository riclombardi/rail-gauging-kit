// Consulta de una colección de parámetros de vía. `prepararConsulta` convierte cada árbol en una
// función una sola vez: los criterios de lista pasan a un índice de acceso directo y los de intervalos a
// una búsqueda en sus tramos. Lo habitual es resolver todos los parámetros una vez por escenario
// (`resolverEscenario`) y que el cálculo use el resultado, sin volver a consultar la colección.
import {
  desdeDe,
  esHoja,
  esNodoIntervalos,
  type ColeccionParametrosVia,
  type Criterio,
  type Nodo,
  type NodoIntervalos,
  type NodoLista,
} from './modelo';
import type { Paso } from './validacion';

/** Valor de cada criterio en el escenario: el identificador del valor en los de lista, un número en los de intervalos. */
export type Escenario = Readonly<Record<string, string | number>>;

export type ErrorConsulta =
  | { codigo: 'parametro_desconocido'; parametro: string }
  | { codigo: 'falta_criterio'; criterio: string }
  | { codigo: 'valor_no_previsto'; criterio: string; valor: string | number }
  | { codigo: 'fuera_de_rango'; criterio: string; valor: number };

/** El valor y el camino del árbol del que sale, para poder enseñar de dónde viene. */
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

function preparar(n: Nodo, criterios: ReadonlyMap<string, Criterio>): Resolutor {
  if (esHoja(n)) {
    const valor = n.valor;
    return (_, camino) => ({ ok: true, valor, camino });
  }
  return esNodoIntervalos(n) ? prepararTramos(n, criterios) : prepararRamas(n as NodoLista, criterios);
}

function prepararRamas(n: NodoLista, criterios: ReadonlyMap<string, Criterio>): Resolutor {
  const indice = new Map<string, { rama: number; resolver: Resolutor }>();
  n.ramas.forEach((rama, k) => {
    const resolver = preparar(rama.arbol, criterios);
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

function prepararTramos(n: NodoIntervalos, criterios: ReadonlyMap<string, Criterio>): Resolutor {
  const definicion = criterios.get(n.criterio);
  const minimo = definicion?.tipo === 'intervalos' ? definicion.minimo : 0;
  const tramos = n.tramos.map((t) => ({ hasta: t.hasta, incluido: t.incluido, resolver: preparar(t.arbol, criterios) }));
  const criterio = n.criterio;
  return (escenario, camino) => {
    const valor = escenario[criterio];
    if (valor === undefined) return { ok: false, error: { codigo: 'falta_criterio', criterio } };
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return { ok: false, error: { codigo: 'valor_no_previsto', criterio, valor } };
    if (valor < desdeDe(n.tramos, 0, minimo)) return { ok: false, error: { codigo: 'fuera_de_rango', criterio, valor } };
    // Primer tramo cuyo final alcanza el valor; si coincide con el final, solo si lo incluye.
    const k = tramos.findIndex((t) => t.hasta === null || valor < t.hasta || (valor === t.hasta && t.incluido));
    if (k === -1) return { ok: false, error: { codigo: 'fuera_de_rango', criterio, valor } };
    camino.push({ criterio, tramo: k });
    return tramos[k]!.resolver(escenario, camino);
  };
}

/** Prepara la consulta de una colección. Debe estar sin problemas (ver `problemasColeccion`). */
export function prepararConsulta(coleccion: ColeccionParametrosVia): ConsultaParametrosVia {
  const criterios = new Map(coleccion.criterios.map((c) => [c.id, c]));
  const resolutores = new Map(coleccion.parametros.map((p) => [p.id, preparar(p.arbol, criterios)]));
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
