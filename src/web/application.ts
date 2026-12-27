// Application frame: the sections menu on the left, with an icon and a short text per section, and on the right the chosen section. All the sections
// are created at startup, each in its own container, and only the chosen one is visible: on returning to a section, it is as it was left.
//
// When the language changes, the application rebuilds all the sections with the new texts and returns to the one that was visible; what each section
// needs to keep (the collection and its history in the editor) lives outside it and is passed to the new section.
import type { Platform } from '../platform/platform';
import { el, clear } from './dom';
import { setLanguage, t, type Language } from './i18n/i18n';
import type { MenuEntry, Section } from './sections/section';
import { showWindowTitle } from './windowTitle';

interface MountedSection {
  input: MenuEntry;
  container: HTMLElement;
  section: Section;
  button: HTMLButtonElement;
}

export class Application {
  private mounted: MountedSection[] = [];
  private active: string;

  /**
   * `onChooseLanguage` stores the choice for the next startup; the application changes the language and rebuilds without reloading the page, so nothing
   * that has not been saved is lost.
   */
  constructor(
    private readonly root: HTMLElement,
    private readonly platform: Platform,
    private readonly inputs: readonly MenuEntry[],
    private readonly onChooseLanguage: (language: Language) => void,
  ) {
    if (inputs.length === 0) throw new Error('The application needs at least one section');
    this.active = inputs[0]!.id;
    platform.onClose(() => this.canClose());
  }

  mount(): void {
    const menu = el('nav', { class: 'sections-menu', 'aria-label': t('sections.menu') });
    const content = el('main', { class: 'content' });
    this.mounted = this.inputs.map((input) => {
      const container = el('div', { class: 'section', id: `section-${input.id}` });
      const button = el('button', { type: 'button', class: 'section-button', 'aria-controls': container.id, title: t(input.text) },
        input.icon(),
        el('span', { class: 'section-text' }, t(input.text)));
      if (input.detail) {
        const detail = el('span', { class: 'section-detail' });
        void input.detail().then((text) => { detail.textContent = text; });
        button.append(detail);
      }
      button.addEventListener('click', () => this.show(input.id));
      menu.append(button);
      if (input.separatorAfter) menu.append(el('hr', { class: 'menu-separator' }));
      content.append(container);
      const section = input.create(container);
      return { input, container, section, button };
    });
    // Each section is mounted with its container already visible or hidden, so that it paints knowing whether it is in view.
    this.markActive();
    for (const m of this.mounted) m.section.mount();
    this.root.append(menu, content);
    this.show(this.active);
  }

  /** Switches to section `id`. */
  show(id: string): void {
    const m = this.mounted.find((x) => x.input.id === id);
    if (!m) return;
    this.active = id;
    this.markActive();
    showWindowTitle(this.platform, m.section.windowTitle());
    m.section.onShow?.();
  }

  private markActive(): void {
    for (const m of this.mounted) {
      const active = m.input.id === this.active;
      m.container.hidden = !active;
      if (active) m.button.setAttribute('aria-current', 'page');
      else m.button.removeAttribute('aria-current');
    }
  }

  /** Changes the language and rebuilds the interface, in the same section. */
  changeLanguage(language: Language): void {
    this.onChooseLanguage(language);
    setLanguage(language);
    for (const m of this.mounted) m.section.unmount();
    clear(this.root);
    this.mount();
  }

  /** It can be closed if all the sections allow it; they are asked starting with the one in view. */
  async canClose(): Promise<boolean> {
    const inOrder = [...this.mounted].sort((a, b) => Number(b.input.id === this.active) - Number(a.input.id === this.active));
    for (const m of inOrder) {
      if (!(await m.section.canClose())) return false;
    }
    return true;
  }
}
