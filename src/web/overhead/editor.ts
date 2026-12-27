// Editor of a collection of overhead contact line data (SPEC.md, section 6): a dropdown of countries and, of the chosen one, its types of overhead contact
// line, the pantograph heads and the electrical clearances (`tables.ts`). There are many models on the market, so it is edited in any mode.
// Each gesture calls an edit of the core and everything is repainted, recovering the focus of the field the person was in.
import { readNumber } from '../../core/format';
import { History } from '../../core/history';
import { COUNTRIES } from '../../core/overhead/countries';
import {
  addClearance, addCountry, addHead, addLine, availableSystems, chooseDefaultLine, chooseDefaultSystem, chooseSystem, duplicateLine, OverheadEditError, removeClearance, removeCountry, removeHead, removeLine, renameLine,
  writeClearance, writeDefaultWireHeight, writeHeadWidth, writeHornWidth, writeValue,
} from '../../core/overhead/edit';
import { OVERHEAD_EXTENSION, readOverheadCollection, serializeOverheadCollection, withOverheadExtension } from '../../core/overhead/file';
import { countryData, SCHEMA_VERSION, type ClearanceSituation, type ElectrificationSystem, type OverheadCollection, type ValueId } from '../../core/overhead/model';
import { clearanceCell, collectionProblems, headCell, lineCell, WIRE_HEIGHT_CELL, type Problem } from '../../core/overhead/validation';
import { isPlatformError, type FileFilter, type Platform } from '../../platform/platform';
import { ContextMenu, type ContextOption } from '../components/contextMenu';
import { clear, el } from '../dom';
import { fileErrorText, fileName, withAnyJson, writeFile } from '../files';
import { collectionsFolder } from '../folders';
import { currentLanguage, t } from '../i18n/i18n';
import type { Section } from '../sections/section';
import { askCountry, type CountryOption } from './countryDialog';
import { clearancesTable, headsTable, linesTable, wireHeightField } from './tables';
import { showWindowTitle } from '../windowTitle';

/** What the editor cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface OverheadEditorState {
  history: History<OverheadCollection>;
  /** The country chosen by the person, the only one whose data are seen; if it is no longer in the collection, the first one is. It belongs to the interface, not to the file. */
  country: string;
  filePath: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  defaultName: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  saved: string;
}

/** The first country; '' if the collection is empty. */
const firstCountry = (c: OverheadCollection) => c.countries[0]?.country ?? '';

/** Starting state: the default collection, without a file and without changes, at its first country. */
export function initialOverheadState(collection: OverheadCollection, defaultName: string): OverheadEditorState {
  return { history: new History(collection), country: firstCountry(collection), filePath: null, defaultName, saved: serializeOverheadCollection(collection) };
}

const filters = (): FileFilter[] => [{ name: t('overhead.file.filter'), extensions: [OVERHEAD_EXTENSION] }];

/** The notes below each table. Their symbols are plain text: at this size, subscripts are hard to read. */
const NOTES = { lines: ['default', 'fs', 'speeds', 'fwsFwa'], heads: ['interoperable', 'halfWidth', 'horns'], clearances: ['clearance', 'systems'] } as const;
const notes = (block: keyof typeof NOTES) => el('ul', { class: 'help' }, ...NOTES[block].map((note) => el('li', {}, t(`overhead.notes.${note}`))));

