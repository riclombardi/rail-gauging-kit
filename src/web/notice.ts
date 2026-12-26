// Notice in a window of the page, with a single button to close it.
import { el } from './dom';
import { t } from './i18n/i18n';

export function showNotice(text: string): void {
  const close = el('button', { type: 'button', class: 'main' }, t('questions.accept'));
  const dialog = el('dialog', { class: 'question' }, el('p', {}, text), el('div', { class: 'buttons' }, close));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
