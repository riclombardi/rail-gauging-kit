// Reading of the JSON files of the projects and the libraries, common to all of them: the check of their format (`schemaVersions.json`), errors as codes with the path inside the JSON, and a reader that checks the
// shape (types and keys) and rejects unknown keys.

export type FileError =
  | { code: 'invalid_json' }
  /** Of an earlier or a later format. `savedWith`: the version of the application that saved it, or null if it does not say. */
  | { code: 'older_format' | 'newer_format'; savedWith: string | null }
  /** JSON, but not of this kind of file. */
  | { code: 'not_recognised' }
  | { code: 'invalid_shape'; jsonPath: string; expected: string }
  | { code: 'unknown_key'; jsonPath: string };

export type JsonObject = Record<string, unknown>;

export class Reader {
  readonly errors: FileError[] = [];

  shape(jsonPath: string, expected: string): null {
    this.errors.push({ code: 'invalid_shape', jsonPath, expected });
    return null;
  }

  /** An object with exactly the given keys (the optional ones may be missing). */
  object(x: unknown, jsonPath: string, keys: readonly string[]): JsonObject | null {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) return this.shape(jsonPath, 'object');
    const o = x as JsonObject;
    for (const k of Object.keys(o)) if (!keys.includes(k)) this.errors.push({ code: 'unknown_key', jsonPath: `${jsonPath}.${k}` });
    return o;
  }

  text(x: unknown, jsonPath: string): string | null {
    return typeof x === 'string' ? x : this.shape(jsonPath, 'text');
  }

  num(x: unknown, jsonPath: string): number | null {
    return typeof x === 'number' && Number.isFinite(x) ? x : this.shape(jsonPath, 'number');
  }

  logical(x: unknown, jsonPath: string): boolean | null {
    return typeof x === 'boolean' ? x : this.shape(jsonPath, 'boolean');
  }

  list<T>(x: unknown, jsonPath: string, read: (e: unknown, jsonPath: string) => T | null): T[] | null {
    if (!Array.isArray(x)) return this.shape(jsonPath, 'list');
    const parsedItems = x.map((e, i) => read(e, `${jsonPath}[${i}]`));
    return parsedItems.every((e): e is T => e !== null) ? parsedItems : null;
  }
}

/** Field with the version of the application that saved the file. It only informs: whether a file can be read depends on its `schema_version`. */
const SAVED_WITH = 'saved_with';

/** The text of a file with the version of the application that saves it, after its `schema_version`. */
export function withSavedVersion(content: string, version: string): string {
  const { schema_version, ...rest } = JSON.parse(content) as JsonObject;
  return JSON.stringify({ schema_version, [SAVED_WITH]: version, ...rest }, null, 2) + '\n';
}

/**
 * The contents of a file of the format `schemaVersion`, without the version that saved it. `mainKey` is the key that all the files of its kind have,
 * so as not to take a file of another kind for one of another format.
 */
export function openFormat(text: string, schemaVersion: number, mainKey: string): { ok: true; contents: JsonObject } | { ok: false; errors: FileError[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: [{ code: 'invalid_json' }] };
  }
  if (typeof raw !== 'object' || raw === null || !(mainKey in raw)) return { ok: false, errors: [{ code: 'not_recognised' }] };
  const { [SAVED_WITH]: saved, ...contents } = raw as JsonObject;
  const format = contents.schema_version;
  if (format === schemaVersion) return { ok: true, contents };
  if (typeof format !== 'number') return { ok: false, errors: [{ code: 'not_recognised' }] };
  return { ok: false, errors: [{ code: format < schemaVersion ? 'older_format' : 'newer_format', savedWith: typeof saved === 'string' ? saved : null }] };
}

/** Save path with the double extension of the library: left as it is if it already has it, a bare `.json` becomes the double one and, if it has none, it is added. */
export function withExtension(filePath: string, extension: string): string {
  const double = `.${extension}`;
  if (filePath.toLowerCase().endsWith(double)) return filePath;
  if (filePath.toLowerCase().endsWith('.json')) return `${filePath.slice(0, -'.json'.length)}${double}`;
  return `${filePath}${double}`;
}
