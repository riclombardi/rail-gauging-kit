import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACK_PARAMETER_CATALOG } from '../src/core/trackParameters/catalog';
import { LANGUAGES, TRANSLATIONS, type TextTree } from '../src/web/i18n/i18n';

/** All the keys of a text tree, with their text. */
function leaves(tree: TextTree, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const filePath = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') result.set(filePath, value);
    else for (const [k, v] of leaves(value, filePath)) result.set(k, v);
  }
  return result;
}

const bracedPlaceholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const STARTING = leaves(TRANSLATIONS.es);

describe('translations', () => {
  it.each(LANGUAGES)('%s has exactly the same keys as Spanish', (language) => {
    expect([...leaves(TRANSLATIONS[language]).keys()].sort()).toEqual([...STARTING.keys()].sort());
  });

  it.each(LANGUAGES)('%s uses the same placeholders between braces in each text', (language) => {
    const texts = leaves(TRANSLATIONS[language]);
    for (const [key, text] of STARTING) expect({ key, data: bracedPlaceholders(texts.get(key) ?? '') }).toEqual({ key, data: bracedPlaceholders(text) });
  });

  it.each(LANGUAGES)('%s leaves no empty texts', (language) => {
    expect([...leaves(TRANSLATIONS[language])].filter(([, text]) => text.trim() === '')).toEqual([]);
  });

  it('each parameter of the catalogue has a description, and each group its own', () => {
    for (const { id, group, unit } of TRACK_PARAMETER_CATALOG) {
      expect(STARTING.has(`trackParameters.description.${id}`)).toBe(true);
      expect(STARTING.has(`trackParameters.units.${unit}`)).toBe(true);
      if (group) expect(STARTING.has(`trackParameters.groups.${group}`)).toBe(true);
    }
  });

  it('each problem, edit and file code has a text', () => {
    const codes = (file: string, type: string) => {
      const font = readFileSync(new URL(`../src/core/trackParameters/${file}`, import.meta.url), 'utf8');
      const block = new RegExp(`export type ${type} =([\\s\\S]*?);`).exec(font)?.[1] ?? '';
      return [...block.matchAll(/'(\w+)'/g)].map((m) => m[1]!);
    };
    const union = /export type FileError =([\s\S]*?);\n\n/.exec(readFileSync(new URL('../src/core/jsonFile.ts', import.meta.url), 'utf8'))![1]!;
    const fileCodes = [...union.matchAll(/code: ([^;}]+)/g)].flatMap((m) => [...m[1]!.matchAll(/'(\w+)'/g)].map((c) => c[1]!));
    expect(fileCodes).toContain('newer_format');
    const missingItems = [
      ...codes('validation.ts', 'ProblemCode').map((c) => `problems.${c}`),
      ...codes('edit.ts', 'EditCode').map((c) => `edit.${c}`),
      ...fileCodes.map((c) => `file.${c}`),
      ...['older_format', 'newer_format'].map((c) => `file.${c}_saved_with`),
    ].filter((key) => !STARTING.has(key));
    expect(missingItems).toEqual([]);
  });
});