export class OverheadEditor implements Section {
  readonly id = 'overhead';
  private readonly listeners = new AbortController();
  private readonly menu = new ContextMenu();
  private noticeTimer: number | undefined;
  /** The repaint already scheduled, if any. */
  private paintTimer: number | undefined;
  private readonly openFile = el('span', { class: 'open-file' });
  private readonly state = el('span', { class: 'file-state', role: 'status' });
  private readonly undoButton = el('button', { type: 'button', 'data-action': 'undo', title: t('bar.undoShortcut') }, t('bar.undo'));
  private readonly redoButton = el('button', { type: 'button', 'data-action': 'redo', title: t('bar.redoShortcut') }, t('bar.redo'));
  private readonly warning = el('p', { class: 'warning', role: 'alert' });
  private readonly country = el('select', { id: 'overhead-country', class: 'origin-selector' });
  private readonly addCountryButton = el('button', { type: 'button' }, t('overhead.addCountry.open'));
  private readonly removeCountryButton = el('button', { type: 'button' }, t('overhead.removeCountry'));
  private readonly empty = el('p', { class: 'help' }, t('overhead.empty'));
  /** The countries out of view with problems, which are only flagged on their cells. */
  private readonly elsewhere = el('p', { class: 'help help-error' });
  private readonly wireHeight = el('div', {});
  private readonly lines = el('div', { class: 'overhead-block' });
  private readonly heads = el('div', { class: 'overhead-block' });
  private readonly clearances = el('div', { class: 'overhead-block' });
  private readonly addLineButton = el('button', { type: 'button' }, t('overhead.add'));
  private readonly addHeadButton = el('button', { type: 'button', class: 'add-width', title: t('overhead.addWidth'), 'aria-label': t('overhead.addWidth') }, '+');
  private readonly addClearanceButton = el('button', { type: 'button' }, t('overhead.addSystem'));
  /** The data of the country in view. */
  private readonly data = el('div', { class: 'overhead-data' },
    this.wireHeight,
    el('section', {}, el('h2', {}, t('overhead.table')), this.lines, this.addLineButton, notes('lines')),
    el('section', {}, el('h2', {}, `${t('overhead.widths')} [m]`), this.heads, notes('heads')),
    el('section', {}, el('h2', {}, t('overhead.clearances')), this.clearances, this.addClearanceButton, notes('clearances')));
  /** The countries with their names in the current language, in its alphabetical order. */
  private readonly countries: readonly CountryOption[];

