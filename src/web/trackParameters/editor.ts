// Editor of a track parameter collection (SPEC.md, section 6). The collection has one or several groups of values, which are chosen, renamed,
// duplicated and removed with the groups dropdown; the chosen one is edited: a table with one parameter per row (fixed: those of the catalogue, with
// their description and symbol), the track type and the side in the columns, one row per speed segment and the merged cells calculated by
// `layout`. Each gesture calls a core edit; the table is repainted whole after every change, recovering the focus of the field the person was
// in.
import { formatNumber, readNumber, fullNumber, numberWithMinDecimals } from '../../core/format';
import { History } from '../../core/history';
import { definitionOf, catalogOrder } from '../../core/trackParameters/catalog';

/**
 * Fixed column widths, in pixels: the table does not change when the window is enlarged, and stays centred. The description of a group is somewhat
 * wider than that of its parameters (about 4/3).
 */
// group: 4/5 of the earlier 150 px; speed: without the split and merge buttons, which are in the context menu of the segment; value: 5/6 of the
// earlier 100 px. parameter: 3/4 of the earlier 160 px, now without the dependency buttons.
const WIDTH = { group: 120, description: 110, parameter: 120, speed: 118, value: 83 } as const;
/** Widths of the safety factor tables, narrower than that of the parameters. */
const SAFETY_WIDTH = { description: 150, symbol: 84, direction: 76, value: 92, pantographDescription: 140 } as const;
import {
  activateDependency,
  changeUpTo,
  changeIncluded,
  changeDescription,
  newGroup,
  splitSegment,
  EditError,
  writeK,
  writePantographK,
  writeValue,
  nodeAt,
  canMergeWithNext,
  separateSide,
  mergeBranchWithNext,
  mergeSegmentWithPrevious,
} from '../../core/trackParameters/edit';
import { withCollectionExtension, COLLECTION_EXTENSION, readCollection, serializeCollection, type FileError } from '../../core/trackParameters/file';
import { settingLevelChangesValues, setTrackTypeLevel, TRACK_TYPE_LEVELS, trackTypeLevel } from '../../core/trackParameters/levels';
import { changeGroup, duplicateGroup, removeGroup, renameGroup } from '../../core/trackParameters/groups';
import {
  K_DIRECTIONS,
  isListNode,
  K_POINTS,
  SCHEMA_VERSION,
  type TrackParameterCollection,
  type KDirection,
  type TrackParameterGroup,
  type TreeNode,
  type ListTreeNode,
  type KPoint,
} from '../../core/trackParameters/model';
import { layout, type ParameterLayout, type SegmentRow, type Rectangle } from '../../core/trackParameters/grid';
import { isValidValue, CELL_PROBLEMS, collectionProblems, groupProblems, type Step, type Problem } from '../../core/trackParameters/validation';
import { isPlatformError, type FileFilter, type Platform } from '../../platform/platform';
import { el, clear } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import type { Section } from '../sections/section';
import { blockEditing } from '../components/readOnly';
import { GroupSelector } from '../components/groupSelector';
import { readOnly, type Mode } from '../mode';
import { symbolOf, kSymbol, pantographKSymbol, mathSymbol } from './symbol';

/** A text from the translations with the symbols h_CR and h_c0 (written `hCR` and `hc0`) in mathematical notation, as in the gauges. */
function withHeightSymbols(text: string): (Node | string)[] {
  return text.split(/(hCR|hc0)/).map((piece) => {
    if (piece === 'hCR') return mathSymbol('h', 'CR', 'hCR');
    if (piece === 'hc0') return mathSymbol('h', 'c0', 'hc0');
    return piece;
  });
}

type Change = (c: TrackParameterGroup) => TrackParameterGroup;
type CollectionChange = (c: TrackParameterCollection) => TrackParameterCollection;

/** An option of the context menu. `marked` flags the current one in a list of options; `confirm` is the question asked before applying a change that loses values. */
interface MenuOption {
  text: string;
  change: Change;
  marked?: boolean;
  confirm?: string;
}

/** What a context menu can have: options, group titles and separators. */
type MenuEntry = MenuOption | { title: string } | { separator: true };

/** File types of the dialogs, in the current language. */
const filters = (): FileFilter[] => [{ name: t('file.filter'), extensions: [COLLECTION_EXTENSION] }];
/** When opening, any JSON as well, for collections saved before the double extension. */
const openFilters = (): FileFilter[] => [...filters(), { name: t('file.jsonFilter'), extensions: ['json'] }];

/** Number of a cell or a segment, with the decimal separator of the language. */
const num = (value: number | null) => fullNumber(value, decimalSeparator());
/** Minimum decimals of the values in metres: 0,02 is seen as «0,020», and 0,0125 keeps all its own. */
const METRE_DECIMALS = 3;

