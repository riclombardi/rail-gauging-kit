// Editor of a collection of overhead contact lines (SPEC.md, section 6): a dropdown of countries and the table of the lines of the chosen
// one, with their name, the uplift of the contact wire at the midspan and at the support, and f_ws + f_wa. There are many models on the market, so it is
// edited in any mode. Each gesture calls an edit of the core and everything is repainted, recovering the
// focus of the field the person was in.
import { numberWithMinDecimals, readNumber } from '../../core/format';
import { History } from '../../core/history';
import { COUNTRIES } from '../../core/overhead/countries';
import { addLine, duplicateLine, OverheadEditError, removeLine, renameLine, writeValue } from '../../core/overhead/edit';
import { OVERHEAD_EXTENSION, readOverheadCollection, serializeOverheadCollection, withOverheadExtension } from '../../core/overhead/file';
import { POSITIONS, SCHEMA_VERSION, SPEEDS, VALUE_IDS, valueOf, type OverheadCollection, type OverheadLine, type ValueId } from '../../core/overhead/model';
import { collectionProblems, type Problem } from '../../core/overhead/validation';
import { isPlatformError, type FileFilter, type Platform } from '../../platform/platform';
import { ContextMenu } from '../components/contextMenu';
import { clear, el } from '../dom';
import { fileErrorText, fileName, withAnyJson, writeFile } from '../files';
import { collectionsFolder } from '../folders';
import { askCountry, type CountryOption } from './countryDialog';
import { spanSketch } from './sketch';
import { currentLanguage, decimalSeparator, t } from '../i18n/i18n';
import type { Section } from '../sections/section';
import { mathSymbol } from '../trackParameters/symbol';

/** What the editor cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface OverheadEditorState {
  history: History<OverheadCollection>;
  /** The country chosen by the person, the only one whose lines are seen; if it no longer has any, the first of the collection is. It belongs to the interface, not to the file. */
  country: string;
  filePath: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  defaultName: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  saved: string;
}

/** The country of the first line; '' if the collection is empty. */
const firstCountry = (c: OverheadCollection) => c.overhead_lines[0]?.country ?? '';

/** Starting state: the default collection, without a file and without changes, at its first country. */
export function initialOverheadState(collection: OverheadCollection, defaultName: string): OverheadEditorState {
  return { history: new History(collection), country: firstCountry(collection), filePath: null, defaultName, saved: serializeOverheadCollection(collection) };
}

const COLUMN_WIDTHS = [170, 130, 130, 130, 130, 100] as const;

/** Minimum decimals of the values, in metres: 0,07 is seen as «0,070», and 0,0125 keeps all its own. */
const DECIMALS = 3;

const filters = (): FileFilter[] => [{ name: t('overhead.file.filter'), extensions: [OVERHEAD_EXTENSION] }];

/** The identifier of a cell in its field; the values are looked up by their position in `VALUE_IDS`. */
const valueKey = (id: ValueId) => String(VALUE_IDS.indexOf(id));
const sameCell = (a: Problem['cell'], b: Problem['cell']) => (typeof a === 'object' && typeof b === 'object' ? a.position === b.position && a.speed === b.speed : a === b);

