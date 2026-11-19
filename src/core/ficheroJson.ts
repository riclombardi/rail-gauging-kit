// Lectura de ficheros JSON de las bibliotecas, común a todas ellas: los errores como códigos con la ruta
// dentro del JSON y un lector que comprueba la forma (tipos y claves) y rechaza las claves desconocidas.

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

/** Ruta de guardado con la doble extensión de la biblioteca: se deja como está si ya la tiene, cambia un `.json` suelto por la doble y, si no tiene ninguna, la añade. */
export function conExtension(ruta: string, extension: string): string {
  const doble = `.${extension}`;
  if (ruta.toLowerCase().endsWith(doble)) return ruta;
  if (ruta.toLowerCase().endsWith('.json')) return `${ruta.slice(0, -'.json'.length)}${doble}`;
  return `${ruta}${doble}`;
}
