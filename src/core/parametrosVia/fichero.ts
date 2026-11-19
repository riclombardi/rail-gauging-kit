// Fichero de una colección de parámetros de vía: JSON con `version_esquema` y sus grupos. La lectura
// comprueba la forma (tipos y claves) y rechaza las claves desconocidas, para que un fichero con datos
// calculados o de otro programa no se acepte en silencio. Los problemas de contenido (huecos, tramos
// desordenados, grupos repetidos...) los dan aparte `problemasColeccion` y `problemasGrupo`. Los errores
// son códigos con la ruta dentro del JSON.
//
// Solo se lee la versión actual. Las anteriores guardaban también los criterios (tipo de vía, lado y velocidad
// con sus nombres), que ahora son fijos y no se guardan.
import {
  VERSION_ESQUEMA,
  type ColeccionParametrosVia,
  type GrupoParametrosVia,
  type LimiteTramo,
  type Nodo,
  type Parametro,
  type Rama,
  type SeguridadParametrosVia,
  type Tramificacion,
  type ValoresK,
  DIRECCIONES_K,
  PUNTOS_K,
} from './modelo';

export type ErrorFichero =
  | { codigo: 'json_no_valido' }
  | { codigo: 'version_no_admitida'; detalle: string }
  | { codigo: 'forma_no_valida'; ruta: string; esperado: string }
  | { codigo: 'clave_desconocida'; ruta: string };

export type LecturaColeccion = { ok: true; coleccion: ColeccionParametrosVia } | { ok: false; errores: ErrorFichero[] };

type Objeto = Record<string, unknown>;

class Lector {
  readonly errores: ErrorFichero[] = [];

  forma(ruta: string, esperado: string): null {
    this.errores.push({ codigo: 'forma_no_valida', ruta, esperado });
    return null;
  }

  /** Un objeto con exactamente las claves dadas (las opcionales pueden faltar). */
  objeto(x: unknown, ruta: string, claves: readonly string[]): Objeto | null {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) return this.forma(ruta, 'objeto');
    const o = x as Objeto;
    for (const k of Object.keys(o)) if (!claves.includes(k)) this.errores.push({ codigo: 'clave_desconocida', ruta: `${ruta}.${k}` });
    return o;
  }

  texto(x: unknown, ruta: string): string | null {
    return typeof x === 'string' ? x : this.forma(ruta, 'texto');
  }

  numero(x: unknown, ruta: string): number | null {
    return typeof x === 'number' && Number.isFinite(x) ? x : this.forma(ruta, 'número');
  }

  logico(x: unknown, ruta: string): boolean | null {
    return typeof x === 'boolean' ? x : this.forma(ruta, 'verdadero o falso');
  }

  lista<T>(x: unknown, ruta: string, leer: (e: unknown, ruta: string) => T | null): T[] | null {
    if (!Array.isArray(x)) return this.forma(ruta, 'lista');
    const leidos = x.map((e, i) => leer(e, `${ruta}[${i}]`));
    return leidos.every((e): e is T => e !== null) ? leidos : null;
  }
}

function leerNodo(l: Lector, x: unknown, ruta: string): Nodo | null {
  if (typeof x === 'object' && x !== null && 'valor' in x) {
    const o = l.objeto(x, ruta, ['valor']);
    const valor = o && l.numero(o.valor, `${ruta}.valor`);
    return valor !== null && valor !== undefined ? { valor } : null;
  }
  if (typeof x === 'object' && x !== null && 'ramas' in x) {
    const o = l.objeto(x, ruta, ['criterio', 'ramas']);
    if (!o) return null;
    const criterio = l.texto(o.criterio, `${ruta}.criterio`);
    const ramas = l.lista(o.ramas, `${ruta}.ramas`, (e, r) => leerRama(l, e, r));
    return criterio !== null && ramas ? { criterio, ramas } : null;
  }
  if (typeof x === 'object' && x !== null && 'tramos' in x) {
    const o = l.objeto(x, ruta, ['criterio', 'tramos']);
    if (!o) return null;
    const criterio = l.texto(o.criterio, `${ruta}.criterio`);
    const tramos = l.lista(o.tramos, `${ruta}.tramos`, (e, r) => leerNodo(l, e, r));
    return criterio !== null && tramos ? { criterio, tramos } : null;
  }
  return l.forma(ruta, 'un valor, unas ramas o unos tramos');
}

function leerRama(l: Lector, x: unknown, ruta: string): Rama | null {
  const o = l.objeto(x, ruta, ['valores', 'arbol']);
  if (!o) return null;
  const valores = l.lista(o.valores, `${ruta}.valores`, (e, r) => l.texto(e, r));
  const arbol = leerNodo(l, o.arbol, `${ruta}.arbol`);
  return valores && arbol ? { valores, arbol } : null;
}

