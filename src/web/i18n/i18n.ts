// Interface texts in several languages. Each language is a translation file (es.json, en.json) with the same keys; the code only uses keys:
// `t('barra.guardar')`, or with data: `t('fichero.guardadoEn', { ruta })`. Technical terms follow the official terminology of EN 15273 in each
// language (in Spanish, that of the UNE-EN version). Spanish is the starting language: if another one lacks a text, Spanish is used. The test
// tests/traducciones.test.ts requires all of them to have the same keys and the same placeholders between braces.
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

/** Changes the language of the texts; those already painted are rebuilt when repainted. */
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

/** Decimal separator of the current language. */
export function separadorDecimal(): string {
  return t('formato.separadorDecimal');
}

/**
 * Text of a key in the current language, with {name} replaced by the data. If it is missing in that language, that of the starting language; if it
 * does not exist either, the key itself, so that what is missing can be seen.
 */
export function t(clave: string, datos: Readonly<Record<string, string | number>> = {}): string {
  const texto = buscar(TRADUCCIONES[actual], clave) ?? buscar(TRADUCCIONES[IDIOMA_DE_PARTIDA], clave);
  if (texto === undefined) return clave;
  return texto.replace(/\{(\w+)\}/g, (_, nombre: string) => String(datos[nombre] ?? `{${nombre}}`));
}
