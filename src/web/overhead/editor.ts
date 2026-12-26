// Editor of a collection of overhead contact lines (SPEC.md, section 6): a table with one row per line, with its country, its name, the uplift of the
// contact wire at the midspan and at the support, and f_ws + f_wa. Each gesture calls an edit of the core and everything is repainted, recovering the
// focus of the field the person was in.
import { fullNumber, readNumber } from '../../core/format';
import { History } from '../../core/history';
import { COUNTRIES, isCountry } from '../../core/overhead/countries';
import { addLine, changeCountry, duplicateLine, OverheadEditError, removeLine, renameLine, writeValue } from '../../core/overhead/edit';
import { OVERHEAD_EXTENSION, readOverheadCollection, serializeOverheadCollection, withOverheadExtension } from '../../core/overhead/file';
import { POSITIONS, SCHEMA_VERSION, SPEEDS, VALUE_IDS, valueOf, type OverheadCollection, type OverheadLine, type ValueId } from '../../core/overhead/model';
import { collectionProblems, type Problem } from '../../core/overhead/validation';
import { isPlatformError, type FileFilter, type Platform } from '../../platform/platform';
import { ContextMenu } from '../components/contextMenu';
import { blockEditing } from '../components/readOnly';
import { clear, el } from '../dom';
import { fileErrorText, fileName, withAnyJson, writeFile } from '../files';
import { collectionsFolder } from '../folders';
import { currentLanguage, decimalSeparator, t } from '../i18n/i18n';
import { readOnly, type Mode } from '../mode';
import type { Section } from '../sections/section';
import { mathSymbol } from '../trackParameters/symbol';

/** What the editor cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface OverheadEditorState {
  history: History<OverheadCollection>;
  filePath: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  defaultName: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  saved: string;
}

export function initialOverheadState(collection: OverheadCollection, defaultName: string): OverheadEditorState {
  return { history: new History(collection), filePath: null, defaultName, saved: serializeOverheadCollection(collection) };
}

/** The country of the first line of a collection; the next ones start with that of the previous row. */
const FIRST_COUNTRY = 'ES';

const COLUMN_WIDTHS = [160, 180, 115, 115, 115, 115, 110] as const;

const filters = (): FileFilter[] => [{ name: t('overhead.file.filter'), extensions: [OVERHEAD_EXTENSION] }];

