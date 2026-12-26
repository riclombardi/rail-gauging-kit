import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EditError } from '../src/core/trackParameters/edit';
import { readCollection } from '../src/core/trackParameters/file';
import { changeGroup, duplicateGroup, freeName, removeGroup, renameGroup } from '../src/core/trackParameters/groups';
import type { TrackParameterCollection } from '../src/core/trackParameters/model';
import { collectionProblems } from '../src/core/trackParameters/validation';

function standard(): TrackParameterCollection {
  const l = readCollection(readFileSync(new URL('../DefaultData/default.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection;
}

const names = (c: TrackParameterCollection) => c.groups.map((g) => g.name);
const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof EditError) return e.code;
    throw e;
  }
  return 'no_error';
};

describe('groups of a collection', () => {
  it('duplicating adds an independent copy right after, with a free name', () => {
    const c = duplicateGroup(duplicateGroup(standard(), 0), 0);
    expect(names(c)).toEqual(['standard', 'standard 3', 'standard 2']);
    const changed = changeGroup(c, 1, (g) => ({ ...g, description: 'other' }));
    expect(changed.groups.map((g) => g.description)).toEqual(['Starting values to try the application', 'other', 'Starting values to try the application']);
    expect(changed.groups[0]!.parameters).toEqual(standard().groups[0]!.parameters);
    expect(collectionProblems(c)).toEqual([]);
  });

  it('the free name adds a number if the name already exists', () => {
    expect(freeName(standard(), 'experimental')).toBe('experimental');
    expect(freeName(standard(), 'standard')).toBe('standard 2');
  });

  it('renaming removes the spaces at the ends, and does not leave an empty or repeated name', () => {
    const c = duplicateGroup(standard(), 0);
    expect(names(renameGroup(c, 1, '  experimental '))).toEqual(['standard', 'experimental']);
    expect(codeOf(() => renameGroup(c, 1, ' '))).toBe('group_without_name');
    expect(codeOf(() => renameGroup(c, 1, 'standard'))).toBe('group_repeated');
    expect(names(renameGroup(c, 0, 'standard'))).toEqual(['standard', 'standard 2']);
  });

  it('removing always leaves at least one group', () => {
    const c = renameGroup(duplicateGroup(standard(), 0), 1, 'platforms');
    expect(names(removeGroup(c, 0))).toEqual(['platforms']);
    expect(codeOf(() => removeGroup(standard(), 0))).toBe('last_group');
    expect(codeOf(() => removeGroup(c, 5))).toBe('group_missing');
  });
});
