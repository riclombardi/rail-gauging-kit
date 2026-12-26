import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProgramFile } from '../src/platform/platform';
import { DEFAULT_GAUGES, DEFAULT_SETTINGS, DEFAULT_TRACK, readDefaultCollections, readDefaultSettings } from '../src/web/defaults';
import { SettingsStore, readChoices, readStartingSettings, serializeChoices, type Choices, type SettingsFailure } from '../src/web/settings/store';
import { STARTING_SETTINGS } from './defaultFiles';

const MINE: Choices = {
  language: 'en', theme: 'dark', mode: 'experimental', new_project: { method: 'nominal' },
  updates: { automatic: false, last_check: '2026-03-09', remind_on: null, skipped_version: '0.2.12' },
};

/** The application folder, with the file of the options chosen, and the window storage of earlier versions. */
function setUp(file: string | null | Error, old: Record<string, string> = {}, starting = STARTING_SETTINGS) {
  const world = { file, old: new Map(Object.entries(old)), failures: [] as SettingsFailure[], writeError: null as object | null };
  const platform = {
    readProgramFile: async () => {
      if (world.file instanceof Error) throw world.file;
      return world.file;
    },
    writeSettings: async (content: string) => {
      if (world.writeError) throw world.writeError;
      world.file = content;
    },
  };
  const storage = { getItem: (key: string) => world.old.get(key) ?? null, removeItem: (key: string) => void world.old.delete(key) };
  return { world, load: () => SettingsStore.load(platform, starting, storage, (failure) => world.failures.push(failure)) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('options chosen by the person', () => {
  it('are read as they were written', () => {
    expect(readChoices(serializeChoices(MINE))).toEqual(MINE);
  });

  it('a value that is not valid is as if it were not there, without rejecting the others', () => {
    expect(readChoices('{"language":"xx","theme":"dark","mode":3,"new_project":{"method":"nominal","attached_obstacles":"no"}}')).toEqual({ theme: 'dark', new_project: { method: 'nominal' } });
    for (const text of ['', '{', '[]', 'null']) expect(readChoices(text)).toBeNull();
  });

  it('without a file, the starting ones apply, and none is created until there is something to store', async () => {
    const { world, load } = setUp(null);
    const store = await load();
    expect(store.value).toEqual(STARTING_SETTINGS);
    await settle();
    expect(world.file).toBeNull();
    store.change({ theme: 'dark' });
    await settle();
    expect(JSON.parse(world.file as unknown as string)).toEqual({ schema_version: 1, theme: 'dark' });
  });

  it('only what changes is stored, so a starting value that changes later reaches whoever did not choose another', async () => {
    const { world, load } = setUp(null);
    const store = await load();
    store.change({ new_project: { ...store.value.new_project, method: 'nominal' } });
    store.change({ updates: { ...store.value.updates, last_check: '2026-03-09' } });
    await settle();
    expect(readChoices(world.file as unknown as string)).toEqual({ new_project: { method: 'nominal' }, updates: { last_check: '2026-03-09' } });
    const later = { ...STARTING_SETTINGS, theme: 'dark' as const, new_project: { ...STARTING_SETTINGS.new_project, method: 'verification' as const, attached_obstacles: true } };
    expect((await setUp(world.file, {}, later).load()).value).toMatchObject({ theme: 'dark', new_project: { method: 'nominal', attached_obstacles: true } });
  });

  it('an option can go back to its starting value', async () => {
    const { world, load } = setUp(serializeChoices(MINE));
    const store = await load();
    store.change({ theme: STARTING_SETTINGS.theme, new_project: STARTING_SETTINGS.new_project });
    await settle();
    expect((await setUp(world.file).load()).value).toMatchObject({ theme: STARTING_SETTINGS.theme, new_project: STARTING_SETTINGS.new_project, language: 'en' });
  });

  it('a file that cannot be read is not overwritten, and it is said', async () => {
    for (const file of ['{ "language": "en"', new Error('locked')]) {
      const { world, load } = setUp(file);
      const store = await load();
      store.reportUnreadable();
      store.change({ theme: 'dark' });
      await settle();
      expect(store.value.theme).toBe('dark');
      expect(world.file).toBe(file);
      expect(world.failures).toEqual(['not_readable']);
    }
  });

  it('if it cannot be written, it is said once', async () => {
    const { world, load } = setUp(serializeChoices(MINE));
    const store = await load();
    world.writeError = { code: 'write', detail: 'denied' };
    store.change({ theme: 'light' });
    store.change({ theme: 'dark' });
    await settle();
    expect(world.failures).toEqual(['not_written']);
  });
});

describe('options of the versions up to 0.2.12, in the window storage', () => {
  const OLD = {
    'rail-gauging-kit.language': 'en', 'rail-gauging-kit.theme': 'dark', 'rail-gauging-kit.mode': 'experimental',
    'rail-gauging-kit.newProject': '{"method":"nominal"}',
    'rail-gauging-kit.updates': '{"automatic":false,"lastCheck":"2026-03-09","remindOn":null,"skippedVersion":"0.2.12"}',
  };

  it('move to the file', async () => {
    const { world, load } = setUp(null, OLD);
    await load();
    expect(world.file).toBe(serializeChoices(MINE));
    expect(world.old.size).toBe(0);
  });

  it('are kept if the file could not be written, and do not replace one that exists', async () => {
    const failing = setUp(null, OLD);
    failing.world.writeError = { code: 'write', detail: '' };
    expect((await failing.load()).value.theme).toBe('dark');
    expect(failing.world.old.size).toBe(5);
    expect((await setUp('{}', OLD).load()).value).toEqual(STARTING_SETTINGS);
  });
});

describe('default files', () => {
  const text = (name: string) => readFileSync(new URL(`../defaultdata/${name}`, import.meta.url), 'utf8');
  const having = (change: Partial<Record<ProgramFile, string | null>>) => {
    const files: Record<ProgramFile, string | null> = { settings: null, default_settings: text(DEFAULT_SETTINGS), default_gauges: text(DEFAULT_GAUGES), default_track: text(DEFAULT_TRACK), ...change };
    return { readProgramFile: async (file: ProgramFile) => files[file] };
  };

  it('those of the repository are read', async () => {
    expect(await readDefaultCollections(having({}))).toMatchObject({ ok: true });
    expect(await readDefaultSettings(having({}))).toEqual({ ok: true, content: STARTING_SETTINGS });
  });

  it('if one is missing or damaged, it is said which one', async () => {
    expect(await readDefaultCollections(having({ default_gauges: null }))).toMatchObject({ ok: false, file: DEFAULT_GAUGES });
    expect(await readDefaultCollections(having({ default_track: '{' }))).toMatchObject({ ok: false, file: DEFAULT_TRACK });
    expect(await readDefaultCollections(having({ default_track: '{"schema_version":5,"groups":[]}' }))).toMatchObject({ ok: false, file: DEFAULT_TRACK });
    expect(await readDefaultSettings(having({ default_settings: null }))).toMatchObject({ ok: false, file: DEFAULT_SETTINGS });
  });

  it('the starting options must be all there and valid, and those that are not are named', () => {
    const { language: _, ...rest } = JSON.parse(text(DEFAULT_SETTINGS));
    expect(readStartingSettings(JSON.stringify({ ...rest, new_project: { ...rest.new_project, method: 'x' }, updates: {} }))).toEqual({ ok: false, missing: ['language', 'new_project.method', 'updates.automatic'] });
    expect(readStartingSettings('{')).toBeNull();
  });

  it('the installer carries all of them, and nothing else, in the folder defaultdata', () => {
    const { bundle } = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8')) as { bundle: { resources: Record<string, string> } };
    const names = readdirSync(new URL('../defaultdata', import.meta.url)).sort();
    expect(names).toEqual([DEFAULT_GAUGES, DEFAULT_SETTINGS, DEFAULT_TRACK]);
    expect(bundle.resources).toEqual(Object.fromEntries(names.map((name) => [`../defaultdata/${name}`, `defaultdata/${name}`])));
  });
});
