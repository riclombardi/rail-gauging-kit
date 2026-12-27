// Platform of the desktop application: commands of src-tauri, tauri-plugin-dialog and tauri-plugin-updater.
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { documentDir, join } from '@tauri-apps/api/path';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { check, type Update } from '@tauri-apps/plugin-updater';
import type { AvailableUpdate, FileFilter, Platform } from './platform';

/** Milliseconds waiting for the answer about new versions. */
const CHECK_TIMEOUT = 20_000;

const tauriFilters = (filters: FileFilter[]) => filters.map((f) => ({ name: f.name, extensions: f.extensions }));

function availableUpdate(update: Update): AvailableUpdate {
  return {
    installedVersion: update.currentVersion,
    version: update.version,
    formats: update.rawJson.formats,
    async install(onProgress) {
      let total: number | undefined;
      let downloaded = 0;
      try {
        await update.downloadAndInstall((event) => {
          if (event.event === 'Started') total = event.data.contentLength;
          if (event.event === 'Progress') downloaded += event.data.chunkLength;
          onProgress(total ? Math.min(downloaded / total, 1) : null);
        });
      } catch (e) {
        throw { code: 'update', detail: String(e) };
      }
    },
  };
}

export function tauriPlatform(): Platform {
  let windowTitle = ''; // the sections give it every time they are painted
  return {
    async chooseToOpen(title, folder, filters) {
      const filePath = await open({ title: title, ...(folder === null ? {} : { defaultPath: folder }), multiple: false, directory: false, filters: tauriFilters(filters) });
      return typeof filePath === 'string' ? filePath : null;
    },
    async chooseToSave(title, folder, suggested, filters) {
      return (await save({ title: title, defaultPath: folder === null ? suggested : await join(folder, suggested), filters: tauriFilters(filters) })) ?? null;
    },
    read: (filePath) => invoke<string>('read_file', { filePath }),
    exists: (filePath) => invoke<boolean>('file_exists', { filePath }),
    documentsFolder: documentDir,
    userDataFolder: () => invoke<string>('user_data_folder'),
    write: (filePath, content) => invoke<void>('write_file', { filePath, content }),
    readProgramFile: (file) => invoke<string | null>('read_program_file', { file }),
    writeSettings: (content) => invoke<void>('write_settings', { content }),
    ask: (text, title) => ask(text, { title: title, kind: 'warning' }),
    setWindowTitle(title) {
      if (title === windowTitle) return;
      windowTitle = title;
      void getCurrentWindow().setTitle(title);
    },
    setWindowTheme(theme) {
      void getCurrentWindow().setTheme(theme);
    },
    onClose(canClose) {
      void getCurrentWindow().onCloseRequested(async (event) => {
        if (!(await canClose())) event.preventDefault();
      });
    },
    version: getVersion,
    async checkUpdate() {
      const update = await check({ timeout: CHECK_TIMEOUT });
      return update && availableUpdate(update);
    },
  };
}

/** Is the page running inside the desktop application? */
export function inTauri(): boolean {
  return '__TAURI_INTERNALS__' in window;
}
