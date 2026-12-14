// The only part of the interface that talks to the desktop side (CLAUDE.md, rule 2): dialogs, files, questions, theme and window closing. Behind this
// interface, so that it can be replaced in tests or in the browser.

export interface FileFilter {
  name: string;
  extensions: string[];
}

/** Error of a file: a code (read, write) and the system detail. */
export interface PlatformError {
  code: string;
  detail: string;
}

export interface Platform {
  /** Windows dialog to open; null if cancelled. */
  chooseToOpen(title: string, filters: FileFilter[]): Promise<string | null>;
  /** Windows dialog to save; null if cancelled. */
  chooseToSave(title: string, suggested: string, filters: FileFilter[]): Promise<string | null>;
  read(filePath: string): Promise<string>;
  /** Atomic write: if it fails, the previous file stays intact. */
  write(filePath: string, content: string): Promise<void>;
  ask(text: string, title: string): Promise<boolean>;
  /** Theme of the window title bar; null, that of Windows. */
  setWindowTheme(theme: 'light' | 'dark' | null): void;
  /** Before closing the window: if `canClose` returns false, it is not closed. */
  onClose(canClose: () => Promise<boolean>): void;
}

export function isPlatformError(e: unknown): e is PlatformError {
  return typeof e === 'object' && e !== null && 'code' in e && 'detail' in e;
}
