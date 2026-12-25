// File of a track parameter collection: JSON with `schema_version` and its groups. Reading checks the shape (types and keys) and rejects unknown
// keys, so that a file with calculated data or from another program is not silently accepted. Content problems (gaps, unordered segments, repeated
// groups...) are given separately by `collectionProblems` and `groupProblems`. Errors are codes with the path inside the JSON.
//
// Only the current version is read. Earlier ones also stored the criteria (track type, side and speed with their names), which are now fixed and not
// stored.
import { withExtension, Reader, type FileError, type JsonObject } from '../jsonFile';
import {
  SCHEMA_VERSION,
  type TrackParameterCollection,
  type TrackParameterGroup,
  type SegmentLimit,
  type TreeNode,
  type Parameter,
  type Branch,
  type TrackSafetyFactors,
  type Branching,
  type KValues,
  K_DIRECTIONS,
  K_POINTS,
} from './model';

export type { FileError };

export type CollectionReading = { ok: true; collection: TrackParameterCollection } | { ok: false; errors: FileError[] };

function readNode(l: Reader, x: unknown, jsonPath: string): TreeNode | null {
  if (typeof x === 'object' && x !== null && 'value' in x) {
    const o = l.object(x, jsonPath, ['value']);
    const value = o && l.num(o.value, `${jsonPath}.value`);
    return value !== null && value !== undefined ? { value } : null;
  }
  if (typeof x === 'object' && x !== null && 'branches' in x) {
    const o = l.object(x, jsonPath, ['criterion', 'branches']);
    if (!o) return null;
    const criterion = l.text(o.criterion, `${jsonPath}.criterion`);
    const branches = l.list(o.branches, `${jsonPath}.branches`, (e, r) => readBranch(l, e, r));
    return criterion !== null && branches ? { criterion, branches } : null;
  }
  if (typeof x === 'object' && x !== null && 'segments' in x) {
    const o = l.object(x, jsonPath, ['criterion', 'segments']);
    if (!o) return null;
    const criterion = l.text(o.criterion, `${jsonPath}.criterion`);
    const segments = l.list(o.segments, `${jsonPath}.segments`, (e, r) => readNode(l, e, r));
    return criterion !== null && segments ? { criterion, segments } : null;
  }
  return l.shape(jsonPath, 'value_or_branches');
}

function readBranch(l: Reader, x: unknown, jsonPath: string): Branch | null {
  const o = l.object(x, jsonPath, ['values', 'tree']);
  if (!o) return null;
  const values = l.list(o.values, `${jsonPath}.values`, (e, r) => l.text(e, r));
  const tree = readNode(l, o.tree, `${jsonPath}.tree`);
  return values && tree ? { values, tree } : null;
}

function readSegmentLimit(l: Reader, x: unknown, jsonPath: string): SegmentLimit | null {
  const o = l.object(x, jsonPath, ['up_to', 'included']);
  if (!o) return null;
  const upTo = o.up_to === null ? null : l.num(o.up_to, `${jsonPath}.up_to`);
  const included = l.logical(o.included, `${jsonPath}.included`);
  const upToRead = o.up_to === null || upTo !== null;
  return upToRead && included !== null ? { up_to: upTo, included } : null;
}

function readBranching(l: Reader, x: unknown, jsonPath: string): Branching | null {
  const o = l.object(x, jsonPath, ['criterion', 'segments']);
  if (!o) return null;
  const criterion = l.text(o.criterion, `${jsonPath}.criterion`);
  const segments = l.list(o.segments, `${jsonPath}.segments`, (e, r) => readSegmentLimit(l, e, r));
  return criterion !== null && segments ? { criterion, segments } : null;
}

function readParameter(l: Reader, x: unknown, jsonPath: string): Parameter | null {
  const o = l.object(x, jsonPath, ['id', 'branchings', 'tree']);
  if (!o) return null;
  const id = l.text(o.id, `${jsonPath}.id`);
  const branchings = l.list(o.branchings, `${jsonPath}.branchings`, (e, r) => readBranching(l, e, r));
  const tree = readNode(l, o.tree, `${jsonPath}.tree`);
  return id !== null && branchings && tree ? { id, branchings, tree } : null;
}

function readKValues(l: Reader, x: unknown, jsonPath: string): KValues | null {
  const o = l.object(x, jsonPath, K_POINTS);
  if (!o) return null;
  const pt = l.num(o.pt, `${jsonPath}.pt`);
  const other_upper = l.num(o.other_upper, `${jsonPath}.other_upper`);
  const other_lower = l.num(o.other_lower, `${jsonPath}.other_lower`);
  return pt !== null && other_upper !== null && other_lower !== null ? { pt, other_upper, other_lower } : null;
}

function readSafety(l: Reader, x: unknown, jsonPath: string): TrackSafetyFactors | null {
  const o = l.object(x, jsonPath, ['K', 'pantograph_k']);
  if (!o) return null;
  const k = l.object(o.K, `${jsonPath}.K`, K_DIRECTIONS);
  const lateral = k && readKValues(l, k.lateral, `${jsonPath}.K.lateral`);
  const vertical = k && readKValues(l, k.vertical, `${jsonPath}.K.vertical`);
  const pantographK = l.num(o.pantograph_k, `${jsonPath}.pantograph_k`);
  return lateral && vertical && pantographK !== null ? { K: { lateral, vertical }, pantograph_k: pantographK } : null;
}

/** Also used by the files that carry a copy of a group (the projects). */
export function readGroup(l: Reader, x: unknown, jsonPath: string): TrackParameterGroup | null {
  const o = l.object(x, jsonPath, ['name', 'description', 'parameters', 'safety']);
  if (!o) return null;
  const name = l.text(o.name, `${jsonPath}.name`);
  const description = l.text(o.description, `${jsonPath}.description`);
  const parameters = l.list(o.parameters, `${jsonPath}.parameters`, (e, r) => readParameter(l, e, r));
  const safety = readSafety(l, o.safety, `${jsonPath}.safety`);
  return name !== null && description !== null && parameters && safety ? { name, description, parameters, safety } : null;
}

export function readCollection(text: string): CollectionReading {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: [{ code: 'invalid_json' }] };
  }
  const version = typeof raw === 'object' && raw !== null ? (raw as JsonObject).schema_version : undefined;
  if (version !== SCHEMA_VERSION) return { ok: false, errors: [{ code: 'version_unsupported', detail: String(version) }] };
  const l = new Reader();
  const o = l.object(raw, '$', ['schema_version', 'groups']);
  const groups = o && l.list(o.groups, '$.groups', (e, r) => readGroup(l, e, r));
  return groups && l.errors.length === 0 ? { ok: true, collection: { schema_version: SCHEMA_VERSION, groups } } : { ok: false, errors: l.errors };
}
/** The file of a collection: readable JSON, with two-space indentation. */
export function serializeCollection(c: TrackParameterCollection): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** Double extension of track parameter collection files: they are still JSON, but they are distinguished. */
export const COLLECTION_EXTENSION = 'track.json';

/** Save path with the `.track.json` double extension (see `withExtension`). */
export function withCollectionExtension(filePath: string): string {
  return withExtension(filePath, COLLECTION_EXTENSION);
}
