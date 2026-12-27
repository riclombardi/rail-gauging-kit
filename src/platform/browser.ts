// Platform to see the interface in a browser, without the desktop application: it is useful for developing and testing it, also in the published
// preview. It does not open or save files, nor can it prevent the tab from closing. Questions are asked with a window of the page itself, because
// where the preview is published the browser dialog boxes do not work. The search for updates is simulated: it always finds a later version, whose
// download advances and installs nothing.
import gauges from '../../DefaultData/default.gauge.json';
import overhead from '../../DefaultData/default.overhead.json';
import startingSettings from '../../DefaultData/default.settings.json';
import trackParameters from '../../DefaultData/default.track.json';
import { version as packageVersion } from '../../package.json';
import type { AvailableUpdate, Platform, ProgramFile } from './platform';

/**
 * Texts of the question buttons; they are supplied by the interface, which has the translations. They are requested in each question, because the
 * language may change while the application is open.
 */
export interface BrowserTexts {
  yes: string;
  no: string;
}

function askInPage(text: string, buttons: BrowserTexts): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'question';
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    const row = document.createElement('div');
    row.className = 'buttons';
    const create = (label: string, response: boolean, main: boolean) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (main) b.className = 'main';
      b.addEventListener('click', () => dialog.close(response ? 'yes' : 'no'));
      return b;
    };
    row.append(create(buttons.no, false, false), create(buttons.yes, true, true));
    dialog.append(paragraph, row);
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'yes');
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

function simulatedUpdate(): AvailableUpdate {
  const [first, second, third] = packageVersion.split('.').map(Number);
  return {
    installedVersion: packageVersion,
    version: `${first}.${second}.${third! + 1}`,
    formats: null,
    async install(onProgress) {
      for (let step = 0; step <= 20; step++) {
        onProgress(step / 20);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw { code: 'simulated', detail: '' };
    },
  };
}

/** In place of the options file, the window storage; if it is not available, the options last until closing. */
const SETTINGS_KEY = 'rail-gauging-kit.settings';
function storedSettings(): string | null {
  try {
    return localStorage.getItem(SETTINGS_KEY);
  } catch {
    return null;
  }
}
function storeSettings(content: string): void {
  try {
    localStorage.setItem(SETTINGS_KEY, content);
  } catch {
    /* no storage */
  }
}

const PROGRAM_FILES: Record<ProgramFile, () => string | null> = {
  settings: storedSettings,
  default_settings: () => JSON.stringify(startingSettings),
  default_gauges: () => JSON.stringify(gauges),
  default_track: () => JSON.stringify(trackParameters),
  default_overhead: () => JSON.stringify(overhead),
};

export function browserPlatform(buttons: () => BrowserTexts): Platform {
  const withoutFiles = () => Promise.reject({ code: 'no_files', detail: '' });
  return {
    chooseToOpen: () => withoutFiles(),
    chooseToSave: () => withoutFiles(),
    read: () => withoutFiles(),
    exists: () => withoutFiles(),
    documentsFolder: async () => null,
    userDataFolder: async () => null,
    write: () => withoutFiles(),
    readProgramFile: async (file) => PROGRAM_FILES[file](),
    writeSettings: async (content) => storeSettings(content),
    ask: (text) => askInPage(text, buttons()),
    setWindowTitle(title) {
      document.title = title;
    },
    setWindowTheme() {},
    onClose() {},
    version: async () => packageVersion,
    checkUpdate: async () => simulatedUpdate(),
  };
}
