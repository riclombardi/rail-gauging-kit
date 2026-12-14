// Reading of the JSON files of the libraries, common to all of them: errors as codes with the path inside the JSON, and a reader that checks the
// shape (types and keys) and rejects unknown keys.

export type ErrorFichero =
  | { codigo: 'json_no_valido' }
  | { codigo: 'version_no_admitida'; detalle: string }
  | { codigo: 'forma_no_valida'; ruta: string; esperado: string }
  | { codigo: 'clave_desconocida'; ruta: string };

export type Objeto = Record<string, unknown>;

export class Lector {
  readonly errores: ErrorFichero[] = [];

  forma(ruta: string, esperado: string): null {
    this.errores.push({ codigo: 'forma_no_valida', ruta, esperado });
    return null;
  }

  /** An object with exactly the given keys (the optional ones may be missing). */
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
    return typeof x === 'boolean' ? x : this.forma(ruta, 'true or false');
  }

  lista<T>(x: unknown, ruta: string, leer: (e: unknown, ruta: string) => T | null): T[] | null {
    if (!Array.isArray(x)) return this.forma(ruta, 'lista');
    const leidos = x.map((e, i) => leer(e, `${ruta}[${i}]`));
    return leidos.every((e): e is T => e !== null) ? leidos : null;
  }
}

/** Save path with the double extension of the library: left as it is if it already has it, a bare `.json` becomes the double one and, if it has none, it is added. */
export function conExtension(ruta: string, extension: string): string {
  const doble = `.${extension}`;
  if (ruta.toLowerCase().endsWith(doble)) return ruta;
  if (ruta.toLowerCase().endsWith('.json')) return `${ruta.slice(0, -'.json'.length)}${doble}`;
  return `${ruta}${doble}`;
}
