// Fichero de una colección de gálibos: JSON con `version_esquema` y sus gálibos. Como el de parámetros de vía,
// la lectura comprueba la forma (tipos y claves), rechaza las claves desconocidas y da cada error con su ruta; los
// problemas de contenido los da aparte `validacion.ts`, para poder abrir una colección a medio hacer.
import { conExtension, Lector, type ErrorFichero } from '../ficheroJson';
import { CATALOGO_DATOS, esDatoOpcional } from './datosBasicos';
import { CURVAS, IDS_DATOS, SALIENTES_VERTICALES, TIPOS_GALIBO, VERSION_ESQUEMA, type ColeccionGalibos, type DatosBasicos, type Galibo, type PuntoGalibo, type FilaSalientes, type ReferenciaVerticales, type ReglasGalibo, type TablaSalientes, type TablaVerticales, type TablaKh, type TipoGalibo } from './modelo';
import type { Valor } from '../formula';

export type LecturaColeccionGalibos = { ok: true; coleccion: ColeccionGalibos } | { ok: false; errores: ErrorFichero[] };

function leerPunto(l: Lector, x: unknown, ruta: string): PuntoGalibo | null {
  const o = l.objeto(x, ruta, ['b', 'h']);
  if (!o) return null;
  const b = l.numero(o.b, `${ruta}.b`);
  const h = l.numero(o.h, `${ruta}.h`);
  return b !== null && h !== null ? { b, h } : null;
}

/** Un número, o una fórmula en texto (solo donde se admite): la forma, no si la fórmula se lee, que mira la validación. */
function leerValorFormula(l: Lector, x: unknown, ruta: string): Valor | null {
  return typeof x === 'string' ? x : l.numero(x, ruta);
}

function leerDatos(l: Lector, x: unknown, ruta: string, tipo: TipoGalibo): ReglasGalibo['datos'] | null {
  if (typeof x === 'object' && x !== null && 'mismos_datos_que' in x) {
    const o = l.objeto(x, ruta, ['mismos_datos_que']);
    const galibo = o && l.texto(o.mismos_datos_que, `${ruta}.mismos_datos_que`);
    return galibo !== null && galibo !== undefined ? { mismos_datos_que: galibo } : null;
  }
  const o = l.objeto(x, ruta, IDS_DATOS);
  if (!o) return null;
  // Un dato opcional (Ic en las partes bajas) puede faltar; los demás hay que darlos.
  const leidos = CATALOGO_DATOS.filter(({ id }) => !(esDatoOpcional(tipo, id) && o[id] === undefined)).map(({ id }) => [id, id === 's0' ? leerValorFormula(l, o[id], `${ruta}.${id}`) : l.numero(o[id], `${ruta}.${id}`)] as const);
  return leidos.every(([, v]) => v !== null) ? (Object.fromEntries(leidos) as unknown as DatosBasicos) : null;
}

function leerKh(l: Lector, x: unknown, ruta: string): TablaKh | null {
  const o = l.objeto(x, ruta, ['limites', 'valores']);
  if (!o) return null;
  const limites = l.lista(o.limites, `${ruta}.limites`, (e, r) => l.numero(e, r));
  const valores = l.lista(o.valores, `${ruta}.valores`, (e, r) => leerValorFormula(l, e, r));
  return limites && valores ? { limites, valores } : null;
}

function leerFilaSalientes(l: Lector, x: unknown, ruta: string): FilaSalientes | null {
  const o = l.objeto(x, ruta, CURVAS);
  if (!o) return null;
  const interior = leerValorFormula(l, o.interior, `${ruta}.interior`);
  const exterior = leerValorFormula(l, o.exterior, `${ruta}.exterior`);
  return interior !== null && exterior !== null ? { interior, exterior } : null;
}

/** Una tabla de radios: sus límites y una fila por horquilla. */
function leerTablaRadios(l: Lector, x: unknown, ruta: string): TablaSalientes | null {
  const o = l.objeto(x, ruta, ['limites', 'filas']);
  if (!o) return null;
  const limites = l.lista(o.limites, `${ruta}.limites`, (e, r) => l.numero(e, r));
  const filas = l.lista(o.filas, `${ruta}.filas`, (e, r) => leerFilaSalientes(l, e, r));
  return limites && filas ? { limites, filas } : null;
}

