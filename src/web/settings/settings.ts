// Settings section: the options of the application. For the moment, the language, the colour theme, the working mode, the updates and the
// options of new projects.
import { COMBINATIONS, OSCILLATION_EXPRESSIONS, METHODS, type Combination, type OscillationExpression, type Method } from '../../core/infrastructure/model';
import type { NewProjectOptions } from '../../core/infrastructure/newProjectOptions';
import { el, clear } from '../dom';
import { LANGUAGES, currentLanguage, t, type Language } from '../i18n/i18n';
import type { Section } from '../sections/section';
import type { Mode } from '../mode';
import { THEMES, type Theme } from '../theme';
import type { SearchResult } from '../updates/updates';

/** What the section needs from the application, which stores the choices and applies them. */
export interface ApplicationOptions {
  /** Stores the language and rebuilds the interface in the new language. */
  onLanguageChange(language: Language): void;
  theme(): Theme;
  onThemeChange(theme: Theme): void;
  mode(): Mode;
  onModeChange(mode: Mode): void;
  /** The options a new infrastructure project starts with, and how they are stored. */
  newProjectOptions(): NewProjectOptions;
  onNewProjectOptionsChange(options: NewProjectOptions): void;
  /** Installed version. */
  version(): Promise<string>;
  /** Does the application look for new versions on its own? */
  automaticUpdates(): boolean;
  onAutomaticUpdatesChange(automatic: boolean): void;
  /** Looks for a new version now and announces it if there is one; null if another search is under way. */
  searchUpdates(): Promise<SearchResult | null>;
  /** Shows the application folder, with the options and the default collections. */
  openFolder(): void;
}

export class SettingsSection implements Section {
  readonly id = 'settings';

  constructor(
    private readonly root: HTMLElement,
    private readonly options: ApplicationOptions,
  ) {}

  mount(): void {
    const language = this.dropdown('language-option', LANGUAGES, currentLanguage(), (i) => t(`languages.${i}`), (i) => this.options.onLanguageChange(i));
    const theme = this.dropdown('theme-option', THEMES, this.options.theme(), (x) => t(`settings.themes.${x}`), (x) => this.options.onThemeChange(x));
    const mode = this.toggle('mode-option', this.options.mode() === 'experimental', (active) => this.options.onModeChange(active ? 'experimental' : 'normal'));
    this.root.append(
      el('header', { class: 'section-header' }, el('h1', {}, t('sections.settings'))),
      el('h2', {}, t('settings.general')),
      el('section', { class: 'options' },
        this.option('language-option', t('settings.language'), language, t('settings.languageHelp')),
        this.option('theme-option', t('settings.theme'), theme, t('settings.themeHelp')),
        this.option('mode-option', t('settings.mode'), mode, t('settings.modeHelp')),
        this.folder()),
      el('h2', {}, t('settings.updates.title')),
      this.updateOptions(),
      el('h2', {}, t('settings.newProject.title')),
      this.newProjectOptions(),
    );
  }

  private folder(): HTMLElement {
    const button = el('button', { type: 'button', id: 'open-folder' }, t('settings.openFolder'));
    button.addEventListener('click', () => this.options.openFolder());
    return el('div', { class: 'option' }, el('div', { class: 'row' }, el('span', { class: 'option-label' }, t('settings.folder')), button), el('p', { class: 'help' }, t('settings.folderHelp')));
  }

  /** The installed version, with the search for a later one, and whether the application searches on its own. */
  private updateOptions(): HTMLElement {
    const version = el('span', { class: 'installed-version' });
    void this.options.version().then((v) => { version.textContent = v; });
    const search = el('button', { type: 'button', id: 'search-updates' }, t('settings.updates.search'));
    const result = el('span', { class: 'help', role: 'status' });
    search.addEventListener('click', async () => {
      search.disabled = true;
      result.textContent = t('settings.updates.searching');
      const found = await this.options.searchUpdates();
      result.textContent = found === null || found === 'announced' ? '' : t(`settings.updates.${found}`);
      search.disabled = false;
    });
    const automatic = this.toggle('updates-option', this.options.automaticUpdates(), (active) => this.options.onAutomaticUpdatesChange(active));
    return el('section', { class: 'options' },
      el('div', { class: 'option' }, el('div', { class: 'row' }, el('span', { class: 'option-label' }, t('settings.updates.installed')), version, search, result)),
      this.option('updates-option', t('settings.updates.automatic'), automatic, t('settings.updates.automaticHelp')));
  }

  /** The options a new infrastructure project starts with: they are stored as each one changes. */
  private newProjectOptions(): HTMLElement {
    let current = this.options.newProjectOptions();
    const save = (change: Partial<NewProjectOptions>) => {
      current = { ...current, ...change };
      this.options.onNewProjectOptionsChange(current);
    };
    const method = this.dropdown('new-method', METHODS, current.method, (m) => t(`infrastructure.methods.${m}`), (m: Method) => save({ method: m }));
    const combination = this.dropdown('new-combination', COMBINATIONS, current.effects_combination, (c) => t(`infrastructure.combinations.${c}`), (c: Combination) => save({ effects_combination: c }));
    const expression = this.dropdown('new-expression', OSCILLATION_EXPRESSIONS, current.oscillations_expression, (x) => t(`infrastructure.expressions.${x}`), (x: OscillationExpression) => save({ oscillations_expression: x }));
    const attached = this.dropdown('new-attached', ['no', 'yes'] as const, current.attached_obstacles ? 'yes' : 'no', (v) => t(`infrastructure.yesNo.${v}`), (v) => save({ attached_obstacles: v === 'yes' }));
    return el('section', { class: 'options new-options' },
      el('p', { class: 'help' }, t('settings.newProject.help')),
      this.option('new-method', t('infrastructure.method'), method, t('settings.newProject.methodHelp')),
      this.option('new-combination', t('infrastructure.combination'), combination, ''),
      this.option('new-expression', t('infrastructure.oscillationsExpression'), expression, ''),
      this.option('new-attached', t('infrastructure.attachedObstacles'), attached, ''),
    );
  }

  /** A yes-or-no option as a toggle: on at the right and in the accent colour, off at the left and in grey. */
  private toggle(id: string, active: boolean, onChange: (active: boolean) => void): HTMLElement {
    const checkbox = el('input', { type: 'checkbox', role: 'switch', id, checked: active });
    checkbox.addEventListener('change', () => onChange(checkbox.checked));
    return el('label', { class: 'toggle option-toggle', for: id }, checkbox, el('span', { class: 'switch-track' }));
  }

  private dropdown<T extends string>(id: string, values: readonly T[], actual: T, text: (v: T) => string, onChange: (v: T) => void): HTMLSelectElement {
    const selector = el('select', { id }, ...values.map((v) => el('option', { value: v, selected: v === actual }, text(v))));
    selector.addEventListener('change', () => onChange(selector.value as T));
    return selector;
  }

  private option(id: string, label: string, control: HTMLElement, help: string): HTMLElement {
    return el('div', { class: 'option' },
      el('div', { class: 'row' }, el('label', { for: id }, label), control),
      ...(help === '' ? [] : [el('p', { class: 'help' }, help)]));
  }

  /** The mode may have changed from another section, on adding the track parameters of a project to the collection. */
  onShow(): void {
    const mode = this.root.querySelector<HTMLInputElement>('#mode-option');
    if (mode) mode.checked = this.options.mode() === 'experimental';
  }

  unmount(): void {
    clear(this.root);
  }

  windowTitle(): string {
    return t('sections.settings');
  }

  async canClose(): Promise<boolean> {
    return true;
  }
}
