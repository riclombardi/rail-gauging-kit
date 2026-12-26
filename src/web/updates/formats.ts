// Which files stop opening with a new version: those of the kinds whose format it changes. The published version says which formats it reads
// (`scripts/update-manifest.mjs`), and they are compared with those of this one.
import schemaVersions from '../../core/schemaVersions.json';

export type FileKind = keyof typeof schemaVersions;

export function changedFormats(published: unknown): FileKind[] {
  if (typeof published !== 'object' || published === null) return [];
  const formats = published as Record<string, unknown>;
  return (Object.keys(schemaVersions) as FileKind[]).filter((kind) => typeof formats[kind] === 'number' && formats[kind] !== schemaVersions[kind]);
}
