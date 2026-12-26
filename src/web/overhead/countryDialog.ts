// Window that asks for the country to add to a collection of overhead contact lines, among those that are not in it yet.
import { el } from '../dom';
import { t } from '../i18n/i18n';

export interface CountryOption {
  code: string;
  name: string;
}

/** The code of the chosen country, or null if the person cancels. */
export function askCountry(countries: readonly CountryOption[]): Promise<string | null> {
  return new Promise((resolve) => {
    let chosen: string | null = null;
    const selector = el('select', { id: 'new-country' }, ...countries.map(({ code, name }) => el('option', { value: code }, name)));
    const cancel = el('button', { type: 'button' }, t('overhead.addCountry.cancel'));
    const add = el('button', { type: 'button', class: 'main' }, t('overhead.addCountry.add'));
    const dialog = el('dialog', { class: 'question new-country', 'aria-labelledby': 'new-country-title' },
      el('h2', { id: 'new-country-title' }, t('overhead.addCountry.title')),
      el('div', { class: 'bar-row' }, el('label', { for: 'new-country' }, t('overhead.country')), selector),
      el('div', { class: 'buttons' }, cancel, add));
    cancel.addEventListener('click', () => dialog.close());
    add.addEventListener('click', () => {
      chosen = selector.value;
      dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(chosen);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
