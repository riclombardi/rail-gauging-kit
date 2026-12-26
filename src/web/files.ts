// What the sections that open and save files share: the texts of the errors and the name that is shown of a file.
import { withSavedVersion, type FileError } from '../core/jsonFile';
import type { FileFilter, Platform } from '../platform/platform';
import { t } from './i18n/i18n';

export const fileName = (filePath: string) => filePath.split(/[\\/]/).at(-1) ?? filePath;

/** The filters for opening: those of the section and any JSON as well, for files without the double extension. */
export const withAnyJson = (filters: FileFilter[]): FileFilter[] => [...filters, { name: t('file.jsonFilter'), extensions: ['json'] }];

/** The text of a file error; what was expected is a code (`object`, `number`...) that is translated, or a list of allowed values that is shown as it is. */
export function fileErrorText(e: FileError): string {
  if ('savedWith' in e) return e.savedWith === null ? t(`file.${e.code}`) : t(`file.${e.code}_saved_with`, { version: e.savedWith });
  const values = e as unknown as Record<string, string>;
  const expected = 'expected' in e && t(`file.expected.${e.expected}`) !== `file.expected.${e.expected}` ? t(`file.expected.${e.expected}`) : (values.expected ?? '');
  return t(`file.${e.code}`, { ...values, expected });
}

/** Writes a project or a collection, with the version of the application that saves it. */
export async function writeFile(platform: Pick<Platform, 'write' | 'version'>, filePath: string, content: string): Promise<void> {
  await platform.write(filePath, withSavedVersion(content, await platform.version()));
}
