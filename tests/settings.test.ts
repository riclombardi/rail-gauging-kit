import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProgramFile } from '../src/platform/platform';
import { DEFAULT_GAUGES, DEFAULT_TRACK, readDefaults } from '../src/web/defaults';
import { INITIAL_SETTINGS, SettingsStore, readSettings, serializeSettings, type Settings, type SettingsFailure } from '../src/web/settings/store';

const MINE: Settings = {
  ...INITIAL_SETTINGS, language: 'en', theme: 'dark', mode: 'experimental',
  new_project: { ...INITIAL_SETTINGS.new_project, method: 'nominal' }, updates: { automatic: false, last_check: '2026-03-09', remind_on: null, skipped_version: '0.2.12' },
};

/** The application folder, with its options file, and the window storage of earlier versions. */
function setUp(file: string | null | Error, old: Record<string, string> = {}) {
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
  return { world, load: () => SettingsStore.load(platform, storage, (failure) => world.failures.push(failure)) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('options file', () => {
  it('is read as it was written', () => {
    expect(readSettings(serializeSettings(MINE))).toEqual(MINE);
  });

  it('a value that is not valid, or is missing, takes its starting one, without rejecting the others', () => {
    expect(readSettings('{"language":"xx","theme":"dark","mode":3,"new_project":{"method":"nominal"}}')).toEqual({
      ...INITIAL_SETTINGS, theme: 'dark', new_project: { ...INITIAL_SETTINGS.new_project, method: 'nominal' },
    });
    for (const text of ['', '{', '[]', 'null']) expect(readSettings(text)).toBeNull();
  });

  it('if there is none, it is created with the starting options', async () => {
    const { world, load } = setUp(null);
    expect((await load()).value).toEqual(INITIAL_SETTINGS);
    expect(world.file).toBe(serializeSettings(INITIAL_SETTINGS));
  });

  it('each change is stored', async () => {
    const { world, load } = setUp(serializeSettings(MINE));
    const store = await load();
    store.change({ theme: 'light' });
    store.change({ language: 'es' });
    await settle();
    expect(readSettings(world.file as string)).toEqual({ ...MINE, theme: 'light', language: 'es' });
  });

  it('one that cannot be read is not overwritten, and it is said', async () => {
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
    const { world, load } = setUp(serializeSettings(MINE));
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
    'rail-gauging-kit.newProject': JSON.stringify(MINE.new_project),
    'rail-gauging-kit.updates': '{"automatic":false,"lastCheck":"2026-03-09","remindOn":null,"skippedVersion":"0.2.12"}',
  };

  it('move to the file', async () => {
    const { world, load } = setUp(null, OLD);
    expect((await load()).value).toEqual(MINE);
    expect(world.file).toBe(serializeSettings(MINE));
    expect(world.old.size).toBe(0);
  });

  it('are kept if the file could not be written, and do not replace one that exists', async () => {
    const failing = setUp(null, OLD);
    failing.world.writeError = { code: 'write', detail: '' };
    expect((await failing.load()).value).toEqual(MINE);
    expect(failing.world.old.size).toBe(5);
    expect((await setUp(serializeSettings(INITIAL_SETTINGS), OLD).load()).value).toEqual(INITIAL_SETTINGS);
  });
});

describe('default collections', () => {
  const data = (name: string) => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');
  const having = (change: Partial<Record<ProgramFile, string | null>>) => {
    const files: Record<ProgramFile, string | null> = { settings: null, default_gauges: data(DEFAULT_GAUGES), default_track: data(DEFAULT_TRACK), ...change };
    return readDefaults({ readProgramFile: async (file) => files[file] });
  };

  it('those of the repository are read', async () => {
    expect(await having({})).toMatchObject({ ok: true });
  });

  it('if one is missing or damaged, it is said which one', async () => {
    expect(await having({ default_gauges: null })).toMatchObject({ ok: false, file: DEFAULT_GAUGES });
    expect(await having({ default_track: '{' })).toMatchObject({ ok: false, file: DEFAULT_TRACK });
    expect(await having({ default_track: '{"schema_version":5,"groups":[]}' })).toMatchObject({ ok: false, file: DEFAULT_TRACK });
  });

  it('the installer carries them, in the data folder', () => {
    const { bundle } = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8')) as { bundle: { resources: Record<string, string> } };
    expect(bundle.resources).toEqual({ [`../data/${DEFAULT_GAUGES}`]: `data/${DEFAULT_GAUGES}`, [`../data/${DEFAULT_TRACK}`]: `data/${DEFAULT_TRACK}` });
  });
});