function fileName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath;
}

/** The text of a file error; what was expected is a code (`object`, `number`...) that is translated, or a list of allowed values that is shown as it is. */
function fileErrorText(e: FileError): string {
  const values = e as unknown as Record<string, string>;
  const expected = 'expected' in e && t(`file.expected.${e.expected}`) !== `file.expected.${e.expected}` ? t(`file.expected.${e.expected}`) : (values.expected ?? '');
  return t(`file.${e.code}`, { ...values, expected });
}

/**
 * What the editor cannot lose when the interface is rebuilt (for example, when the language changes): the collection with its history, the chosen
 * group and the file it comes from.
 */
export interface EditorState {
  history: History<TrackParameterCollection>;
  /** Position of the group in view. It belongs to the interface, not to the file: undo does not change it, unless that group disappears. */
  group: number;
  filePath: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  defaultName: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  saved: string;
}

/** Starting state: the default collection, without a file and without changes, at its first group. */
export function initialEditorState(example: TrackParameterCollection, defaultName: string): EditorState {
  return { history: new History(example), group: 0, filePath: null, defaultName, saved: serializeCollection(example) };
}

export class TrackParameterEditor implements Section {
  readonly id = 'trackParameters';
  /** Cuts off the document listeners when the editor is unmounted. */
  private readonly listeners = new AbortController();
  private menu: HTMLElement | null = null;
  private noticeTimer: number | undefined;
  private paintPending = false;
  /** The speed segments with problems of the group in view, as `parameter|criterion|segment`, to paint them red. */
  private segmentsWithProblems = new Set<string>();

  private readonly openFile = el('span', { class: 'open-file' });
  private readonly groupSelector = new GroupSelector({
    choose: (i) => this.chooseGroup(i),
    rename: (name) => this.applyCollection((c) => renameGroup(c, this.groupIndex, name)),
    duplicate: () => this.duplicateGroup(),
    remove: () => void this.removeGroup(),
  }, 'group', { name: t('bar.groupName'), list: t('bar.groupList'), duplicate: t('bar.duplicateGroup'), remove: t('bar.removeGroup') });
  private readonly description = el('input', { type: 'text', id: 'group-description', class: 'group-description', 'aria-label': t('bar.groupDescription') });
  private readonly state = el('span', { class: 'file-state', role: 'status' });
  private readonly undoButton = el('button', { type: 'button', 'data-action': 'undo', title: t('bar.undoShortcut') }, t('bar.undo'));
  private readonly redoButton = el('button', { type: 'button', 'data-action': 'redo', title: t('bar.redoShortcut') }, t('bar.redo'));
  private readonly warning = el('p', { class: 'warning', role: 'alert' });
  private readonly readOnlyNotice = el('p', { class: 'help' }, t('mode.readOnlyNotice'));
  private readonly tableContainer = el('div', { class: 'table-frame' });
  private readonly safetyContainer = el('div', { class: 'safety' });
  private readonly problems = el('section', { class: 'problems', 'aria-label': t('problems.title') });

  constructor(
    private readonly root: HTMLElement,
    private readonly platform: Platform,
    /** The editor works on this object, which outlives it: a new editor continues where the previous one left off. */
    private readonly e: EditorState,
    /** The current working mode: in the normal one, the track parameters are read-only. */
    private readonly mode: () => Mode,
  ) {}

  private get readOnly(): boolean {
    return readOnly(this.mode());
  }

  /** On switching to this section, the mode may have changed. */
  onShow(): void {
    this.paint();
  }

  /** Only with the section in view does it respond to the keyboard and set the window title. */
  private get visible(): boolean {
    return !this.root.hidden;
  }

  /** The open file or, if there is none, «New collection». */
  private get fileName(): string {
    return this.e.filePath ? fileName(this.e.filePath) : (this.e.defaultName ?? t('bar.newCollection'));
  }

  windowTitle(): string {
    return this.fileName;
  }

  /** When closing the application, it asks if there are unsaved changes. */
  async canClose(): Promise<boolean> {
    return !this.modified || this.platform.ask(t('questions.close'), t('questions.title'));
  }

  unmount(): void {
    this.listeners.abort();
    this.closeMenu();
    window.clearTimeout(this.noticeTimer);
    clear(this.root);
  }

  private get collection(): TrackParameterCollection {
    return this.e.history.value;
  }

  /** The chosen group, which still exists even if undo has removed groups. */
  private get groupIndex(): number {
    return Math.min(this.e.group, this.collection.groups.length - 1);
  }

