// Textos de la interfaz en varios idiomas. Cada idioma es un fichero de traducción (es.json, en.json) con
// las mismas claves; el código solo usa claves: `t('barra.guardar')`, o con datos:
// `t('fichero.guardadoEn', { ruta })`. Los términos técnicos siguen la terminología oficial de EN 15273 en
// cada idioma (en español, la de la versión UNE-EN). El español es el idioma de partida: si a otro le
// falta un texto, se usa el español. La prueba tests/traducciones.test.ts exige que todos tengan las mismas
// claves y los mismos datos entre llaves.
import en from './en.json';
import es from './es.json';

export type ArbolTextos = { [clave: string]: string | ArbolTextos };

export const TRADUCCIONES = { es, en } satisfies Record<string, ArbolTextos>;
export type Idioma = keyof typeof TRADUCCIONES;
export const IDIOMAS = Object.keys(TRADUCCIONES) as Idioma[];
const IDIOMA_DE_PARTIDA: Idioma = 'es';

let actual: Idioma = IDIOMA_DE_PARTIDA;

export function idiomaActual(): Idioma {
  return actual;
}

/** Cambia el idioma de los textos; los ya pintados se rehacen al volver a pintar. */
export function establecerIdioma(idioma: Idioma): void {
  actual = idioma;
  document.documentElement.lang = idioma;
}

export function esIdioma(x: string): x is Idioma {
  return Object.hasOwn(TRADUCCIONES, x);
}

function buscar(arbol: ArbolTextos, clave: string): string | undefined {
  let nodo: string | ArbolTextos | undefined = arbol;
  for (const parte of clave.split('.')) nodo = typeof nodo === 'object' ? nodo[parte] : undefined;
  return typeof nodo === 'string' ? nodo : undefined;
}

/** Separador decimal del idioma actual. */
export function separadorDecimal(): string {
  return t('formato.separadorDecimal');
}

/**
 * Texto de una clave en el idioma actual, con {nombre} sustituido por los datos. Si falta en ese idioma,
 * el del idioma de partida; si tampoco existe, la propia clave, para que se vea qué falta.
 */
export function t(clave: string, datos: Readonly<Record<string, string | number>> = {}): string {
  const texto = buscar(TRADUCCIONES[actual], clave) ?? buscar(TRADUCCIONES[IDIOMA_DE_PARTIDA], clave);
  if (texto === undefined) return clave;
  return texto.replace(/\{(\w+)\}/g, (_, nombre: string) => String(datos[nombre] ?? `{${nombre}}`));
}
