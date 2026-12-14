// Interface texts in several languages. Each language is a translation file (es.json, en.json) with the same keys; the code only uses keys:
// `t('bar.save')`, or with data: `t('file.savedTo', { filePath })`. Technical terms follow the official terminology of EN 15273 in each
// language (in Spanish, that of the UNE-EN version). Spanish is the starting language: if another one lacks a text, Spanish is used. The test
// tests/translations.test.ts requires all of them to have the same keys and the same placeholders between braces.
import en from './en.json';
import es from './es.json';

export type TextTree = { [key: string]: string | TextTree };

export const TRANSLATIONS = { es, en } satisfies Record<string, TextTree>;
export type Language = keyof typeof TRANSLATIONS;
export const LANGUAGES = Object.keys(TRANSLATIONS) as Language[];
const DEFAULT_LANGUAGE: Language = 'es';

let actual: Language = DEFAULT_LANGUAGE;

export function currentLanguage(): Language {
  return actual;
}

/** Changes the language of the texts; those already painted are rebuilt when repainted. */
export function setLanguage(language: Language): void {
  actual = language;
  document.documentElement.lang = language;
}

export function isLanguage(x: string): x is Language {
  return Object.hasOwn(TRANSLATIONS, x);
}

function find(tree: TextTree, key: string): string | undefined {
  let node: string | TextTree | undefined = tree;
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

/** Decimal separator of the current language. */
export function decimalSeparator(): string {
  return t('format.decimalSeparator');
}

/**
 * Text of a key in the current language, with {name} replaced by the data. If it is missing in that language, that of the starting language; if it
 * does not exist either, the key itself, so that what is missing can be seen.
 */
export function t(key: string, data: Readonly<Record<string, string | number>> = {}): string {
  const text = find(TRANSLATIONS[actual], key) ?? find(TRANSLATIONS[DEFAULT_LANGUAGE], key);
  if (text === undefined) return key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(data[name] ?? `{${name}}`));
}
