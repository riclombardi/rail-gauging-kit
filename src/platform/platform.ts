// The only part of the interface that talks to the desktop side (CLAUDE.md, rule 2): dialogs, files, questions, theme, window closing and updates. Behind this
// interface, so that it can be replaced in tests or in the browser.

export interface FileFilter {
  name: string;
  extensions: string[];
}

/** Error of the desktop side: a code (read, write, update) and the system detail. */
export interface PlatformError {
  code: string;
  detail: string;
}

/** A published version later than the installed one. */
export interface AvailableUpdate {
  installedVersion: string;
  version: string;
  /** The `schema_version` it reads of each kind of file, as published; it may be missing. */
  formats: unknown;
  /**
   * Downloads it, checks its signature and installs it, which closes the application and opens the new one. `onProgress` receives the downloaded
   * fraction, or null if the size is not known.
   */
  install(onProgress: (fraction: number | null) => void): Promise<void>;
}

/** The files the application keeps in its folder: the options the person has chosen and the default files (starting options and collections). */
export type ProgramFile = 'settings' | 'default_settings' | 'default_gauges' | 'default_track' | 'default_overhead';

export interface Platform {
  /** Windows dialog to open, which starts in `folder` (null, in the one Windows chooses); null if cancelled. */
  chooseToOpen(title: string, folder: string | null, filters: FileFilter[]): Promise<string | null>;
  /** Windows dialog to save, which starts in `folder` with the name `suggested`; null if cancelled. */
  chooseToSave(title: string, folder: string | null, suggested: string, filters: FileFilter[]): Promise<string | null>;
  read(filePath: string): Promise<string>;
  /** Does this file or folder exist? */
  exists(filePath: string): Promise<boolean>;
  /** The documents folder of the person, wherever Windows has it. */
  documentsFolder(): Promise<string | null>;
  /** The `UserData` folder of the application, for the options and the collections of the person. It is created if it does not exist. */
  userDataFolder(): Promise<string | null>;
  /** Atomic write: if it fails, the previous file stays intact. */
  write(filePath: string, content: string): Promise<void>;
  /** A file of the application folder; null if it does not exist. */
  readProgramFile(file: ProgramFile): Promise<string | null>;
  /** Atomic write of the options. */
  writeSettings(content: string): Promise<void>;
  ask(text: string, title: string): Promise<boolean>;
  /** Title of the window. */
  setWindowTitle(title: string): void;
  /** Theme of the window title bar; null, that of Windows. */
  setWindowTheme(theme: 'light' | 'dark' | null): void;
  /** Before closing the window: if `canClose` returns false, it is not closed. */
  onClose(canClose: () => Promise<boolean>): void;
  /** Version of the application. */
  version(): Promise<string>;
  /** Asks the internet for a later version; null if there is none. It fails without a connection. */
  checkUpdate(): Promise<AvailableUpdate | null>;
}

export function isPlatformError(e: unknown): e is PlatformError {
  return typeof e === 'object' && e !== null && 'code' in e && 'detail' in e;
}