/** The notes below the table, whose texts carry the symbols between braces. */
const NOTES = ['fs', 'speeds', 'fwsFwa'] as const;
const SYMBOLS: Readonly<Record<string, () => (Node | string)[]>> = {
  '{fs}': () => [mathSymbol('f', 's', 'f_s')],
  '{vmax}': () => [mathSymbol('V', 'max', 'V_max')],
  '{v0}': () => [mathSymbol('V', '', 'V'), ' = 0'],
  '{fwsFwa}': () => [mathSymbol('f', 'ws', 'f_ws'), ' + ', mathSymbol('f', 'wa', 'f_wa')],
  '{I}': () => [mathSymbol('I', '', 'I')],
  '{D}': () => [mathSymbol('D', '', 'D')],
};
const withSymbols = (text: string) => text.split(/(\{\w+\})/).flatMap((part) => SYMBOLS[part]?.() ?? [part]);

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
  private readonly empty = el('p', { class: 'help' }, t('overhead.empty'));
  /** The countries out of view with problems, which are only flagged on their cells. */
  private readonly elsewhere = el('p', { class: 'help help-error' });
  private readonly table = el('div', { class: 'table-frame' });
  private readonly addButton = el('button', { type: 'button' }, t('overhead.add'));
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
      el('div', { class: 'bar' }, buttons, el('div', { class: 'bar-row' }, el('label', { for: 'overhead-country' }, t('overhead.country')), this.country, this.addCountryButton)),
      // The width of the section is that of this block, which does not depend on what there is in the table.
      el('div', { class: 'overhead-body' },
        this.warning,
        this.table,
        this.empty,
        this.addButton,
        this.elsewhere,
        el('ul', { class: 'help' }, ...NOTES.map((note) => el('li', {}, ...withSymbols(t(`overhead.notes.${note}`)))))),
    );
    buttons.addEventListener('click', (ev) => this.onBarPress(ev.target as HTMLElement));
    this.addButton.addEventListener('click', () => this.addAt(this.ofCountry.at(-1)! + 1));
    this.addCountryButton.addEventListener('click', () => void this.addCountry());
    this.country.addEventListener('change', () => this.chooseCountry(this.country.value));
    this.table.addEventListener('change', (ev) => this.onFieldChange(ev.target as HTMLElement));
    this.table.addEventListener('contextmenu', (ev) => this.onContextMenu(ev));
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

  /** The countries with lines in the collection. */
  private get used(): Set<string> {
    return new Set(this.collection.overhead_lines.map((line) => line.country));
  }

  /** The country in view: the one the person chose or, if it no longer has lines (also by undoing), the first one. '' if there is none. */
  private get chosen(): string {
    return this.used.has(this.e.country) ? this.e.country : firstCountry(this.collection);
  }

  /** Positions, in the collection, of the lines of the chosen country. */
  private get ofCountry(): number[] {
    const { chosen } = this;
    return this.collection.overhead_lines.flatMap((line, i) => (line.country === chosen ? [i] : []));
  }

  private chooseCountry(country: string): void {
    this.e.country = country;
    this.paint();
  }

  /** Adds a line at position `i` of the collection, of the country in view, and leaves its name ready to be changed. */
  private addAt(i: number, country = this.chosen): void {
    if (!this.apply((c) => addLine(c, i, country, t('overhead.fresh')))) return;
    this.e.country = country;
    this.editName(i);
  }

  /** A country is in the collection if it has lines, so adding one adds its first line. */
  private async addCountry(): Promise<void> {
    const { used } = this;
    const country = await askCountry(this.countries.filter(({ code }) => !used.has(code)));
    if (country !== null) this.addAt(this.collection.overhead_lines.length, country);
  }

  private duplicate(i: number): void {
    if (this.apply((c) => duplicateLine(c, i))) this.editName(i + 1);
  }

  private editName(i: number): void {
    this.paint();
    const field = this.table.querySelector<HTMLInputElement>(`[data-focus="${i}:name"]`);
    field?.focus();
    field?.select();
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
    if (await this.proceedIfChanges()) this.reset({ schema_version: SCHEMA_VERSION, overhead_lines: [] }, null);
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

  private onFieldChange(target: HTMLElement): void {
    const row = target.closest<HTMLElement>('tr[data-line]');
    if (!row) return;
    const i = Number(row.dataset.line);
    if (target instanceof HTMLInputElement && target.dataset.value === undefined) this.apply((c) => renameLine(c, i, target.value));
    else if (target instanceof HTMLInputElement) this.onWriteValue(i, VALUE_IDS[Number(target.dataset.value)]!, target.value);
  }

  private onWriteValue(i: number, id: ValueId, text: string): void {
    const value = readNumber(text);
    if (value === 'invalid' || value === null) {
      this.notify(t(value === null ? 'values.empty' : 'values.notANumber'));
      this.schedulePaint();
      return;
    }
    this.apply((c) => writeValue(c, i, id, value));
  }

  /** Right click on a row: add a line below it, duplicate it or remove it. */
  private onContextMenu(ev: MouseEvent): void {
    const row = (ev.target as HTMLElement).closest<HTMLElement>('tr[data-line]');
    if (!row) return;
    ev.preventDefault();
    const i = Number(row.dataset.line);
    this.menu.open(ev.clientX, ev.clientY, [
      { text: t('overhead.addBelow'), action: () => this.addAt(i + 1) },
      { text: t('overhead.duplicate'), action: () => this.duplicate(i) },
      { text: t('overhead.remove'), action: () => this.apply((c) => removeLine(c, i)) },
    ]);
  }

  // --- Painting ---

  private paint(): void {
    window.clearTimeout(this.paintTimer); // what was scheduled is painted now: painting again would lose the selection of the field
    this.paintTimer = undefined;
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    this.openFile.textContent = this.windowTitle();
    this.state.textContent = this.modified ? t('bar.unsavedChanges') : '';
    this.state.classList.toggle('with-changes', this.modified);
    if (!this.root.hidden) document.title = `${this.windowTitle()} · ${t('app.name')}`;
    clear(this.table);
    const problems = collectionProblems(this.collection);
    const lines = this.ofCountry;
    this.table.append(this.linesTable(lines, problems));
    this.table.hidden = lines.length === 0;
    this.empty.hidden = lines.length > 0;
    this.addButton.hidden = lines.length === 0;
    this.undoButton.disabled = !this.e.history.canUndo;
    this.redoButton.disabled = !this.e.history.canRedo;
    this.paintCountries();
    this.paintElsewhere(problems);
    if (focus) this.table.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)?.focus();
  }

  /** The dropdown of countries, only with those of the collection. */
  private paintCountries(): void {
    const { used } = this;
    clear(this.country);
    this.country.append(...this.countries.filter(({ code }) => used.has(code)).map(({ code, name }) => el('option', { value: code }, name)));
    this.country.value = this.chosen;
    this.country.disabled = used.size === 0;
  }

  private paintElsewhere(problems: readonly Problem[]): void {
    const codes = new Set(problems.map((p) => this.collection.overhead_lines[p.line]!.country));
    codes.delete(this.chosen);
    this.elsewhere.hidden = codes.size === 0;
    this.elsewhere.textContent = t('overhead.problemsElsewhere', { countries: this.countries.filter(({ code }) => codes.has(code)).map(({ name }) => name).join(', ') });
  }

  private linesTable(lines: readonly number[], problems: readonly Problem[]): HTMLTableElement {
    const fs = () => mathSymbol('f', 's', 'f_s');
    const speed = (which: (typeof SPEEDS)[number]) => el('th', { title: t(`overhead.speedHelp.${which}`) },
      ...(which === 'vmax' ? [mathSymbol('V', 'max', 'V_max')] : [mathSymbol('V', '', 'V'), ' = 0']),
      ` (${t('overhead.with')} `, mathSymbol(which === 'vmax' ? 'I' : 'D', '', which === 'vmax' ? 'I' : 'D'), ')');
    return el('table', { class: 'parameters-table overhead-table', 'aria-label': t('overhead.table') },
      el('colgroup', {}, ...COLUMN_WIDTHS.map((width) => el('col', { style: `width: ${width}px` }))),
      el('thead', {},
        el('tr', {},
          el('th', { rowspan: 2 }, t('overhead.name')),
          ...POSITIONS.map((position) => el('th', { colspan: 2, title: t(`overhead.positionHelp.${position}`) },
            el('div', { class: 'with-sketch' }, el('span', {}, fs(), ` ${t(`overhead.uplift.${position}`)} [m]`), spanSketch(position)))),
          el('th', { rowspan: 2, title: t('overhead.fwsFwaHelp') }, mathSymbol('f', 'ws', 'f_ws'), ' + ', mathSymbol('f', 'wa', 'f_wa'), el('div', {}, '[m]'))),
        el('tr', {}, ...POSITIONS.flatMap(() => SPEEDS.map(speed)))),
      el('tbody', {}, ...lines.map((i) => this.lineRow(this.collection.overhead_lines[i]!, i, problems.filter((p) => p.line === i)))));
  }

  private lineRow(line: OverheadLine, i: number, problems: readonly Problem[]): HTMLElement {
    const cell = (which: Problem['cell'], styleClass: string, field: HTMLElement) => {
      const problem = problems.find((p) => sameCell(p.cell, which));
      return el('td', { class: `value ${styleClass}${problem ? ' invalid' : ''}`, title: problem && t(`overheadProblems.${problem.code}`) }, field);
    };
    const value = (id: ValueId) => cell(id, '', el('input', {
      type: 'text', inputmode: 'decimal', size: 6, value: numberWithMinDecimals(valueOf(line, id), DECIMALS, decimalSeparator()), 'data-value': valueKey(id), 'data-focus': `${i}:${valueKey(id)}`,
      'aria-label': `${line.name}: ${id === 'fws_fwa' ? 'f_ws + f_wa' : `f_s, ${t(`overhead.positions.${id.position}`)}, ${t(`overhead.speedHelp.${id.speed}`)}`}`,
    }));
    return el('tr', { 'data-line': i },
      cell('name', 'text-cell', el('input', { type: 'text', value: line.name, 'data-focus': `${i}:name`, 'aria-label': t('overhead.name') })),
      ...VALUE_IDS.map(value));
  }
}