/** Los salientes laterales: una referencia, una tabla de radios o, con horquillas de altura, los límites de altura y una tabla de radios por horquilla. */
function leerSalientes(l: Lector, x: unknown, ruta: string): ReglasGalibo['salientes'] | null {
  if (typeof x === 'object' && x !== null && 'mismos_salientes_que' in x) {
    const r = l.objeto(x, ruta, ['mismos_salientes_que']);
    const galibo = r && l.texto(r.mismos_salientes_que, `${ruta}.mismos_salientes_que`);
    return galibo !== null && galibo !== undefined ? { mismos_salientes_que: galibo } : null;
  }
  if (typeof x === 'object' && x !== null && 'limites_hcr' in x) {
    const o = l.objeto(x, ruta, ['limites_hcr', 'tablas']);
    if (!o) return null;
    const limites = l.lista(o.limites_hcr, `${ruta}.limites_hcr`, (e, r) => l.numero(e, r));
    const tablas = l.lista(o.tablas, `${ruta}.tablas`, (e, r) => leerTablaRadios(l, e, r));
    return limites && tablas ? { limites_hcr: limites, tablas } : null;
  }
  return leerTablaRadios(l, x, ruta);
}

/** Los salientes verticales: propios (una fórmula por saliente que tenga) o una referencia. Que estén los del tipo lo comprueba la validación. */
function leerVerticales(l: Lector, x: unknown, ruta: string): TablaVerticales | ReferenciaVerticales | null {
  if (typeof x === 'object' && x !== null && 'mismos_salientes_verticales_que' in x) {
    const r = l.objeto(x, ruta, ['mismos_salientes_verticales_que']);
    const galibo = r && l.texto(r.mismos_salientes_verticales_que, `${ruta}.mismos_salientes_verticales_que`);
    return galibo !== null && galibo !== undefined ? { mismos_salientes_verticales_que: galibo } : null;
  }
  const o = l.objeto(x, ruta, SALIENTES_VERTICALES);
  if (!o) return null;
  const leidos = SALIENTES_VERTICALES.filter((s) => o[s] !== undefined).map((s) => [s, leerValorFormula(l, o[s], `${ruta}.${s}`)] as const);
  return leidos.every(([, v]) => v !== null) ? (Object.fromEntries(leidos) as TablaVerticales) : null;
}

function leerReglas(l: Lector, x: unknown, ruta: string, tipo: TipoGalibo): ReglasGalibo | null {
  const o = l.objeto(x, ruta, ['datos', 'kh', 'salientes', 'salientes_verticales']);
  if (!o) return null;
  const datos = leerDatos(l, o.datos, `${ruta}.datos`, tipo);
  const kh = o.kh === undefined ? undefined : leerKh(l, o.kh, `${ruta}.kh`);
  const salientes = leerSalientes(l, o.salientes, `${ruta}.salientes`);
  const verticales = o.salientes_verticales === undefined ? undefined : leerVerticales(l, o.salientes_verticales, `${ruta}.salientes_verticales`);
  return datos && kh !== null && salientes && verticales !== null ? { datos, ...(kh ? { kh } : {}), salientes, ...(verticales ? { salientes_verticales: verticales } : {}) } : null;
}

function leerGalibo(l: Lector, x: unknown, ruta: string): Galibo | null {
  const o = l.objeto(x, ruta, ['nombre', 'tipo', 'puntos', 'reglas']);
  if (!o) return null;
  const nombre = l.texto(o.nombre, `${ruta}.nombre`);
  const tipo = TIPOS_GALIBO.find((t): t is TipoGalibo => t === o.tipo);
  if (!tipo) l.forma(`${ruta}.tipo`, TIPOS_GALIBO.map((t) => `"${t}"`).join(', '));
  const puntos = l.lista(o.puntos, `${ruta}.puntos`, (e, r) => leerPunto(l, e, r));
  const reglas = leerReglas(l, o.reglas, `${ruta}.reglas`, tipo ?? 'partes_altas');
  return nombre !== null && tipo && puntos && reglas ? { nombre, tipo, puntos, reglas } : null;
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
