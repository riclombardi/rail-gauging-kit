// Edits of the groups of a collection: changing one, renaming it, adding another, as a copy or from outside, and removing it. Like those of the rest of edit.ts,
// they return a new collection without touching the old one, and their errors are codes. The name identifies the group, so it is never empty or
// repeated.
import { EditError } from './edit';
import type { TrackParameterCollection, TrackParameterGroup } from './model';

function groupAt(c: TrackParameterCollection, i: number): TrackParameterGroup {
  const g = c.groups[i];
  if (!g) throw new EditError('group_missing', String(i));
  return g;
}

/** Applies an edit to group `i`. */
export function changeGroup(c: TrackParameterCollection, i: number, change: (g: TrackParameterGroup) => TrackParameterGroup): TrackParameterCollection {
  const fresh = change(groupAt(c, i));
  return { ...c, groups: c.groups.map((g, k) => (k === i ? fresh : g)) };
}

const busy = (c: TrackParameterCollection, name: string, except: number) => c.groups.some((g, k) => k !== except && g.name.trim() === name);

export function renameGroup(c: TrackParameterCollection, i: number, name: string): TrackParameterCollection {
  const clean = name.trim();
  if (clean === '') throw new EditError('group_without_name');
  if (busy(c, clean, i)) throw new EditError('group_repeated', clean);
  return changeGroup(c, i, (g) => ({ ...g, name: clean }));
}

/** `base` if no group has that name; otherwise `base 2`, `base 3`... */
export function freeName(c: TrackParameterCollection, base: string): string {
  if (!busy(c, base, -1)) return base;
  let n = 2;
  while (busy(c, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Adds a group that comes from outside at the end, with its name, which must be free. */
export function addGroup(c: TrackParameterCollection, group: TrackParameterGroup): TrackParameterCollection {
  const name = group.name.trim();
  if (name === '') throw new EditError('group_without_name');
  if (busy(c, name, -1)) throw new EditError('group_repeated', name);
  return { ...c, groups: [...c.groups, { ...group, name }] };
}

/** Adds, right after group `i`, a copy of it with another name. */
export function duplicateGroup(c: TrackParameterCollection, i: number): TrackParameterCollection {
  const original = groupAt(c, i);
  const copy: TrackParameterGroup = { ...structuredClone(original), name: freeName(c, original.name.trim()) };
  return { ...c, groups: [...c.groups.slice(0, i + 1), copy, ...c.groups.slice(i + 1)] };
}

/** Removes group `i`. A collection always keeps at least one group. */
export function removeGroup(c: TrackParameterCollection, i: number): TrackParameterCollection {
  groupAt(c, i);
  if (c.groups.length === 1) throw new EditError('last_group');
  return { ...c, groups: c.groups.filter((_, k) => k !== i) };
}
