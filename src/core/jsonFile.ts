// Reading of the JSON files of the libraries, common to all of them: errors as codes with the path inside the JSON, and a reader that checks the
// shape (types and keys) and rejects unknown keys.

export type FileError =
  | { code: 'invalid_json' }
  | { code: 'version_unsupported'; detail: string }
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

/** Save path with the double extension of the library: left as it is if it already has it, a bare `.json` becomes the double one and, if it has none, it is added. */
export function withExtension(filePath: string, extension: string): string {
  const double = `.${extension}`;
  if (filePath.toLowerCase().endsWith(double)) return filePath;
  if (filePath.toLowerCase().endsWith('.json')) return `${filePath.slice(0, -'.json'.length)}${double}`;
  return `${filePath}${double}`;
}