function leerLimiteTramo(l: Lector, x: unknown, ruta: string): LimiteTramo | null {
  const o = l.objeto(x, ruta, ['hasta', 'incluido']);
  if (!o) return null;
  const hasta = o.hasta === null ? null : l.numero(o.hasta, `${ruta}.hasta`);
  const incluido = l.logico(o.incluido, `${ruta}.incluido`);
  const hastaLeido = o.hasta === null || hasta !== null;
  return hastaLeido && incluido !== null ? { hasta, incluido } : null;
}

function leerTramificacion(l: Lector, x: unknown, ruta: string): Tramificacion | null {
  const o = l.objeto(x, ruta, ['criterio', 'tramos']);
  if (!o) return null;
  const criterio = l.texto(o.criterio, `${ruta}.criterio`);
  const tramos = l.lista(o.tramos, `${ruta}.tramos`, (e, r) => leerLimiteTramo(l, e, r));
  return criterio !== null && tramos ? { criterio, tramos } : null;
}

function leerParametro(l: Lector, x: unknown, ruta: string): Parametro | null {
  const o = l.objeto(x, ruta, ['id', 'tramificaciones', 'arbol']);
  if (!o) return null;
  const id = l.texto(o.id, `${ruta}.id`);
  const tramificaciones = l.lista(o.tramificaciones, `${ruta}.tramificaciones`, (e, r) => leerTramificacion(l, e, r));
  const arbol = leerNodo(l, o.arbol, `${ruta}.arbol`);
  return id !== null && tramificaciones && arbol ? { id, tramificaciones, arbol } : null;
}

function leerValoresK(l: Lector, x: unknown, ruta: string): ValoresK | null {
  const o = l.objeto(x, ruta, PUNTOS_K);
  if (!o) return null;
  const pt = l.numero(o.pt, `${ruta}.pt`);
  const otros_altos = l.numero(o.otros_altos, `${ruta}.otros_altos`);
  const otros_bajos = l.numero(o.otros_bajos, `${ruta}.otros_bajos`);
  return pt !== null && otros_altos !== null && otros_bajos !== null ? { pt, otros_altos, otros_bajos } : null;
}

function leerSeguridad(l: Lector, x: unknown, ruta: string): SeguridadParametrosVia | null {
  const o = l.objeto(x, ruta, ['K', 'k_pantografo']);
  if (!o) return null;
  const k = l.objeto(o.K, `${ruta}.K`, DIRECCIONES_K);
  const lateral = k && leerValoresK(l, k.lateral, `${ruta}.K.lateral`);
  const vertical = k && leerValoresK(l, k.vertical, `${ruta}.K.vertical`);
  const kPantografo = l.numero(o.k_pantografo, `${ruta}.k_pantografo`);
  return lateral && vertical && kPantografo !== null ? { K: { lateral, vertical }, k_pantografo: kPantografo } : null;
}

function leerGrupo(l: Lector, x: unknown, ruta: string): GrupoParametrosVia | null {
  const o = l.objeto(x, ruta, ['nombre', 'descripcion', 'parametros', 'seguridad']);
  if (!o) return null;
  const nombre = l.texto(o.nombre, `${ruta}.nombre`);
  const descripcion = l.texto(o.descripcion, `${ruta}.descripcion`);
  const parametros = l.lista(o.parametros, `${ruta}.parametros`, (e, r) => leerParametro(l, e, r));
  const seguridad = leerSeguridad(l, o.seguridad, `${ruta}.seguridad`);
  return nombre !== null && descripcion !== null && parametros && seguridad ? { nombre, descripcion, parametros, seguridad } : null;
}

export function leerColeccion(texto: string): LecturaColeccion {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return { ok: false, errores: [{ codigo: 'json_no_valido' }] };
  }
  const version = typeof bruto === 'object' && bruto !== null ? (bruto as Objeto).version_esquema : undefined;
  if (version !== VERSION_ESQUEMA) return { ok: false, errores: [{ codigo: 'version_no_admitida', detalle: String(version) }] };
  const l = new Lector();
  const o = l.objeto(bruto, '$', ['version_esquema', 'grupos']);
  const grupos = o && l.lista(o.grupos, '$.grupos', (e, r) => leerGrupo(l, e, r));
  return grupos && l.errores.length === 0 ? { ok: true, coleccion: { version_esquema: VERSION_ESQUEMA, grupos } } : { ok: false, errores: l.errores };
}
/** El fichero de una colección: JSON legible, con dos espacios de sangría. */
export function serializarColeccion(c: ColeccionParametrosVia): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** Doble extensión de los ficheros de colecciones de parámetros de vía: siguen siendo JSON, pero se distinguen. */
export const EXTENSION_COLECCION = 'track.json';

/**
 * Ruta de guardado con la doble extensión: se deja como está si ya la tiene, cambia un `.json` suelto por
 * `.track.json` y, si no tiene ninguna de las dos, la añade.
 */
export function conExtensionColeccion(ruta: string): string {
  const doble = `.${EXTENSION_COLECCION}`;
  if (ruta.toLowerCase().endsWith(doble)) return ruta;
  if (ruta.toLowerCase().endsWith('.json')) return `${ruta.slice(0, -'.json'.length)}${doble}`;
  return `${ruta}${doble}`;
}
