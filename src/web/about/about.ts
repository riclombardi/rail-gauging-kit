// About section: what the application is, its version, its licence and where its source code is. The address is plain text, which can be selected and
// copied: the application does not open web pages.
import { clear, el } from '../dom';
import { t } from '../i18n/i18n';
import type { Section } from '../sections/section';

const SOURCE_CODE = 'https://github.com/riclombardi/rail-gauging-kit';
const LICENSE = 'AGPL-3.0-or-later';

export class AboutSection implements Section {
  readonly id = 'about';

  constructor(
    private readonly root: HTMLElement,
    private readonly version: () => Promise<string>,
  ) {}

  mount(): void {
    const version = el('span', { class: 'installed-version' });
    void this.version().then((v) => { version.textContent = v; });
    const row = (label: string, ...value: (Node | string)[]) => el('div', { class: 'about-row' }, el('span', { class: 'option-label' }, label), el('div', {}, ...value));
    this.root.append(
      el('header', { class: 'section-header' }, el('h1', {}, t('about.title'))),
      el('section', { class: 'options about' },
        el('h2', {}, t('app.name')),
        el('p', {}, t('about.description')),
        row(t('about.version'), version),
        row(t('about.license'), LICENSE, el('p', { class: 'help' }, t('about.licenseHelp'))),
        row(t('about.sourceCode'), el('span', { class: 'source-code' }, SOURCE_CODE)),
        el('p', { class: 'about-warning' }, t('about.warning'))),
    );
  }

  unmount(): void {
    clear(this.root);
  }

  windowTitle(): string {
    return t('about.title');
  }

  async canClose(): Promise<boolean> {
    return true;
  }
}
