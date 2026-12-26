import { describe, expect, it } from 'vitest';
import { WorkingFolder, collectionsFolder, folderOf } from '../src/web/folders';

/** A working folder with the folders that exist and the one stored. */
function setUp(existing: string[], stored: string | null = null) {
  const world = { stored, existing, documents: 'C:\\Users\\me\\Documents' as string | null, stores: 0 };
  const platform = {
    exists: async (path: string) => world.existing.includes(path),
    documentsFolder: async () => {
      if (world.documents === null) throw new Error('unknown');
      return world.documents;
    },
  };
  return { world, folder: new WorkingFolder(platform, () => world.stored, (f) => { world.stored = f; world.stores++; }) };
}

describe('working folder of the projects', () => {
  it('the first time it is that of documents', async () => {
    expect(await setUp([]).folder.current()).toBe('C:\\Users\\me\\Documents');
  });

  it('then it is that of the last project opened or saved', async () => {
    const { world, folder } = setUp(['D:\\jobs\\line 1']);
    folder.remember('D:\\jobs\\line 1\\a.infra.json');
    folder.remember('D:\\jobs\\line 1\\b.infra.json');
    expect(await folder.current()).toBe('D:\\jobs\\line 1');
    expect(world.stores).toBe(1);
  });

  it('if it is no longer there, it is that of documents, and it comes back when it is there again', async () => {
    const { world, folder } = setUp([], 'E:\\usb');
    expect(await folder.current()).toBe('C:\\Users\\me\\Documents');
    world.existing.push('E:\\usb');
    expect(await folder.current()).toBe('E:\\usb');
  });

  it('if none is known, Windows chooses', async () => {
    const { world, folder } = setUp([]);
    world.documents = null;
    expect(await folder.current()).toBeNull();
    expect(await collectionsFolder({ userDataFolder: () => Promise.reject(new Error('denied')) })).toBeNull();
  });

  it('the folder of a file, also in the root of a drive and in the network', () => {
    expect(folderOf('D:\\a\\b.json')).toBe('D:\\a');
    expect(folderOf('D:\\b.json')).toBe('D:\\');
    expect(folderOf('\\\\server\\share\\b.json')).toBe('\\\\server\\share');
    expect(folderOf('/home/b.json')).toBe('/home');
    expect(folderOf('/b.json')).toBe('/');
    expect(folderOf('b.json')).toBeNull();
  });
});
