// Platform to see the interface in a browser, without the desktop application: it is useful for developing and testing it, also in the published
// preview. It does not open or save files, nor can it prevent the tab from closing. Questions are asked with a window of the page itself, because
// where the preview is published the browser dialog boxes do not work.
import type { Platform } from './platform';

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

export function browserPlatform(buttons: () => BrowserTexts): Platform {
  const withoutFiles = () => Promise.reject({ code: 'no_files', detail: '' });
  return {
    chooseToOpen: () => withoutFiles(),
    chooseToSave: () => withoutFiles(),
    read: () => withoutFiles(),
    write: () => withoutFiles(),
    ask: (text) => askInPage(text, buttons()),
    setWindowTheme() {},
    onClose() {},
  };
}