  private get group(): TrackParameterGroup {
    return this.collection.groups[this.groupIndex]!;
  }

  private get modified(): boolean {
    return serializeCollection(this.collection) !== this.e.saved;
  }

  mount(): void {
    const button = (action: string, text: string, title?: string) => el('button', { type: 'button', 'data-action': action, title: title }, text);
    // Two lines: at the top, the buttons; below, the group and its description.
    const buttons = el(
      'div',
      { class: 'bar-row', role: 'toolbar', 'aria-label': t('sections.trackParameters') },
      button('newCollection', t('bar.new')),
      button('open', t('bar.open')),
      button('save', t('bar.save'), t('bar.saveShortcut')),
      button('saveAs', t('bar.saveAs')),
      el('span', { class: 'separator' }),
      this.undoButton,
      this.redoButton,
      el('span', { class: 'gap' }),
      this.state,
    );
    const data = el(
      'div',
      { class: 'bar-row' },
      el('label', { for: 'group-name' }, t('bar.group')),
      this.groupSelector.element,
      el('label', { for: 'group-description', class: 'separate-label' }, t('bar.description')),
      this.description,
    );
    const bar = el('div', { class: 'bar' }, buttons, data);
    this.root.append(
      el('header', { class: 'section-header' }, el('h1', {}, t('sections.trackParameters')), this.openFile),
      bar,
      this.readOnlyNotice,
      this.warning,
      this.tableContainer,
      this.safetyContainer,
      this.problems,
    );
    bar.addEventListener('click', (ev) => this.onBarPress(ev.target as HTMLElement));
    this.description.addEventListener('change', () => this.apply((c) => changeDescription(c, this.description.value.trim())));
    this.tableContainer.addEventListener('change', (ev) => this.onFieldChange(ev.target as HTMLElement));
    this.tableContainer.addEventListener('click', (ev) => this.onTablePress(ev.target as HTMLElement));
    this.safetyContainer.addEventListener('change', (ev) => this.onSafetyChange(ev.target as HTMLElement));
    this.tableContainer.addEventListener('contextmenu', (ev) => this.onContextMenu(ev));
    const { signal } = this.listeners;
    document.addEventListener('keydown', (ev) => this.onKeyPress(ev), { signal });
    document.addEventListener('pointerdown', (ev) => {
      if (this.menu && !this.menu.contains(ev.target as Node)) this.closeMenu();
    }, { signal });
    this.paint();
  }

  // --- Changes ---

  /** Applies an edit to the chosen group; if it is not valid, it notifies and leaves everything as it was. */
  private apply(change: Change): void {
    this.applyCollection((c) => changeGroup(c, this.groupIndex, change));
  }

  /** Applies an edit to the collection; returns whether it was done. */
  private applyCollection(change: CollectionChange): boolean {
    if (this.readOnly) return false;
    let done = false;
    try {
      this.e.history.commit(change(this.collection));
      done = true;
    } catch (e) {
      if (!(e instanceof EditError)) throw e;
      this.notify(t(`edit.${e.code}`, { detail: e.detail ?? '' }));
    }
    this.schedulePaint();
    return done;
  }

  // --- Groups ---

  private chooseGroup(i: number): void {
    this.e.group = i;
    this.paint();
  }

  /** Duplicates the chosen group, switches to the copy and leaves its name ready to be changed. */
  private duplicateGroup(): void {
    const i = this.groupIndex;
    if (!this.applyCollection((c) => duplicateGroup(c, i))) return;
    this.e.group = i + 1;
    this.paint();
    this.groupSelector.editName();
  }

  private async removeGroup(): Promise<void> {
    const i = this.groupIndex;
    if (!(await this.platform.ask(t('questions.removeGroup', { group: this.group.name }), t('questions.title')))) return;
    if (this.applyCollection((c) => removeGroup(c, i))) this.e.group = Math.max(0, i - 1);
  }

