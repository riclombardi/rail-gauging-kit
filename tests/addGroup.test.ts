import { describe, expect, it } from 'vitest';
import { readCollection, serializeCollection } from '../src/core/trackParameters/file';
import { addGroup } from '../src/core/trackParameters/groups';
import type { Platform } from '../src/platform/platform';
import { addToCollection } from '../src/web/trackParameters/addGroup';
import { initialEditorState } from '../src/web/trackParameters/editor';
import { DEFAULT_COLLECTION, STANDARD } from './defaultFiles';

const MINE = { ...STANDARD, name: 'mine' };

/** A platform with files in memory, in whose save dialog `chosen` is chosen. */
function memory(chosen: string | null, files: Record<string, string> = {}) {
  const platform = {
    chooseToSave: async (_title: string, folder: string | null) => {
      expect(folder).toBe('C:/app/UserData');
      return chosen;
    },
    version: async () => '0.2.14',
    userDataFolder: async () => 'C:/app/UserData',
    exists: async (filePath: string) => filePath in files,
    write: async (filePath: string, content: string) => { files[filePath] = content; },
  } as unknown as Platform;
  return { platform, files };
}

describe('adding the track parameters of a project to the collection', () => {
  it('with the default collection open, a new one is created with its groups and the added one, and becomes the open one', async () => {
    const e = initialEditorState(DEFAULT_COLLECTION, 'default.track.json');
    const { platform, files } = memory('C:/w/mine.json');
    expect(await addToCollection(e, platform, MINE)).toEqual({ ok: true, filePath: 'C:/w/mine.track.json' });
    const written = readCollection(files['C:/w/mine.track.json']!);
    expect(written).toEqual({ ok: true, collection: { ...DEFAULT_COLLECTION, groups: [...DEFAULT_COLLECTION.groups, MINE] } });
    expect(e).toMatchObject({ filePath: 'C:/w/mine.track.json', defaultName: null, saved: serializeCollection(e.history.value) });
    expect(JSON.parse(files['C:/w/mine.track.json']!).saved_with).toBe('0.2.14');
  });

  it('a file that exists is not overwritten, and cancelling changes nothing', async () => {
    const e = initialEditorState(DEFAULT_COLLECTION, 'default.track.json');
    const { platform, files } = memory('a.track.json', { 'a.track.json': 'other' });
    expect(await addToCollection(e, platform, MINE)).toMatchObject({ ok: false });
    expect(files).toEqual({ 'a.track.json': 'other' });
    expect(await addToCollection(e, memory(null).platform, MINE)).toEqual({ ok: false, message: '' });
    expect(e.history.value).toBe(DEFAULT_COLLECTION);
    expect(e.defaultName).toBe('default.track.json');
  });

  it("a collection of the person's own receives it as one more change, which can be undone and is still to be saved", async () => {
    const e = { ...initialEditorState(DEFAULT_COLLECTION, ''), defaultName: null, filePath: 'own.track.json' };
    const { platform, files } = memory('never');
    expect(await addToCollection(e, platform, MINE)).toEqual({ ok: true, filePath: null });
    expect(files).toEqual({});
    expect(e.history.value.groups.at(-1)).toEqual(MINE);
    expect(e.history.undo()).toBe(true);
  });

  it('the name must be free', () => {
    expect(() => addGroup(DEFAULT_COLLECTION, STANDARD)).toThrow('group_repeated');
    expect(() => addGroup(DEFAULT_COLLECTION, { ...STANDARD, name: ' ' })).toThrow('group_without_name');
  });
});
