// The options of the application. There are two files in its folder: `DefaultData/default.settings.json`, installed with it, has the starting value of
// every option, and `UserData/settings.json` only what the person has chosen, which prevails. So a starting value that changes in a later version reaches
// whoever has not chosen another. Both are readable JSON; the second one can be edited by hand, so reading it is tolerant: what is not valid is as if
// it were not there. In a browser, the window storage takes the place of `settings.json`.
import { NEW_PROJECT_KEYS, newProjectChoices, type NewProjectOptions } from '../../core/infrastructure/newProjectOptions';
import type { Platform } from '../../platform/platform';
import { isLanguage, type Language } from '../i18n/i18n';
import { isMode, type Mode } from '../mode';
import { isTheme, type Theme } from '../theme';
import { NO_HISTORY, preferenceChoices, type UpdatePreferences } from '../updates/schedule';

const SCHEMA_VERSION = 1;

export interface Settings {
  readonly language: Language;
  readonly theme: Theme;
  readonly mode: Mode;
  readonly new_project: NewProjectOptions;
  readonly updates: UpdatePreferences;
  /** The last folder a project was opened from or saved in; null if none yet. The application remembers it, and it has no starting value. */
  readonly last_folder: string | null;
}

/** The options chosen, which may be only some of them. */
export interface Choices {
  language?: Language;
  theme?: Theme;
  mode?: Mode;
  new_project?: Partial<NewProjectOptions>;
  updates?: Partial<UpdatePreferences>;
  last_folder?: string | null;
}

function choicesFrom(o: Record<string, unknown>): Choices {
  const { language, theme, mode, last_folder } = o;
  const newProject = newProjectChoices(o.new_project);
  const updates = preferenceChoices(o.updates);
  return {
    ...(typeof language === 'string' && isLanguage(language) ? { language } : {}),
    ...(typeof theme === 'string' && isTheme(theme) ? { theme } : {}),
    ...(typeof mode === 'string' && isMode(mode) ? { mode } : {}),
    ...(Object.keys(newProject).length > 0 ? { new_project: newProject } : {}),
    ...(Object.keys(updates).length > 0 ? { updates } : {}),
    ...(typeof last_folder === 'string' && last_folder !== '' ? { last_folder } : {}),
  };
}

/** The valid options of a file; null if it is not a JSON object. */
export function readChoices(text: string): Choices | null {
  try {
    const raw: unknown = JSON.parse(text);
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? choicesFrom(raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const serializeChoices = (c: Choices): string => JSON.stringify({ schema_version: SCHEMA_VERSION, ...c }, null, 2) + '\n';

/** The starting options, from the text of their file, or the names of those that are missing or not valid. Null if it is not a JSON object. */
export function readStartingSettings(text: string): { ok: true; settings: Settings } | { ok: false; missing: string[] } | null {
  const c = readChoices(text);
  if (c === null) return null;
  const { language, theme, mode, new_project = {}, updates = {} } = c;
  const missing = [
    ...Object.entries({ language, theme, mode }).filter(([, value]) => value === undefined).map(([key]) => key),
    ...NEW_PROJECT_KEYS.filter((key) => new_project[key] === undefined).map((key) => `new_project.${key}`),
    ...(updates.automatic === undefined ? ['updates.automatic'] : []),
  ];
  if (!language || !theme || !mode || missing.length > 0) return { ok: false, missing };
  return { ok: true, settings: { language, theme, mode, new_project: new_project as NewProjectOptions, updates: { ...NO_HISTORY, automatic: updates.automatic! }, last_folder: null } };
}

const merge = (starting: Settings, c: Choices): Settings => ({
  ...starting, ...c,
  new_project: { ...starting.new_project, ...c.new_project },
  updates: { ...starting.updates, ...c.updates },
});

/** The entries of `fresh` that change `current`. */
const changed = <T extends object>(current: T, fresh: T): Partial<T> =>
  Object.fromEntries(Object.entries(fresh).filter(([key, value]) => current[key as keyof T] !== value)) as Partial<T>;

export type SettingsFailure = 'not_readable' | 'not_written';

export class SettingsStore {
  private pending: Promise<void> = Promise.resolve();
  private failed = false;

  private constructor(
    private readonly platform: Pick<Platform, 'writeSettings'>,
    private readonly starting: Settings,
    private choices: Choices,
    /** False if there is a file that could not be read: it is not overwritten, because it may have been edited by hand and only lack a comma. */
    private readonly writable: boolean,
    private readonly onFailure: (failure: SettingsFailure, detail: string) => void,
  ) {}

  /** Reads what the person has chosen; without a file, nothing yet. */
  static async load(platform: Pick<Platform, 'readProgramFile' | 'writeSettings'>, starting: Settings, onFailure: (failure: SettingsFailure, detail: string) => void): Promise<SettingsStore> {
    try {
      const text = await platform.readProgramFile('settings');
      const choices = text === null ? {} : readChoices(text);
      return new SettingsStore(platform, starting, choices ?? {}, choices !== null, onFailure);
    } catch {
      return new SettingsStore(platform, starting, {}, false, onFailure);
    }
  }

  get value(): Settings {
    return merge(this.starting, this.choices);
  }

  /** Tells the user if the file that exists could not be read; it is asked for when there is already a window to say it in. */
  reportUnreadable(): void {
    if (!this.writable) this.onFailure('not_readable', '');
  }

  /** Stores what changes, and only that: the rest keeps following the starting options. */
  change(part: Partial<Settings>): void {
    const { new_project, updates, ...single } = part;
    const { value } = this;
    this.choices = {
      ...this.choices, ...single,
      ...(new_project ? { new_project: { ...this.choices.new_project, ...changed(value.new_project, new_project) } } : {}),
      ...(updates ? { updates: { ...this.choices.updates, ...changed(value.updates, updates) } } : {}),
    };
    if (this.writable) this.write();
  }

  /** One write after another, so that the last one is the one that stays. If they fail, it is only said the first time. */
  private write(): void {
    const content = serializeChoices(this.choices);
    this.pending = this.pending.then(() => this.platform.writeSettings(content)).then(
      () => { this.failed = false; },
      (e: unknown) => {
        if (!this.failed) this.onFailure('not_written', typeof e === 'object' && e !== null && 'detail' in e ? String(e.detail) : String(e));
        this.failed = true;
      },
    );
  }
}