  /** The repaint waits for the focus to reach its destination (when moving from one field to another with Tab or the mouse). */
  private schedulePaint(): void {
    if (this.paintPending) return;
    this.paintPending = true;
    window.setTimeout(() => {
      this.paintPending = false;
      this.paint();
    }, 0);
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

  private async newCollection(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    this.e.history.reset({ schema_version: SCHEMA_VERSION, groups: [newGroup(t('bar.initialGroup'))] });
    this.e.group = 0;
    this.e.filePath = null;
    this.e.defaultName = null;
    this.e.saved = '';
    this.paint();
  }

  private async open(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    try {
      const filePath = await this.platform.chooseToOpen(t('file.openTitle'), openFilters());
      if (!filePath) return;
      const reading = readCollection(await this.platform.read(filePath));
      if (!reading.ok) {
        this.notify([t('file.couldNotOpen'), ...reading.errors.map(fileErrorText)].join(' '));
        return;
      }
      this.e.history.reset(reading.collection);
      this.e.group = 0;
      this.e.filePath = filePath;
      this.e.defaultName = null;
      this.e.saved = serializeCollection(reading.collection);
      this.paint();
    } catch (e) {
      this.platformError(e, 'file.couldNotRead');
    }
  }

  private async save(asNew: boolean): Promise<void> {
    try {
      const suggested = withCollectionExtension(this.collection.groups[0]?.name.trim() || 'collection');
      // The double extension is ensured in the name chosen in the dialog; a file that is already open keeps its own.
      const chosen = asNew || !this.e.filePath ? await this.platform.chooseToSave(t('file.saveTitle'), suggested, filters()) : null;
      const filePath = chosen ? withCollectionExtension(chosen) : asNew ? null : this.e.filePath;
      if (!filePath) return;
      const content = serializeCollection(this.collection);
      await this.platform.write(filePath, content);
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
    if (!this.visible) return;
    if (ev.key === 'Escape') this.closeMenu();
    if (this.readOnly || !(ev.ctrlKey || ev.metaKey)) return;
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
    if (!(target instanceof HTMLInputElement)) return;
    const { action, param = '' } = target.dataset;
    if (action === 'value') this.onValueChange(target, param);
    else if (action === 'up_to') this.onUpToChange(target, param);
  }

  private onValueChange(field: HTMLInputElement, param: string): void {
    const num = readNumber(field.value);
    if (num === 'invalid' || num === null) {
      this.notify(t(num === null ? 'values.empty' : 'values.notANumber'));
      this.schedulePaint();
      return;
    }
    const path = JSON.parse(field.dataset.path ?? '[]') as Step[];
    this.apply((c) => writeValue(c, param, path, num));
  }

  private onUpToChange(field: HTMLInputElement, param: string): void {
    const num = readNumber(field.value);
    if (num === 'invalid' || num === null || !Number.isInteger(num)) {
      this.notify(t(num === null ? 'values.empty' : num === 'invalid' ? 'values.notANumber' : 'values.integerSegment'));
      this.schedulePaint();
      return;
    }
    const { criterion = '', segment = '0' } = field.dataset;
    this.apply((c) => changeUpTo(c, param, criterion, Number(segment), num));
  }

  private onSafetyChange(target: HTMLElement): void {
    if (!(target instanceof HTMLInputElement)) return;
    const num = readNumber(target.value);
    if (num === 'invalid' || num === null) {
      this.notify(t(num === null ? 'values.empty' : 'values.notANumber'));
      this.schedulePaint();
      return;
    }
    const { action, direction, point } = target.dataset;
    if (action === 'k') this.apply((c) => writeK(c, direction as KDirection, point as KPoint, num));
    else if (action === 'pantographK') this.apply((c) => writePantographK(c, num));
  }

  private onTablePress(target: HTMLElement): void {
    const button = target.closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    const { action, param = '', criterion = '', segment = '0' } = button.dataset;
    const k = Number(segment);
    if (action === 'included') this.apply((c) => changeIncluded(c, param, criterion, k, button.dataset.included !== 'true'));
  }

  // --- Cell menu ---

  /**
   * The menu of a value cell. First, how many values the parameter has according to the track type (one for the six cells, two or three), with the
   * current one marked. Then, link the inside and the outside of the cell (which start sharing a value) or unlink them, and split the parameter into
   * speed bands if it does not have them yet.
   */
  private cellOptions(param: string, path: readonly Step[]): MenuEntry[] {
    const p = this.group.parameters.find((x) => x.id === param);
    if (!p) return [];
    const level = trackTypeLevel(p);
    const inputs: MenuEntry[] = [{ title: t('menu.parameterValues') }];
    for (const n of TRACK_TYPE_LEVELS) {
      inputs.push({
        text: t(`menu.level.${n}`), marked: level === n, change: (c) => setTrackTypeLevel(c, param, n),
        ...(level !== n && settingLevelChangesValues(this.group, param, n) ? { confirm: t('questions.loseLevel', { parameter: param }) } : {}),
      });
    }
    inputs.push({ separator: true });
    const sideStep = path.findIndex((step) => 'branch' in step && step.criterion === 'side');
    if (sideStep === -1) {
      inputs.push({ text: t('menu.unlinkSide'), change: (c) => separateSide(c, param, path) });
    } else {
      const prefix = path.slice(0, sideStep);
      if (canMergeWithNext(nodeAt(p.tree, prefix) as ListTreeNode, 0)) inputs.push({ text: t('menu.linkSide'), change: (c) => mergeBranchWithNext(c, param, prefix, 0) });
    }
    return inputs;
  }

  /**
   * The menu of the speed cell. If the parameter does not depend on the speed, it splits it into bands (two segments); if it does, it splits the
   * segment of the cell in two and, if it is not the first one, merges it with the previous one.
   */
  private segmentOptions(cell: HTMLElement): MenuEntry[] {
    const { param = '', criterion = '', segment = '0' } = cell.dataset;
    if (criterion === '') return [{ text: t('menu.speedBands'), change: (c) => activateDependency(c, param, 'V') }];
    const k = Number(segment);
    const options: MenuOption[] = [{ text: t('table.splitSegment'), change: (c) => splitSegment(c, param, criterion, k) }];
    if (k > 0) options.push({ text: t('table.mergeSegment'), change: (c) => mergeSegmentWithPrevious(c, param, criterion, k) });
    return options;
  }

  private onContextMenu(ev: MouseEvent): void {
    const target = ev.target as HTMLElement;
    const segment = target.closest<HTMLElement>('td.v[data-param]');
    const cell = target.closest<HTMLElement>('td.value');
    if (this.readOnly || (!segment && !cell)) return;
    ev.preventDefault();
    const field = cell?.querySelector<HTMLInputElement>('input');
    const options = segment ? this.segmentOptions(segment) : field ? this.cellOptions(field.dataset.param ?? '', JSON.parse(field.dataset.path ?? '[]') as Step[]) : [];
    this.closeMenu();
    const menu = el('div', { class: 'menu', role: 'menu' });
    for (const input of options) {
      if ('title' in input) {
        menu.append(el('p', { class: 'menu-title' }, input.title));
      } else if ('separator' in input) {
        menu.append(el('hr', { class: 'menu-divider' }));
      } else {
        const button = el('button', { type: 'button', role: input.marked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': input.marked === undefined ? undefined : String(input.marked) }, input.text);
        button.addEventListener('click', () => {
          this.closeMenu();
          void this.applyOption(input);
        });
        menu.append(button);
      }
    }
    menu.style.left = `${ev.clientX}px`;
    menu.style.top = `${ev.clientY}px`;
    document.body.append(menu);
    this.menu = menu;
    menu.querySelector('button')?.focus();
  }

  /** Applies the chosen option; if it loses values, it asks first. */
  private async applyOption(option: MenuOption): Promise<void> {
    if (option.confirm && !(await this.platform.ask(option.confirm, t('questions.title')))) return;
    this.apply(option.change);
  }

  private closeMenu(): void {
    this.menu?.remove();
    this.menu = null;
  }

  // --- Painting ---

  private paint(): void {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    const focusRoot = this.root;
    const c = this.group;
    this.groupSelector.block(this.readOnly);
    this.groupSelector.paint(this.collection.groups.map((g) => g.name), this.groupIndex);
    if (document.activeElement !== this.description) this.description.value = c.description;
    this.openFile.textContent = this.fileName;
    this.state.textContent = this.modified ? t('bar.unsavedChanges') : '';
    this.state.classList.toggle('with-changes', this.modified);
    this.undoButton.disabled = !this.e.history.canUndo;
    this.redoButton.disabled = !this.e.history.canRedo;
    if (this.visible) document.title = `${this.windowTitle()} · ${t('app.name')}`;
    clear(this.tableContainer);
    const problems = [...collectionProblems(this.collection), ...groupProblems(c)];
    this.segmentsWithProblems = this.segmentsOf(problems);
    const table = this.table(c);
    this.tableContainer.append(table);
    // The safety tables, together, occupy exactly the width of the parameters one (plus their two borders).
    this.safetyContainer.style.width = `calc(${table.style.width} + 2px)`;
    clear(this.safetyContainer);
    this.safetyContainer.append(this.kTable(c), this.pantographKTable(c));
    this.paintProblems(c, problems.filter((p) => !CELL_PROBLEMS.has(p.code)));
    this.applyMode();
    if (focus) focusRoot.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)?.focus();
  }

  /** In read-only mode, the edit and save buttons are disabled and the tables and the description can no longer be written. */
  private applyMode(): void {
    const reading = this.readOnly;
    this.readOnlyNotice.hidden = !reading;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.bar-row button[data-action]')) {
      if (reading && b.dataset.action !== 'open') b.disabled = true;
      else if (!reading && ['newCollection', 'save', 'saveAs'].includes(b.dataset.action ?? '')) b.disabled = false;
    }
    this.description.readOnly = reading;
    for (const zone of [this.tableContainer, this.safetyContainer]) blockEditing(zone, reading);
  }

  private table(c: TrackParameterGroup): HTMLTableElement {
    const d = layout(c);
    const levels = Math.max(1, d.headers.length);
    const columns = d.columns.length;
    const headerRows = d.headers.length > 0
      ? d.headers.map((row, level) => el('tr', {},
          level === 0 && el('th', { class: 'th-description', rowspan: levels, colspan: 2 }, t('table.description')),
          level === 0 && el('th', { class: 'th-parameter', rowspan: levels }, t('table.parameter')),
          level === 0 && el('th', { class: 'th-v', rowspan: levels }, d.segmentCriteria.map((x) => `${t(`criteria.name.${x.id}`)} (${x.unit})`).join(', ')),
          ...row.map((cell) => el('th', { colspan: cell.columns }, t(`criteria.values.${cell.value}`)))))
      : [el('tr', {}, el('th', { class: 'th-description', colspan: 2 }, t('table.description')), el('th', { class: 'th-parameter' }, t('table.parameter')), el('th', { class: 'th-v' }), el('th', {}, ''))];
    const body = el('tbody');
    const ordered = [...d.parameters].sort((a, b) => catalogOrder(a.parameter.id) - catalogOrder(b.parameter.id));
    const descriptions = this.descriptionCells(ordered);
    for (const dp of ordered) body.append(...this.parameterRows(dp, columns, descriptions.get(dp.parameter.id) ?? []));
    const widthOf = (width: number) => el('col', { style: `width: ${width}px` });
    const fixedColumns = el('colgroup', {},
      widthOf(WIDTH.group), widthOf(WIDTH.description), widthOf(WIDTH.parameter), widthOf(WIDTH.speed),
      ...Array.from({ length: Math.max(1, columns) }, () => widthOf(WIDTH.value)));
    const width = WIDTH.group + WIDTH.description + WIDTH.parameter + WIDTH.speed + Math.max(1, columns) * WIDTH.value;
    return el('table', { class: 'parameters-table track-table', style: `width: ${width}px` }, fixedColumns, el('thead', {}, ...headerRows), body);
  }

  /**
   * A safety factor table, with its columns and its header, inside a rounded frame like that of the parameters table. The given widths are minimums:
   * with `elastic`, the frame takes the space left by the other table and the columns share the surplus proportionally.
   */
  private safetyTable(widths: readonly number[], header: readonly HTMLElement[], rows: readonly HTMLTableRowElement[], elastic: boolean): HTMLElement {
    const width = widths.reduce((sum, a) => sum + a, 0);
    const table = el('table', { class: 'parameters-table safety-table', style: `width: 100%; min-width: ${width}px` },
      el('colgroup', {}, ...widths.map((a) => el('col', { style: `width: ${a}px` }))),
      el('thead', {}, el('tr', {}, ...header)),
      el('tbody', {}, ...rows));
    const style = elastic ? `flex: 1 1 ${width + 2}px` : `flex: 0 0 ${width + 2}px`;
    return el('div', { class: 'table-frame safety-frame', style: style }, table);
  }

  private safetyField(value: number, data: Record<string, string>, label: string): HTMLTableCellElement {
    const invalid = !isValidValue(value);
    return el('td', { class: `value${invalid ? ' invalid' : ''}`, title: invalid ? t('edit.non_positive_value') : formatNumber(value, 6, decimalSeparator()) },
      el('input', { type: 'text', inputmode: 'decimal', size: 6, value: num(value), 'aria-label': label, ...data }));
  }

  /** K: description and symbol merged over the two rows (lateral and vertical), and one value per point of the contour. */
  private kTable(c: TrackParameterGroup): HTMLElement {
    const pointName = (p: KPoint) => t(`safety.k.points.${p}`);
    const rows = K_DIRECTIONS.map((direction, f) => {
      const row = el('tr', { class: f === 0 ? 'first' : '' });
      if (f === 0) {
        row.append(
          el('td', { class: 'description', rowspan: K_DIRECTIONS.length }, t('safety.k.description')),
          el('td', { class: 'parameter', rowspan: K_DIRECTIONS.length }, el('span', { class: 'symbol' }, kSymbol())));
      }
      row.append(el('td', { class: 'direction' }, t(`safety.k.directions.${direction}`)));
      for (const point of K_POINTS) {
        const label = t('safety.k.valueOf', { direction: t(`safety.k.directions.${direction}`), point: pointName(point).replace('\n', ' ') });
        row.append(this.safetyField(c.safety.K[direction][point], { 'data-action': 'k', 'data-direction': direction, 'data-point': point, 'data-focus': `k:${direction}:${point}` }, label));
      }
      return row;
    });
    const header = [
      el('th', { class: 'th-description' }, t('safety.k.descriptionHeader')),
      el('th', {}, t('safety.k.symbolHeader')),
      el('th', {}, t('safety.k.directionHeader')),
      ...K_POINTS.map((p) => el('th', { class: 'th-point' }, ...withHeightSymbols(pointName(p)))),
    ];
    const { description, symbol, direction, value } = SAFETY_WIDTH;
    return this.safetyTable([description, symbol, direction, ...K_POINTS.map(() => value)], header, rows, true);
  }

  /** k': a single cell with its value. */
  private pantographKTable(c: TrackParameterGroup): HTMLElement {
    const row = el('tr', { class: 'first' },
      el('td', { class: 'description' }, t('safety.pantographK.description')),
      el('td', { class: 'parameter' }, el('span', { class: 'symbol' }, pantographKSymbol())),
      this.safetyField(c.safety.pantograph_k, { 'data-action': 'pantographK', 'data-focus': 'pantographK' }, t('safety.pantographK.value')));
    const header = [
      el('th', { class: 'th-description' }, t('safety.pantographK.descriptionHeader')),
      el('th', {}, t('safety.pantographK.symbolHeader')),
      el('th', {}, t('safety.pantographK.valueHeader')),
    ];
    const { pantographDescription, symbol, value } = SAFETY_WIDTH;
    return this.safetyTable([pantographDescription, symbol, value], header, [row], false);
  }

  /**
   * Description cells of each parameter, in two columns. A parameter without a group occupies both with its description. In a group (consecutive
   * parameters of the catalogue with a common description), the first one carries the group cell, which spans the rows of all of them, and each one
   * its description to the right.
   */
  private descriptionCells(ordered: readonly ParameterLayout[]): Map<string, HTMLTableCellElement[]> {
    const rowsOf = (dp: ParameterLayout) => (dp.problem ? 1 : Math.max(1, dp.rows));
    const groupOf = (dp: ParameterLayout | undefined) => (dp ? definitionOf(dp.parameter.id)?.group : undefined);
    const result = new Map<string, HTMLTableCellElement[]>();
    ordered.forEach((dp, i) => {
      const id = dp.parameter.id;
      const description = t(`trackParameters.description.${id}`);
      const group = groupOf(dp);
      if (!group) {
        result.set(id, [el('td', { class: 'description', colspan: 2, rowspan: rowsOf(dp) }, description)]);
        return;
      }
      const cells: HTMLTableCellElement[] = [];
      if (groupOf(ordered[i - 1]) !== group) {
        let rows = 0;
        for (let j = i; j < ordered.length && groupOf(ordered[j]) === group; j++) rows += rowsOf(ordered[j]!);
        cells.push(el('td', { class: 'group-description', rowspan: rows }, t(`trackParameters.groups.${group}`)));
      }
      cells.push(el('td', { class: 'sub-description', rowspan: rowsOf(dp) }, description));
      result.set(id, cells);
    });
    return result;
  }

  private parameterRows(dp: ParameterLayout, columns: number, description: readonly HTMLTableCellElement[]): HTMLTableRowElement[] {
    const id = dp.parameter.id;
    const parameterCell = this.parameterCell(dp);
    if (dp.problem) {
      return [el('tr', { class: 'first' }, ...description, parameterCell, el('td', { class: 'v no-segments' }, t('table.withoutSegments')),
        el('td', { class: 'not-drawable', colspan: columns }, t(`table.${dp.problem}`)))];
    }
    return Array.from({ length: dp.rows }, (_, f) => {
      const row = el('tr', { class: `${f === 0 ? 'first' : ''}${dp.rows > 1 ? ' with-segments' : ''}`.trim() });
      if (f === 0) row.append(...description, parameterCell);
      row.append(this.segmentCell(dp, f));
      for (const r of dp.rectangles.filter((x) => x.row === f).sort((a, b) => a.column - b.column)) row.append(this.valueCell(id, r));
      return row;
    });
  }

  /** The symbol of the parameter and its unit. */
  private parameterCell(dp: ParameterLayout): HTMLTableCellElement {
    const p = dp.parameter;
    const unit = definitionOf(p.id)?.unit;
    return el('td', { class: 'parameter', rowspan: Math.max(1, dp.rows) },
      el('div', { class: 'symbol-line' },
        el('span'),
        el('span', { class: 'symbol' }, symbolOf(p.id)),
        el('span', { class: 'unit' }, unit ? t(`trackParameters.units.${unit}`) : '')));
  }

  private segmentCell(dp: ParameterLayout, f: number): HTMLTableCellElement {
    const criterion = dp.segmentCriterion;
    const segment: SegmentRow | undefined = dp.segments[f];
    if (!criterion || !segment) return el('td', { class: 'v no-segments', 'data-param': dp.parameter.id }, t('table.withoutSegments'));
    const data = { 'data-param': dp.parameter.id, 'data-criterion': criterion, 'data-segment': f };
    const final = segment.up_to === null
      ? [el('span', { class: 'op' }, '<'), el('span', { class: 'infinity', title: t('table.finalSegment') }, '∞')]
      : [
        el('button', { type: 'button', class: 'op op-button', 'data-action': 'included', 'data-included': String(segment.included), title: t(segment.included ? 'table.included' : 'table.notIncluded'), ...data }, segment.included ? '≤' : '<'),
        el('input', {
          type: 'text', inputmode: 'numeric', maxlength: 3, size: 3, class: 'up-to-field', value: num(segment.up_to),
          'data-action': 'up_to', 'data-focus': `upTo:${dp.parameter.id}:${f}`, 'aria-label': t('table.segmentEnd', { n: f + 1 }), ...data,
        }),
      ];
    const withProblem = this.segmentsWithProblems.has(`${dp.parameter.id}|${criterion}|${f}`);
    return el('td', { class: `v${withProblem ? ' invalid' : ''}`, ...data },
      el('div', { class: 'interval' },
        el('span', { class: 'num' }, num(segment.from)),
        el('span', { class: 'op' }, segment.fromIncluded ? '≤' : '<'),
        el('span', { class: 'variable' }, criterion),
        ...final));
  }

  /** The value of a cell: parameters in metres, with at least three decimals. */
  private cellValue(param: string, value: number): string {
    return definitionOf(param)?.unit === 'm' ? numberWithMinDecimals(value, METRE_DECIMALS, decimalSeparator()) : num(value);
  }

  private valueCell(param: string, r: Rectangle): HTMLTableCellElement {
    const combined = r.columns > 1 || r.rows > 1;
    const invalid = !isValidValue(r.value);
    return el('td', { class: `value${combined ? ' combined' : ''}${invalid ? ' invalid' : ''}`, colspan: r.columns, rowspan: r.rows, title: invalid ? t('edit.non_positive_value') : formatNumber(r.value, 6, decimalSeparator()) },
      el('input', {
        type: 'text', inputmode: 'decimal', size: 6, value: this.cellValue(param, r.value), 'data-action': 'value', 'data-param': param,
        'data-path': JSON.stringify(r.path), 'data-focus': `value:${param}:${r.row}:${r.column}`, 'aria-label': t('table.valueOf', { parameter: param }),
      }));
  }

  /** The speed segments that have a problem, to mark them in their cell. */
  private segmentsOf(problems: readonly Problem[]): Set<string> {
    const segments = new Set<string>();
    for (const p of problems) {
      const step = p.where.path.at(-1);
      if (CELL_PROBLEMS.has(p.code) && p.where.parameter && step && 'segment' in step) segments.add(`${p.where.parameter}|${step.criterion}|${step.segment}`);
    }
    return segments;
  }

  /**
   * The problems that have no cell to be flagged on (a group without a name, a value without a cell...): they only appear if there are any, with a
   * red background. Those of a cell are seen in the cell itself.
   */
  private paintProblems(c: TrackParameterGroup, withoutCell: readonly Problem[]): void {
    clear(this.problems);
    this.problems.hidden = withoutCell.length === 0;
    if (withoutCell.length === 0) return;
    this.problems.append(
      el('h2', {}, t('problems.title')),
      el('p', {}, t('problems.warning')),
      el('ul', {}, ...withoutCell.map((p) => el('li', {}, `${this.location(c, p)}: ${t(`problems.${p.code}`, { detail: p.detail ?? '' })}`))));
  }

  /** Where a problem is, in words: the parameter and the cells or segments of its path. */
  private location(c: TrackParameterGroup, p: Problem): string {
    if (!p.where.parameter) return t('problems.inCollection');
    const parts = [p.where.parameter];
    let n: TreeNode | undefined = c.parameters.find((x) => x.id === p.where.parameter)?.tree;
    for (const step of p.where.path) {
      if ('branch' in step && n && isListNode(n)) {
        const branch = n.branches[step.branch];
        parts.push((branch?.values ?? []).map((v) => t(`criteria.values.${v}`)).join(' + '));
        n = branch?.tree;
      } else if ('segment' in step) {
        parts.push(`${t(`criteria.name.${step.criterion}`)} ${step.segment + 1}`);
        n = n && 'segments' in n ? n.segments[step.segment] : undefined;
      }
    }
    return parts.join(' › ');
  }
}
