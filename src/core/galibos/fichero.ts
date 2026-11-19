// Fichero de una colección de gálibos: JSON con `version_esquema` y sus gálibos. Como el de parámetros de vía,
// la lectura comprueba la forma (tipos y claves), rechaza las claves desconocidas y da cada error con su ruta; los
// problemas de contenido los da aparte `validacion.ts`, para poder abrir una colección a medio hacer.
import { conExtension, Lector, type ErrorFichero } from '../ficheroJson';
import { NOMBRES_PUNTO, VERSION_ESQUEMA, type ColeccionGalibos, type Galibo, type NombrePunto, type PuntoGalibo } from './modelo';

export type LecturaColeccionGalibos = { ok: true; coleccion: ColeccionGalibos } | { ok: false; errores: ErrorFichero[] };

function leerNombrePunto(l: Lector, x: unknown, ruta: string): { valor: NombrePunto | null } | null {
  if (x === null) return { valor: null };
  const nombre = NOMBRES_PUNTO.find((n) => n === x);
  if (nombre) return { valor: nombre };
  l.forma(ruta, '"P", "PT" o null');
  return null;
}

function leerPunto(l: Lector, x: unknown, ruta: string): PuntoGalibo | null {
  const o = l.objeto(x, ruta, ['b', 'h', 'nombre_punto']);
  if (!o) return null;
  const b = l.numero(o.b, `${ruta}.b`);
  const h = l.numero(o.h, `${ruta}.h`);
  const nombre = leerNombrePunto(l, o.nombre_punto, `${ruta}.nombre_punto`);
  return b !== null && h !== null && nombre ? { b, h, nombre_punto: nombre.valor } : null;
}

function leerGalibo(l: Lector, x: unknown, ruta: string): Galibo | null {
  const o = l.objeto(x, ruta, ['nombre', 'descripcion', 'puntos']);
  if (!o) return null;
  const nombre = l.texto(o.nombre, `${ruta}.nombre`);
  const descripcion = l.texto(o.descripcion, `${ruta}.descripcion`);
  const puntos = l.lista(o.puntos, `${ruta}.puntos`, (e, r) => leerPunto(l, e, r));
  return nombre !== null && descripcion !== null && puntos ? { nombre, descripcion, puntos } : null;
}

export function leerColeccionGalibos(texto: string): LecturaColeccionGalibos {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return { ok: false, errores: [{ codigo: 'json_no_valido' }] };
  }
  const version = typeof bruto === 'object' && bruto !== null ? (bruto as Record<string, unknown>).version_esquema : undefined;
  if (version !== VERSION_ESQUEMA) return { ok: false, errores: [{ codigo: 'version_no_admitida', detalle: String(version) }] };
  const l = new Lector();
  const o = l.objeto(bruto, '$', ['version_esquema', 'galibos']);
  const galibos = o && l.lista(o.galibos, '$.galibos', (e, r) => leerGalibo(l, e, r));
  return galibos && l.errores.length === 0 ? { ok: true, coleccion: { version_esquema: VERSION_ESQUEMA, galibos } } : { ok: false, errores: l.errores };
}

/** El fichero de una colección: JSON legible, con dos espacios de sangría. */
export function serializarColeccionGalibos(c: ColeccionGalibos): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** Doble extensión de los ficheros de colecciones de gálibos. */
export const EXTENSION_GALIBOS = 'gauge.json';

/** Ruta de guardado con la doble extensión `.gauge.json` (ver `conExtension`). */
export function conExtensionGalibos(ruta: string): string {
  return conExtension(ruta, EXTENSION_GALIBOS);
}
