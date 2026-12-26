// The options of the application, in the file `settings.json` of its folder (in a browser, in the window storage). It is readable JSON that can be
// edited by hand, so reading is tolerant: a value that is missing or not valid takes its starting one, without rejecting the others.
import { NEW_PROJECT_OPTIONS, readNewProjectOptions, type NewProjectOptions } from '../../core/infrastructure/newProjectOptions';
import type { Platform } from '../../platform/platform';
import { isLanguage, type Language } from '../i18n/i18n';
import { isMode, type Mode } from '../mode';
import { isTheme, type Theme } from '../theme';
import { INITIAL_PREFERENCES, readPreferences, type UpdatePreferences } from '../updates/schedule';

export interface Settings {
  readonly schema_version: 1;
  readonly language: Language;
  readonly theme: Theme;
  readonly mode: Mode;
  readonly new_project: NewProjectOptions;
  readonly updates: UpdatePreferences;
}

/** With no choice made: Spanish, the theme of the system and the normal mode, with the libraries read-only. */
export const INITIAL_SETTINGS: Settings = { schema_version: 1, language: 'es', theme: 'system', mode: 'normal', new_project: NEW_PROJECT_OPTIONS, updates: INITIAL_PREFERENCES };

const valid = <T extends string>(x: unknown, is: (x: string) => x is T, starting: T): T => (typeof x === 'string' && is(x) ? x : starting);

function settingsFrom(o: Record<string, unknown>): Settings {
  return {
    schema_version: 1,
    language: valid(o.language, isLanguage, INITIAL_SETTINGS.language),
    theme: valid(o.theme, isTheme, INITIAL_SETTINGS.theme),
    mode: valid(o.mode, isMode, INITIAL_SETTINGS.mode),
    new_project: readNewProjectOptions(o.new_project),
    updates: readPreferences(o.updates),
  };
}

/** The settings of a file; null if it is not a JSON object. */
export function readSettings(text: string): Settings | null {
  try {
    const raw: unknown = JSON.parse(text);
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? settingsFrom(raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const serializeSettings = (s: Settings): string => JSON.stringify(s, null, 2) + '\n';

/** The window storage, where the versions up to 0.2.12 kept each option under its own key. */
export type OldStorage = Pick<Storage, 'getItem' | 'removeItem'>;
const OLD_KEYS = { language: 'rail-gauging-kit.language', theme: 'rail-gauging-kit.theme', mode: 'rail-gauging-kit.mode', new_project: 'rail-gauging-kit.newProject', updates: 'rail-gauging-kit.updates' } as const;

function parsed(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
}

/** The options kept by those versions, or null if there are none. */
function oldSettings(storage: OldStorage): Settings | null {
  const text = (key: keyof typeof OLD_KEYS) => storage.getItem(OLD_KEYS[key]);
  if (Object.values(OLD_KEYS).every((key) => storage.getItem(key) === null)) return null;
  const updates = (parsed(text('updates')) ?? {}) as Record<string, unknown>;
  return settingsFrom({
    language: text('language'), theme: text('theme'), mode: text('mode'), new_project: parsed(text('new_project')),
    updates: { automatic: updates.automatic, last_check: updates.lastCheck, remind_on: updates.remindOn, skipped_version: updates.skippedVersion },
  });
}

export type SettingsFailure = 'not_readable' | 'not_written';

export class SettingsStore {
  private pending: Promise<void> = Promise.resolve();
  private failed = false;

  private constructor(
    private readonly platform: Pick<Platform, 'writeSettings'>,
    private current: Settings,
    /** False if there is a file that could not be read: it is not overwritten, because it may have been edited by hand and only lack a comma. */
    private readonly writable: boolean,
    private readonly onFailure: (failure: SettingsFailure, detail: string) => void,
  ) {}

  /** Reads the file or, if there is none, takes the options from where earlier versions kept them. */
  static async load(platform: Pick<Platform, 'readProgramFile' | 'writeSettings'>, storage: OldStorage | null, onFailure: (failure: SettingsFailure, detail: string) => void): Promise<SettingsStore> {
    let text: string | null;
    try {
      text = await platform.readProgramFile('settings');
    } catch {
      return new SettingsStore(platform, INITIAL_SETTINGS, false, onFailure);
    }
    if (text !== null) {
      const settings = readSettings(text);
      return new SettingsStore(platform, settings ?? INITIAL_SETTINGS, settings !== null, onFailure);
    }
    const old = storage && oldSettings(storage);
    const store = new SettingsStore(platform, old ?? INITIAL_SETTINGS, true, onFailure);
    // the file is there from the first startup, to be found; the old options are only removed once they are safe in it
    store.write();
    await store.pending;
    if (old && storage && !store.failed) for (const key of Object.values(OLD_KEYS)) storage.removeItem(key);
    return store;
  }

  get value(): Settings {
    return this.current;
  }

  /** Tells the user if the file that exists could not be read; it is asked for when there is already a window to say it in. */
  reportUnreadable(): void {
    if (!this.writable) this.onFailure('not_readable', '');
  }

  change(part: Partial<Omit<Settings, 'schema_version'>>): void {
    this.current = { ...this.current, ...part };
    if (this.writable) this.write();
  }

  /** One write after another, so that the last one is the one that stays. If they fail, it is only said the first time. */
  private write(): void {
    const content = serializeSettings(this.current);
    this.pending = this.pending.then(() => this.platform.writeSettings(content)).then(
      () => { this.failed = false; },
      (e: unknown) => {
        if (!this.failed) this.onFailure('not_written', typeof e === 'object' && e !== null && 'detail' in e ? String(e.detail) : String(e));
        this.failed = true;
      },
    );
  }
}