/** The identifier of a cell in its field; the values are looked up by their position in `VALUE_IDS`. */
const valueKey = (id: ValueId) => String(VALUE_IDS.indexOf(id));
const sameCell = (a: Problem['cell'], b: Problem['cell']) => (typeof a === 'object' && typeof b === 'object' ? a.position === b.position && a.speed === b.speed : a === b);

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
  private readonly readOnlyNotice = el('p', { class: 'help' }, t('mode.readOnlyNotice'));
  private readonly table = el('div', { class: 'table-frame' });
  private readonly addButton = el('button', { type: 'button' }, t('overhead.add'));
  /** The countries with their names in the current language, in its alphabetical order. */
  private readonly countries: readonly { code: string; name: string }[];

  constructor(
    private readonly root: HTMLElement,
    private readonly platform: Platform,
    /** The editor works on this object, which outlives it: a new editor continues where the previous one left off. */
    private readonly e: OverheadEditorState,
    /** The current working mode: in the normal one, the collection is read-only. */
    private readonly mode: () => Mode,
  ) {
    const names = new Intl.DisplayNames([currentLanguage()], { type: 'region' });
    this.countries = COUNTRIES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, currentLanguage()));
  }

  private get readOnly(): boolean {
    return readOnly(this.mode());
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
    const buttons = el('div', { class: 'bar-row', role: 'toolbar', 'aria-label': t('sections.overhead') },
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
      el('header', { class: 'section-header' }, el('h1', {}, t('sections.overhead')), this.openFile),
      el('div', { class: 'bar' }, buttons),
      this.readOnlyNotice,
      this.warning,
      this.table,
      el('div', {}, this.addButton),
      el('p', { class: 'help overhead-help' }, t('overhead.help')),
    );
    buttons.addEventListener('click', (ev) => this.onBarPress(ev.target as HTMLElement));
    this.addButton.addEventListener('click', () => this.addAt(this.collection.overhead_lines.length));
    this.table.addEventListener('change', (ev) => this.onFieldChange(ev.target as HTMLElement));
    this.table.addEventListener('contextmenu', (ev) => this.onContextMenu(ev));
    document.addEventListener('keydown', (ev) => this.onKeyPress(ev), { signal: this.listeners.signal });
    this.paint();
  }

  // --- Changes ---

  /** Applies an edit to the collection; returns whether it was done. If it is not valid, it notifies and leaves everything as it was. */
  private apply(change: (c: OverheadCollection) => OverheadCollection): boolean {
    if (this.readOnly) return false;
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

  /** Adds a line at position `i`, with the country of the previous one, and leaves its name ready to be changed. */
  private addAt(i: number): void {
    const country = this.collection.overhead_lines[i - 1]?.country ?? '';
    if (this.apply((c) => addLine(c, i, isCountry(country) ? country : FIRST_COUNTRY, t('overhead.fresh')))) this.editName(i);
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
    if (this.readOnly && action !== 'open') return;
    if (action === 'newCollection') void this.newCollection();
    else if (action === 'open') void this.open();
    else if (action === 'save') void this.save(false);
    else if (action === 'saveAs') void this.save(true);
    else if (action === 'undo' && this.e.history.undo()) this.paint();
    else if (action === 'redo' && this.e.history.redo()) this.paint();
  }

  private onKeyPress(ev: KeyboardEvent): void {
    if (this.root.hidden || this.readOnly || !(ev.ctrlKey || ev.metaKey)) return;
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
    if (target instanceof HTMLSelectElement) this.apply((c) => changeCountry(c, i, target.value));
    else if (target instanceof HTMLInputElement && target.dataset.value === undefined) this.apply((c) => renameLine(c, i, target.value));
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
    if (this.readOnly || !row) return;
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
    this.table.append(this.linesTable(collectionProblems(this.collection)));
    this.applyMode();
    if (focus) this.table.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)?.focus();
  }

  /** In read-only mode a collection can be opened, but not edited or saved. */
  private applyMode(): void {
    const reading = this.readOnly;
    this.readOnlyNotice.hidden = !reading;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.bar-row button[data-action]')) b.disabled = reading && b.dataset.action !== 'open';
    this.undoButton.disabled ||= !this.e.history.canUndo;
    this.redoButton.disabled ||= !this.e.history.canRedo;
    this.addButton.hidden = reading;
    blockEditing(this.table, reading);
  }

  private linesTable(problems: readonly Problem[]): HTMLTableElement {
    const fs = () => mathSymbol('f', 's', 'f_s');
    const speed = (which: (typeof SPEEDS)[number]) => el('th', { title: t(`overhead.speedHelp.${which}`) },
      fs(), ' (', ...(which === 'vmax' ? [mathSymbol('V', 'max', 'V_max')] : [mathSymbol('V', '', 'V'), ' = 0']), ') [mm]');
    return el('table', { class: 'parameters-table overhead-table', 'aria-label': t('overhead.table') },
      el('colgroup', {}, ...COLUMN_WIDTHS.map((width) => el('col', { style: `width: ${width}px` }))),
      el('thead', {},
        el('tr', {},
          el('th', { rowspan: 2 }, t('overhead.country')),
          el('th', { rowspan: 2 }, t('overhead.name')),
          ...POSITIONS.map((position) => el('th', { colspan: 2, title: t(`overhead.positionHelp.${position}`) }, t(`overhead.positions.${position}`))),
          el('th', { rowspan: 2, title: t('overhead.fwsFwaHelp') }, mathSymbol('f', 'ws', 'f_ws'), ' + ', mathSymbol('f', 'wa', 'f_wa'), el('div', {}, '[mm]'))),
        el('tr', {}, ...POSITIONS.flatMap(() => SPEEDS.map(speed)))),
      el('tbody', {}, ...this.collection.overhead_lines.map((line, i) => this.lineRow(line, i, problems.filter((p) => p.line === i)))));
  }

  private lineRow(line: OverheadLine, i: number, problems: readonly Problem[]): HTMLElement {
    const cell = (which: Problem['cell'], styleClass: string, field: HTMLElement) => {
      const problem = problems.find((p) => sameCell(p.cell, which));
      return el('td', { class: `value ${styleClass}${problem ? ' invalid' : ''}`, title: problem && t(`overheadProblems.${problem.code}`) }, field);
    };
    const value = (id: ValueId) => cell(id, '', el('input', {
      type: 'text', inputmode: 'decimal', size: 6, value: fullNumber(valueOf(line, id), decimalSeparator()), 'data-value': valueKey(id), 'data-focus': `${i}:${valueKey(id)}`,
      'aria-label': `${line.name}: ${id === 'fws_fwa' ? 'f_ws + f_wa' : `f_s, ${t(`overhead.positions.${id.position}`)}, ${t(`overhead.speedHelp.${id.speed}`)}`}`,
    }));
    return el('tr', { 'data-line': i },
      cell('country', 'text-cell', this.countrySelector(line, i)),
      cell('name', 'text-cell', el('input', { type: 'text', value: line.name, 'data-focus': `${i}:name`, 'aria-label': t('overhead.name') })),
      ...VALUE_IDS.map(value));
  }

  /** The dropdown of countries; a code that is not known, which a file can bring, is also shown. */
  private countrySelector(line: OverheadLine, i: number): HTMLSelectElement {
    const options = isCountry(line.country) ? this.countries : [{ code: line.country, name: line.country }, ...this.countries];
    const selector = el('select', { 'data-focus': `${i}:country`, 'aria-label': t('overhead.country') }, ...options.map(({ code, name }) => el('option', { value: code }, name)));
    selector.value = line.country;
    return selector;
  }
}
