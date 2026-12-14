// Platform of the desktop application: commands of src-tauri and tauri-plugin-dialog.
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import type { FileFilter, Platform } from './platform';

const tauriFilters = (filters: FileFilter[]) => filters.map((f) => ({ name: f.name, extensions: f.extensions }));

export function tauriPlatform(): Platform {
  return {
    async chooseToOpen(title, filters) {
      const filePath = await open({ title: title, multiple: false, directory: false, filters: tauriFilters(filters) });
      return typeof filePath === 'string' ? filePath : null;
    },
    async chooseToSave(title, suggested, filters) {
      return (await save({ title: title, defaultPath: suggested, filters: tauriFilters(filters) })) ?? null;
    },
    read: (filePath) => invoke<string>('read_file', { filePath }),
    write: (filePath, content) => invoke<void>('write_file', { filePath, content }),
    ask: (text, title) => ask(text, { title: title, kind: 'warning' }),
    setWindowTheme(theme) {
      void getCurrentWindow().setTheme(theme);
    },
    onClose(canClose) {
      void getCurrentWindow().onCloseRequested(async (event) => {
        if (!(await canClose())) event.preventDefault();
      });
    },
  };
}

/** Is the page running inside the desktop application? */
export function inTauri(): boolean {
  return '__TAURI_INTERNALS__' in window;
}