  constructor(
    private readonly root: HTMLElement,
    private readonly platform: Platform,
    /** The editor works on this object, which outlives it: a new editor continues where the previous one left off. */
    private readonly e: OverheadEditorState,
  ) {
    const names = new Intl.DisplayNames([currentLanguage()], { type: 'region' });
    this.countries = COUNTRIES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, currentLanguage()));
  }

  private get collection(): OverheadCollection {
    return this.e.history.value;
  }

  private get modified(): boolean {
    return serializeOverheadCollection(this.collection) !== this.e.saved;
  }

  onShow(): void {
    this.paint();
  }

  windowTitle(): string {
    return this.e.filePath ? fileName(this.e.filePath) : (this.e.defaultName ?? t('bar.newCollection'));
  }

  async canClose(): Promise<boolean> {
    return !this.modified || this.platform.ask(t('questions.close'), t('questions.title'));
  }

  unmount(): void {
    this.listeners.abort();
    this.menu.close();
    window.clearTimeout(this.noticeTimer);
    window.clearTimeout(this.paintTimer);
    clear(this.root);
  }

  mount(): void {
    const button = (action: string, text: string, title?: string) => el('button', { type: 'button', 'data-action': action, title }, text);
    const buttons = el('div', { class: 'bar-row', role: 'toolbar', 'aria-label': t('overhead.title') },
      button('newCollection', t('bar.new')),
      button('open', t('bar.open')),
      button('save', t('bar.save'), t('bar.saveShortcut')),
      button('saveAs', t('bar.saveAs')),
      el('span', { class: 'separator' }),
      this.undoButton,
      this.redoButton,
      el('span', { class: 'gap' }),
      this.state);
    this.root.append(
      el('header', { class: 'section-header' }, el('h1', {}, t('overhead.title')), this.openFile),
      el('div', { class: 'bar' }, buttons, el('div', { class: 'bar-row' }, el('label', { for: 'overhead-country' }, t('overhead.country')), this.country, this.addCountryButton, this.removeCountryButton)),
      // The width of the section is that of this block, which does not depend on what there is in the table.
      el('div', { class: 'overhead-body' },
        this.warning,
        this.empty,
        this.elsewhere,
        this.data),
    );
    buttons.addEventListener('click', (ev) => this.onBarPress(ev.target as HTMLElement));
    this.addLineButton.addEventListener('click', () => this.addLineAt(countryData(this.collection, this.chosen)!.overhead_lines.length));
    this.addHeadButton.addEventListener('click', () => this.addHead());
    this.addClearanceButton.addEventListener('click', () => this.addClearance());
    this.addCountryButton.addEventListener('click', () => void this.addCountry());
    this.removeCountryButton.addEventListener('click', () => void this.removeCountry());
    this.country.addEventListener('change', () => this.chooseCountry(this.country.value));
    this.data.addEventListener('change', (ev) => this.onFieldChange(ev.target as HTMLElement));
    this.data.addEventListener('contextmenu', (ev) => this.onContextMenu(ev));
    document.addEventListener('keydown', (ev) => this.onKeyPress(ev), { signal: this.listeners.signal });
    this.paint();
  }

  // --- Changes ---

  /** Applies an edit to the collection; returns whether it was done. If it is not valid, it notifies and leaves everything as it was. */
  private apply(change: (c: OverheadCollection) => OverheadCollection): boolean {
    let done = false;
    try {
      this.e.history.commit(change(this.collection));
      done = true;
    } catch (e) {
      if (!(e instanceof OverheadEditError)) throw e;
      this.notify(t(`overheadEdit.${e.code}`, { detail: e.detail ?? '' }));
    }
    this.schedulePaint();
    return done;
  }

  /** The country in view: the one the person chose or, if it is no longer in the collection (also by undoing), the first one. '' if there is none. */
  private get chosen(): string {
    return countryData(this.collection, this.e.country) ? this.e.country : firstCountry(this.collection);
  }

  /** Applies an edit to the data of the country in view. */
  private applyHere(change: (c: OverheadCollection, country: string) => OverheadCollection): boolean {
    const { chosen } = this;
    return this.apply((c) => change(c, chosen));
  }

  private chooseCountry(country: string): void {
    this.e.country = country;
    this.paint();
  }

  /** Adds a line at position `i` and leaves its name ready to be changed. */
  private addLineAt(i: number): void {
    if (this.applyHere((c, country) => addLine(c, country, i, t('overhead.fresh')))) this.editCell(lineCell(i, 'name'));
  }

  private duplicate(i: number): void {
    if (this.applyHere((c, country) => duplicateLine(c, country, i))) this.editCell(lineCell(i + 1, 'name'));
  }

  private addHead(): void {
    if (this.applyHere(addHead)) this.editCell(headCell(countryData(this.collection, this.chosen)!.pantograph_heads.length - 1, 'width'));
  }

  private addClearance(): void {
    if (this.applyHere(addClearance)) this.editCell(clearanceCell(countryData(this.collection, this.chosen)!.electrical_clearances.length - 1, 'v0'));
  }

  private async addCountry(): Promise<void> {
    const country = await askCountry(this.countries.filter(({ code }) => !countryData(this.collection, code)));
    if (country !== null && this.apply((c) => addCountry(c, country))) this.e.country = country;
  }

  private async removeCountry(): Promise<void> {
    const { chosen } = this;
    const name = this.countries.find(({ code }) => code === chosen)?.name ?? chosen;
    if (await this.platform.ask(t('overhead.removeCountryQuestion', { country: name }), t('questions.title'))) this.apply((c) => removeCountry(c, chosen));
  }

  /** Goes to a cell that has just been created, with its content selected. */
  private editCell(cell: string): void {
    this.paint();
    const field = this.fieldOf(cell);
    field?.focus();
    if (field instanceof HTMLInputElement) field.select();
  }

  private fieldOf(cell: string): HTMLElement | null {
    return this.data.querySelector<HTMLElement>(`[data-focus="${CSS.escape(cell)}"]`);
  }

  /** The repaint waits for the focus to reach its destination (when moving from one field to another with Tab or the mouse). */
  private schedulePaint(): void {
    this.paintTimer ??= window.setTimeout(() => this.paint(), 0);
  }

  private notify(text: string): void {
    this.warning.textContent = text;
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => (this.warning.textContent = ''), 8000);
  }

  // --- Files ---

  private async proceedIfChanges(): Promise<boolean> {
    return !this.modified || this.platform.ask(t('questions.discardChanges'), t('questions.title'));
  }

  private platformError(e: unknown, key: string): void {
    if (isPlatformError(e) && e.code === 'no_files') this.notify(t('file.withoutFiles'));
    else this.notify(t(key, { detail: isPlatformError(e) ? e.detail : String(e) }));
  }

  private reset(collection: OverheadCollection, filePath: string | null): void {
    this.e.history.reset(collection);
    this.e.country = firstCountry(collection);
    this.e.filePath = filePath;
    this.e.defaultName = null;
    this.e.saved = serializeOverheadCollection(collection);
    this.paint();
  }

  private async newCollection(): Promise<void> {
    if (await this.proceedIfChanges()) this.reset({ schema_version: SCHEMA_VERSION, countries: [] }, null);
  }

  private async open(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    try {
      const filePath = await this.platform.chooseToOpen(t('overhead.file.openTitle'), await collectionsFolder(this.platform), withAnyJson(filters()));
      if (!filePath) return;
      const reading = readOverheadCollection(await this.platform.read(filePath));
      if (reading.ok) this.reset(reading.collection, filePath);
      else this.notify([t('file.couldNotOpen'), ...reading.errors.map(fileErrorText)].join(' '));
    } catch (e) {
      this.platformError(e, 'file.couldNotRead');
    }
  }

  private async save(asNew: boolean): Promise<void> {
    try {
      let filePath = this.e.filePath;
      if (asNew || !filePath) {
        const suggested = filePath ? fileName(filePath) : withOverheadExtension(t('overhead.file.suggested'));
        const chosen = await this.platform.chooseToSave(t('overhead.file.saveTitle'), await collectionsFolder(this.platform), suggested, filters());
        if (!chosen) return;
        filePath = withOverheadExtension(chosen);
      }
      const content = serializeOverheadCollection(this.collection);
      await writeFile(this.platform, filePath, content);
      this.e.filePath = filePath;
      this.e.defaultName = null;
      this.e.saved = content;
      this.notify(t('file.savedTo', { filePath }));
      this.paint();
    } catch (e) {
      this.platformError(e, 'file.couldNotSave');
    }
  }

  // --- Events ---

  private onBarPress(target: HTMLElement): void {
    const action = target.closest<HTMLElement>('button[data-action]')?.dataset.action;
    if (action === 'newCollection') void this.newCollection();
    else if (action === 'open') void this.open();
    else if (action === 'save') void this.save(false);
    else if (action === 'saveAs') void this.save(true);
    else if (action === 'undo' && this.e.history.undo()) this.paint();
    else if (action === 'redo' && this.e.history.redo()) this.paint();
  }

  private onKeyPress(ev: KeyboardEvent): void {
    if (this.root.hidden || !(ev.ctrlKey || ev.metaKey)) return;
    const inField = ev.target instanceof HTMLInputElement;
    const keystroke = ev.key.toLowerCase();
    if (keystroke === 's') {
      ev.preventDefault();
      void this.save(false);
    } else if (!inField && keystroke === 'z' && this.e.history.undo()) {
      ev.preventDefault();
      this.paint();
    } else if (!inField && keystroke === 'y' && this.e.history.redo()) {
      ev.preventDefault();
      this.paint();
    }
  }

  /** What was written in a cell, according to the table it belongs to (`lineCell`, `headCell`, `clearanceCell`). */
  private onFieldChange(target: HTMLElement): void {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    const [table, position, which] = (target.dataset.focus ?? '').split(':');
    const i = Number(position);
    const blank = target.value.trim() === '';
    if (table === WIRE_HEIGHT_CELL && blank) this.applyHere((c, country) => writeDefaultWireHeight(c, country, null));
    else if (table === WIRE_HEIGHT_CELL) this.writeNumber(target.value, writeDefaultWireHeight);
    else if (which === 'default') this.applyHere((c, country) => (table === 'line' ? chooseDefaultLine : chooseDefaultSystem)(c, country, i));
    else if (table === 'line' && which === 'name') this.applyHere((c, country) => renameLine(c, country, i, target.value));
    else if (table === 'line') this.writeNumber(target.value, (c, country, value) => writeValue(c, country, i, which as ValueId, value));
    else if (table === 'head' && which === 'horn' && blank) this.applyHere((c, country) => writeHornWidth(c, country, i, null)); // it may not be known
    else if (table === 'head') this.writeNumber(target.value, (c, country, value) => (which === 'horn' ? writeHornWidth : writeHeadWidth)(c, country, i, value));
    else if (table === 'clearance' && which === 'system') this.applyHere((c, country) => chooseSystem(c, country, i, target.value as ElectrificationSystem));
    else if (table === 'clearance') this.writeNumber(target.value, (c, country, value) => writeClearance(c, country, i, which as ClearanceSituation, value));
  }

  private writeNumber(text: string, write: (c: OverheadCollection, country: string, value: number) => OverheadCollection): void {
    const value = readNumber(text);
    if (value === 'invalid' || value === null) {
      this.notify(t(value === null ? 'values.empty' : 'values.notANumber'));
      this.schedulePaint();
      return;
    }
    this.applyHere((c, country) => write(c, country, value));
  }

  /** Right click on a line, a pantograph head or an electrical clearance: what can be done with it. */
  private onContextMenu(ev: MouseEvent): void {
    const element = (ev.target as HTMLElement).closest<HTMLElement>('[data-line], [data-head], [data-clearance]');
    if (!element) return;
    ev.preventDefault();
    this.menu.open(ev.clientX, ev.clientY, this.optionsOf(element));
  }

  private optionsOf({ dataset }: HTMLElement): ContextOption[] {
    if (dataset.head !== undefined) return [{ text: t('overhead.removeWidth'), action: () => this.applyHere((c, country) => removeHead(c, country, Number(dataset.head))) }];
    if (dataset.clearance !== undefined) return [{ text: t('overhead.removeSystem'), action: () => this.applyHere((c, country) => removeClearance(c, country, Number(dataset.clearance))) }];
    const i = Number(dataset.line);
    return [
      { text: t('overhead.addBelow'), action: () => this.addLineAt(i + 1) },
      { text: t('overhead.duplicate'), action: () => this.duplicate(i) },
      { text: t('overhead.remove'), action: () => this.applyHere((c, country) => removeLine(c, country, i)) },
    ];
  }

  // --- Painting ---

  private paint(): void {
    window.clearTimeout(this.paintTimer); // what was scheduled is painted now: painting again would lose the selection of the field
    this.paintTimer = undefined;
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    this.openFile.textContent = this.windowTitle();
    this.state.textContent = this.modified ? t('bar.unsavedChanges') : '';
    this.state.classList.toggle('with-changes', this.modified);
    if (!this.root.hidden) showWindowTitle(this.platform, this.windowTitle());
    const problems = collectionProblems(this.collection);
    this.paintData(problems);
    this.undoButton.disabled = !this.e.history.canUndo;
    this.redoButton.disabled = !this.e.history.canRedo;
    this.paintCountries();
    this.paintElsewhere(problems);
    if (focus) this.fieldOf(focus)?.focus();
  }

  /** The tables of the country in view, if there is one. */
  private paintData(problems: readonly Problem[]): void {
    const data = countryData(this.collection, this.chosen);
    this.data.hidden = !data;
    this.empty.hidden = !!data;
    this.removeCountryButton.disabled = !data;
    if (!data) return;
    const ofCountry = problems.filter((p) => p.country === data.country);
    const scrolled = this.heads.querySelector('.head-columns')?.scrollLeft ?? 0;
    for (const container of [this.wireHeight, this.lines, this.heads, this.clearances]) clear(container);
    this.wireHeight.append(wireHeightField(data, ofCountry));
    this.lines.append(linesTable(data, ofCountry));
    this.heads.append(headsTable(data, ofCountry, this.addHeadButton));
    this.clearances.append(clearancesTable(data, ofCountry));
    this.heads.querySelector('.head-columns')?.scrollTo({ left: scrolled });
    this.addClearanceButton.hidden = availableSystems(data.electrical_clearances, -1).length === 0;
  }

  /** The dropdown of countries, only with those of the collection. */
  private paintCountries(): void {
    clear(this.country);
    this.country.append(...this.countries.filter(({ code }) => countryData(this.collection, code)).map(({ code, name }) => el('option', { value: code }, name)));
    this.country.value = this.chosen;
    this.country.disabled = this.collection.countries.length === 0;
  }

  private paintElsewhere(problems: readonly Problem[]): void {
    const codes = new Set(problems.map((p) => p.country));
    codes.delete(this.chosen);
    this.elsewhere.hidden = codes.size === 0;
    this.elsewhere.textContent = t('overhead.problemsElsewhere', { countries: this.countries.filter(({ code }) => codes.has(code)).map(({ name }) => name).join(', ') });
  }
}
