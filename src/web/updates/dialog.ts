// Window that announces a new version: the installed and the new one, installing it now or when to be reminded. While it downloads, the window shows
// the progress and cannot be closed; if the installation fails, it says so and the choices are available again.
import { isPlatformError, type AvailableUpdate } from '../../platform/platform';
import { el } from '../dom';
import { t } from '../i18n/i18n';
import { changedFormats } from './formats';
import { REMINDERS, type Reminder } from './schedule';

const FAILURES = ['simulated'];

function failureText(e: unknown): string {
  if (isPlatformError(e) && FAILURES.includes(e.code)) return t(`updates.${e.code}`);
  return t('updates.couldNotInstall', { detail: isPlatformError(e) ? e.detail : String(e) });
}

/**
 * `canClose` asks about unsaved changes before starting, because installing closes the application. Without reminders (the automatic search is off)
 * the window only offers installing or closing.
 */
export function announceUpdate(update: AvailableUpdate, withReminders: boolean, canClose: () => Promise<boolean>): Promise<Reminder | null> {
  return new Promise((resolve) => {
    // Closing the window with Escape is the same as asking for the reminder tomorrow.
    let choice: Reminder | null = withReminders ? 'tomorrow' : null;
    let installing = false;

    const button = (text: string, onClick: () => void, className?: string) => {
      const b = el('button', { type: 'button', class: className }, text);
      b.addEventListener('click', onClick);
      return b;
    };
    const install = button(t('updates.install'), () => void start(), 'main');
    const others = withReminders
      ? REMINDERS.map((r) => button(t(`updates.reminders.${r}`), () => { choice = r; dialog.close(); }))
      : [button(t('updates.close'), () => dialog.close())];
    const buttons = el('div', { class: 'stacked-buttons' }, install, ...others);
    const bar = el('progress', { 'aria-label': t('updates.downloading') });
    const progress = el('div', { class: 'update-progress', hidden: true }, el('span', {}, t('updates.downloading')), bar);
    const failure = el('p', { class: 'update-failure', role: 'alert', hidden: true });
    const changed = changedFormats(update.formats);
    const dialog = el('dialog', { class: 'question update', 'aria-labelledby': 'update-title' },
      el('h2', { id: 'update-title' }, t('updates.title')),
      el('dl', { class: 'update-versions' },
        el('dt', {}, t('updates.installed')), el('dd', {}, update.installedVersion),
        el('dt', {}, t('updates.available')), el('dd', {}, update.version)),
      changed.length > 0 && el('p', { class: 'update-formats' }, t('updates.formats', { files: changed.map((kind) => t(`updates.files.${kind}`)).join(', ') })),
      el('p', {}, t('updates.question')),
      progress, failure, buttons);

    const setInstalling = (value: boolean) => {
      installing = value;
      buttons.hidden = value;
      progress.hidden = !value;
    };
    async function start(): Promise<void> {
      if (installing) return;
      installing = true;
      failure.hidden = true;
      if (!(await canClose())) {
        installing = false;
        return;
      }
      bar.removeAttribute('value');
      setInstalling(true);
      try {
        await update.install((fraction) => {
          if (fraction === null) bar.removeAttribute('value');
          else bar.value = fraction;
        });
      } catch (e) {
        failure.textContent = failureText(e);
        failure.hidden = false;
        setInstalling(false);
      }
    }

    // The engine closes the dialog on the second Escape even if the first one was prevented, so the key itself is stopped. In the document, because
    // with the buttons hidden the focus is no longer inside the dialog.
    const stopEscape = (e: KeyboardEvent) => {
      if (installing && e.key === 'Escape') e.preventDefault();
    };
    document.addEventListener('keydown', stopEscape, true);
    dialog.addEventListener('cancel', (e) => {
      if (installing) e.preventDefault();
    });
    dialog.addEventListener('close', () => {
      document.removeEventListener('keydown', stopEscape, true);
      dialog.remove();
      resolve(choice);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
