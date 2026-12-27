// Editor of a collection of reference gauges (SPEC.md, section 6). The collection has one or several gauges, which are chosen, renamed, duplicated
// and removed with the dropdown; the chosen one is edited. On the left, its drawing (which is not edited) and on the right the table of its points:
// the b and h coordinates are written, and the name of the point (P, PT) is only shown, because it is given by the rules of `rules.ts`. Each gesture
// calls an edit of the core and everything is repainted, recovering the focus of the field the person was in.
import { formatNumber, readNumber, fullNumber, numberWithMinDecimals } from '../../core/format';
import { History } from '../../core/history';
import {
  addGauge,
  addPoint,
  duplicateGauge,
  GaugeEditError,
  writeCoordinate,
  MIN_POINTS,
  removeGauge,
  removeLastPoint,
  renameGauge,
} from '../../core/gauges/edit';
import { withGaugeExtension, GAUGE_EXTENSION, readGaugeCollection, serializeGaugeCollection } from '../../core/gauges/file';
import { COORDINATES, GAUGE_TYPES, SCHEMA_VERSION, type GaugeCollection, type Coordinate, type Gauge, type GaugeType } from '../../core/gauges/model';
import { addPantograph, duplicatePantograph, removePantograph, renamePantograph } from '../../core/gauges/pantographEdit';
import { projectionHeightDomain } from '../../core/gauges/kinematics';
import { DRAWING_RANGE } from '../../core/gauges/geometry';
import { inRange, rangeOf, type Range } from '../../core/gauges/ranges';
import { pointNames, axisPoint, fullPoints } from '../../core/gauges/rules';
import { POINT_PROBLEMS, RULES_PROBLEMS, collectionProblems, type Problem } from '../../core/gauges/validation';
import { isPlatformError, type FileFilter, type Platform } from '../../platform/platform';
import { ZoomableDrawing } from '../components/zoomableDrawing';
import { ContextMenu } from '../components/contextMenu';
import { blockEditing } from '../components/readOnly';
import { GroupSelector } from '../components/groupSelector';
import { fileErrorText, fileName, withAnyJson, writeFile } from '../files';
import { collectionsFolder } from '../folders';
import { readOnly, type Mode } from '../mode';
import { el, clear } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import type { Section } from '../sections/section';
import { drawGauge } from './drawing';
import { PantographPanel } from './pantograph';
import { RulesPanel, type RulesActions } from './rules';
import { showWindowTitle } from '../windowTitle';

type CollectionChange = (c: GaugeCollection) => GaugeCollection;

/** The groups of the type dropdown: the types of gauge and the pantograph gauges, which are a list of their own in the collection. */
const GROUPS = [...GAUGE_TYPES, 'pantograph'] as const;
type Group = (typeof GROUPS)[number];

/** What is done with an element of a group, by its position in the list of the collection it belongs to. */
interface GroupEdits {
  /** The names of the elements of the group with their positions. */
  elements(c: GaugeCollection): { name: string; position: number }[];
  add(c: GaugeCollection): GaugeCollection;
  rename(c: GaugeCollection, i: number, name: string): GaugeCollection;
  duplicate(c: GaugeCollection, i: number): GaugeCollection;
  remove(c: GaugeCollection, i: number): GaugeCollection;
  canRemove(c: GaugeCollection): boolean;
  /** Key of the question asked before removing one. */
  removeQuestion: string;
}

const gaugeEdits = (type: GaugeType): GroupEdits => ({
  elements: (c) => c.gauges.flatMap((g, position) => (g.type === type ? [{ name: g.name, position }] : [])),
  add: (c) => addGauge(c, t('gauges.fresh'), type),
  rename: renameGauge,
  duplicate: duplicateGauge,
  remove: removeGauge,
  canRemove: (c) => c.gauges.length > 1,
  removeQuestion: 'gauges.removeQuestion',
});

const EDITS: Record<Group, GroupEdits> = {
  upper_parts: gaugeEdits('upper_parts'),
  lower_parts: gaugeEdits('lower_parts'),
  pantograph: {
    elements: (c) => c.pantographs.map(({ name }, position) => ({ name, position })),
    add: (c) => addPantograph(c, t('pantograph.fresh')),
    rename: renamePantograph,
    duplicate: duplicatePantograph,
    remove: removePantograph,
    canRemove: () => true,
    removeQuestion: 'pantograph.removeQuestion',
  },
};

/** The range as it is read: `0,1 ≤ h ≤ 5 m`, with the decimal separator of the language. */
function rangeText(range: Range, coordinate: Coordinate): string {
  const n = (value: number) => fullNumber(value, decimalSeparator());
  return `${n(range.min)} ≤ ${coordinate} ≤ ${n(range.max)} m`;
}

/** Minimum decimals of the coordinates, in metres: 1,62 is seen as «1,620», and 1,6205 keeps all its own. */
const DECIMALS = 3;

/**
 * Widths of the columns of the points table: the number, the name of the point (P, PT), b and h. Those of b and h, without a width, share what
 * remains, so that the table fits its frame exactly.
 */
const TABLE_WIDTHS = [40, 52, null, null] as const;

const filters = (): FileFilter[] => [{ name: t('gauges.file.filter'), extensions: [GAUGE_EXTENSION] }];
/** What the editor cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface GaugeEditorState {
  history: History<GaugeCollection>;
  /** The chosen group (a gauge type or the pantographs), the only one whose gauges the gauge dropdown shows. It belongs to the interface, not to the file. */
  type: Group;
  /** Position, in its list of the collection (gauges or pantograph gauges), of the gauge in view. It belongs to the interface, not to the file. */
  gauge: number;
  filePath: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  defaultName: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  saved: string;
}

/** Starting state: the default collection, without a file and without changes, at its first gauge. */
export function initialGaugeState(example: GaugeCollection, defaultName: string): GaugeEditorState {
  return { history: new History(example), type: example.gauges[0]?.type ?? 'upper_parts', gauge: 0, filePath: null, defaultName, saved: serializeGaugeCollection(example) };
}

export class GaugeEditor implements Section {
  readonly id = 'gauges';
  private readonly listeners = new AbortController();
  /** The right-click menu of the points table. */
  private readonly menu = new ContextMenu();
  private noticeTimer: number | undefined;
  private paintPending = false;
  /** Point of the table the person is on, which the drawing highlights. */
  private selected: number | null = null;
  private readonly openFile = el('span', { class: 'open-file' });
  private readonly selector = new GroupSelector({
    choose: (i) => this.chooseGauge(i),
    rename: (name) => this.applyCollection((c) => this.edits.rename(c, this.index, name)),
    add: () => this.newGauge(),
    duplicate: () => this.duplicateGauge(),
    remove: () => void this.removeGauge(),
  }, 'gauge', { name: t('gauges.name'), list: t('gauges.list'), add: t('gauges.add'), duplicate: t('gauges.duplicate'), remove: t('gauges.remove') }, 'combo-short');
  private readonly type = el('select', { id: 'gauge-type', class: 'type-selector' },
    ...GROUPS.map((type) => el('option', { value: type }, t(`gauges.types.${type}`))));
  private readonly state = el('span', { class: 'file-state', role: 'status' });
  private readonly undoButton = el('button', { type: 'button', 'data-action': 'undo', title: t('bar.undoShortcut') }, t('bar.undo'));
  private readonly redoButton = el('button', { type: 'button', 'data-action': 'redo', title: t('bar.redoShortcut') }, t('bar.redo'));
  private readonly warning = el('p', { class: 'warning', role: 'alert' });
  private readonly readOnlyNotice = el('p', { class: 'help' }, t('mode.readOnlyNotice'));
  /** The drawing of the gauge, with its zoom: it is kept when changing gauge, to compare them. */
  private readonly drawing = new ZoomableDrawing({ zoomIn: t('gauges.zoom.zoomIn'), zoomOut: t('gauges.zoom.zoomOut') }, DRAWING_RANGE, this.listeners.signal);
  private readonly table = el('div', { class: 'table-frame points-frame' });
  private readonly body = el('div', { class: 'gauges-body' }, this.drawing.element, this.table);
  /** What is seen if there is no gauge of the chosen type, with the button to create the first one. */
  private readonly empty = el('div', { class: 'empty-gauges' },
    el('p', {}, t('gauges.withoutGauges')),
    el('button', { type: 'button', 'data-action': 'new-gauge' }, t('gauges.add')));
  private readonly problems = el('section', { class: 'problems', 'aria-label': t('problems.title') });
  private readonly actions: RulesActions = {
    apply: (change) => this.applyCollection((c) => change(c, this.index)),
    notify: (text) => this.notify(text),
    repaint: () => this.schedulePaint(),
  };
  private readonly rules = new RulesPanel(this.actions);
  private readonly pantograph = new PantographPanel(this.actions);
  private readonly contourTitle = el('h2', { class: 'contours-title' }, t('gauges.contour'));

  constructor(
    private readonly root: HTMLElement,
    private readonly platform: Platform,
    /** The editor works on this object, which outlives it: a new editor continues where the previous one left off. */
    private readonly e: GaugeEditorState,
    /** The current working mode: in the normal one, the gauges and their rules are read-only. */
    private readonly mode: () => Mode,
  ) {}

  private get readOnly(): boolean {
    return readOnly(this.mode());
  }

  /** On switching to this section, the mode may have changed. */
  onShow(): void {
    this.paint();
  }

  private get visible(): boolean {
    return !this.root.hidden;
  }

  private get fileName(): string {
    return this.e.filePath ? fileName(this.e.filePath) : (this.e.defaultName ?? t('bar.newCollection'));
  }

  windowTitle(): string {
    return this.fileName;
  }

  async canClose(): Promise<boolean> {
    return !this.modified || this.platform.ask(t('questions.close'), t('questions.title'));
  }

  unmount(): void {
    this.listeners.abort();
    window.clearTimeout(this.noticeTimer);
    clear(this.root);
  }

  private get collection(): GaugeCollection {
    return this.e.history.value;
  }

  private get edits(): GroupEdits {
    return EDITS[this.e.type];
  }

  /** Positions, in their list of the collection, of the gauges of the chosen group. */
  private get ofType(): number[] {
    return this.edits.elements(this.collection).map((x) => x.position);
  }

  /**
   * The position of the chosen gauge, which remains one of the chosen type even if undo has removed gauges: if the chosen one no longer is, the first
   * of that type. -1 if there is none of that type.
   */
  private get index(): number {
    return this.ofType.includes(this.e.gauge) ? this.e.gauge : (this.ofType[0] ?? -1);
  }

  /** The chosen upper or lower parts gauge. It is only used if there is one (`index` is not -1) and the group is not that of the pantographs. */
  private get gauge(): Gauge {
    return this.collection.gauges[this.index]!;
  }

  private get modified(): boolean {
    return serializeGaugeCollection(this.collection) !== this.e.saved;
  }

  mount(): void {
    const button = (action: string, text: string, title?: string) => el('button', { type: 'button', 'data-action': action, title: title }, text);
    const buttons = el(
      'div',
      { class: 'bar-row', role: 'toolbar', 'aria-label': t('sections.gauges') },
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
      el('label', { for: 'gauge-type' }, t('gauges.type')),
      this.type,
      el('label', { for: 'gauge-name', class: 'separate-label' }, t('gauges.gauge')),
      this.selector.element,
    );
    const bar = el('div', { class: 'bar' }, buttons, data);
    this.root.append(
      el('header', { class: 'section-header' }, el('h1', {}, t('sections.gauges')), this.openFile),
      bar,
      this.readOnlyNotice,
      this.warning,
      this.contourTitle,
      this.body,
      this.empty,
      this.rules.element,
      this.pantograph.element,
      this.problems,
    );
    bar.addEventListener('click', (ev) => this.onBarPress(ev.target as HTMLElement));
    this.type.addEventListener('change', () => this.chooseType(this.type.value as Group));
    this.empty.addEventListener('click', (ev) => (ev.target as HTMLElement).closest('button[data-action="new-gauge"]') && this.newGauge());
    this.table.addEventListener('change', (ev) => this.onFieldChange(ev.target as HTMLElement));
    this.table.addEventListener('contextmenu', (ev) => this.onTableContextMenu(ev));
    this.table.addEventListener('focusin', (ev) => this.onSelect(ev.target as HTMLElement));
    this.table.addEventListener('mouseover', (ev) => this.onSelect(ev.target as HTMLElement));
    this.table.addEventListener('mouseleave', () => this.select(this.focusedPoint()));
    document.addEventListener('keydown', (ev) => this.onKeyPress(ev), { signal: this.listeners.signal });
    this.paint();
  }

  // --- Changes ---

  /** Applies an edit to the collection; returns whether it was done. If it is not valid, it notifies and leaves everything as it was. */
  private applyCollection(change: CollectionChange): boolean {
    if (this.readOnly) return false;
    let done = false;
    try {
      this.e.history.commit(change(this.collection));
      done = true;
    } catch (e) {
      if (!(e instanceof GaugeEditError)) throw e;
      this.notify(t(`gaugeEdit.${e.code}`, { detail: e.detail ?? '', range: this.rangeAsText(e.detail) }));
    }
    this.schedulePaint();
    return done;
  }

  /**
   * Chooses a gauge type, which is just choosing the group that is seen: it moves to the first gauge of that type and does not change or delete any.
   * If there is none, the section says so and offers to create the first one.
   */
  private chooseType(type: Group): void {
    this.selector.field.blur(); // if a name was being typed, it is confirmed before changing gauge
    this.e.type = type;
    this.e.gauge = this.ofType[0] ?? -1;
    this.selected = null;
    this.paint();
  }

  /** The range of the coordinate (`b` or `h`) in the chosen gauge, as text; empty if none is requested. */
  private rangeAsText(coordinate: string | undefined, gauge: Gauge | undefined = this.gauge): string {
    if (!gauge) return '';
    if (coordinate === 'kh') return this.domainAsText(gauge);
    return coordinate === 'b' || coordinate === 'h' ? rangeText(rangeOf(gauge.type, coordinate), coordinate) : '';
  }

  /** Where the limits of the k_h table and of the height brackets of the projections must fall: `0,4 < h_CR < 4,35 m`, between the ends, which are not changed. */
  private domainAsText(gauge: Gauge): string {
    const domain = projectionHeightDomain(gauge);
    return domain ? `${fullNumber(domain.min, decimalSeparator())} < hCR < ${fullNumber(domain.max, decimalSeparator())} m` : '';
  }

  /** Chooses gauge `i` among those of the chosen type (the position in the dropdown, not in the collection). */
  private chooseGauge(i: number): void {
    this.e.gauge = this.ofType[i] ?? -1;
    this.selected = null;
    this.paint();
  }

  /** Adds a new gauge of the chosen type, switches to it and leaves its name ready to be changed. */
  private newGauge(): void {
    if (!this.applyCollection((c) => this.edits.add(c))) return;
    this.e.gauge = this.ofType.at(-1)!;
    this.selected = null;
    this.paint();
    this.selector.editName();
  }

  /** Duplicates the chosen gauge, switches to the copy and leaves its name ready to be changed. */
  private duplicateGauge(): void {
    const i = this.index;
    if (!this.applyCollection((c) => this.edits.duplicate(c, i))) return;
    this.e.gauge = i + 1;
    this.paint();
    this.selector.editName();
  }

  /** The name of the gauge of the chosen group at position `i`. */
  private nameOf(i: number): string {
    return this.edits.elements(this.collection).find((x) => x.position === i)?.name ?? '';
  }

  private async removeGauge(): Promise<void> {
    const i = this.index;
    if (!(await this.platform.ask(t(this.edits.removeQuestion, { gauge: this.nameOf(i) }), t('questions.title')))) return;
    if (this.applyCollection((c) => this.edits.remove(c, i))) this.e.gauge = Math.max(0, i - 1);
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

  private reset(collection: GaugeCollection, filePath: string | null, saved: string): void {
    this.e.history.reset(collection);
    this.e.type = collection.gauges[0]?.type ?? 'upper_parts';
    this.e.gauge = 0;
    this.e.filePath = filePath;
    this.e.defaultName = null;
    this.e.saved = saved;
    this.selected = null;
    this.paint();
  }

  private async newCollection(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    this.reset(addGauge({ schema_version: SCHEMA_VERSION, gauges: [], pantographs: [] }, t('gauges.initial'), 'upper_parts'), null, '');
  }

  private async open(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    try {
      const filePath = await this.platform.chooseToOpen(t('gauges.file.openTitle'), await collectionsFolder(this.platform), withAnyJson(filters()));
      if (!filePath) return;
      const reading = readGaugeCollection(await this.platform.read(filePath));
      if (!reading.ok) {
        this.notify([t('file.couldNotOpen'), ...reading.errors.map(fileErrorText)].join(' '));
        return;
      }
      this.reset(reading.collection, filePath, serializeGaugeCollection(reading.collection));
    } catch (e) {
      this.platformError(e, 'file.couldNotRead');
    }
  }

  private async save(asNew: boolean): Promise<void> {
    try {
      const suggested = this.e.filePath ? fileName(this.e.filePath) : withGaugeExtension(this.collection.gauges[0]?.name.trim() || 'gauges');
      const chosen = asNew || !this.e.filePath ? await this.platform.chooseToSave(t('gauges.file.saveTitle'), await collectionsFolder(this.platform), suggested, filters()) : null;
      const filePath = chosen ? withGaugeExtension(chosen) : asNew ? null : this.e.filePath;
      if (!filePath) return;
      const content = serializeGaugeCollection(this.collection);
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
    if (!this.visible || this.readOnly || !(ev.ctrlKey || ev.metaKey)) return;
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
    if (!(target instanceof HTMLInputElement) || target.dataset.action !== 'coordinate') return;
    const num = readNumber(target.value);
    if (num === 'invalid' || num === null) {
      this.notify(t(num === null ? 'values.empty' : 'values.notANumber'));
      this.schedulePaint();
      return;
    }
    const point = Number(target.dataset.point);
    const coordinate = target.dataset.coordinate as Coordinate;
    this.applyCollection((c) => writeCoordinate(c, this.index, point, coordinate, num));
  }

  /**
   * Right click on a row of the points table: add a point at the end (with the coordinates of the last one) or remove the last one, replacing the +
   * and − buttons that used to be above the table.
   */
  private onTableContextMenu(ev: MouseEvent): void {
    if (this.readOnly || !(ev.target as HTMLElement).closest('tbody tr')) return;
    ev.preventDefault();
    const options = [{ text: t('gauges.table.add'), action: () => this.applyCollection((c) => addPoint(c, this.index)) }];
    if (this.gauge.points.length > MIN_POINTS) options.push({ text: t('gauges.table.remove'), action: () => this.applyCollection((c) => removeLastPoint(c, this.index)) });
    this.menu.open(ev.clientX, ev.clientY, options);
  }

  // --- Selection of a point ---

  /** The point of the row of the element, if it is in one. */
  private pointOf(element: HTMLElement): number | null {
    const row = element.closest<HTMLElement>('tr[data-point]');
    return row ? Number(row.dataset.point) : null;
  }

  private focusedPoint(): number | null {
    const active = document.activeElement;
    return active instanceof HTMLElement && this.table.contains(active) ? this.pointOf(active) : null;
  }

  private onSelect(target: HTMLElement): void {
    const point = this.pointOf(target);
    if (point !== null) this.select(point);
  }

  /** Highlights a point in the table and in the drawing, without repainting the table (which would lose the focus). */
  private select(point: number | null): void {
    if (point === this.selected) return;
    this.selected = point;
    this.paintDrawing();
    for (const row of this.table.querySelectorAll<HTMLElement>('tr[data-point]')) row.classList.toggle('selected', Number(row.dataset.point) === point);
  }

  // --- Painting ---

  private paint(): void {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    const problems = collectionProblems(this.collection);
    const ofType = this.ofType;
    this.selector.block(this.readOnly);
    this.selector.paint(ofType.map((i) => this.nameOf(i)), ofType.indexOf(this.index), this.edits.canRemove(this.collection));
    this.openFile.textContent = this.fileName;
    this.state.textContent = this.modified ? t('bar.unsavedChanges') : '';
    this.state.classList.toggle('with-changes', this.modified);
    this.undoButton.disabled = !this.e.history.canUndo;
    this.redoButton.disabled = !this.e.history.canRedo;
    if (this.visible) showWindowTitle(this.platform, this.windowTitle());
    this.type.value = this.e.type;
    const has = this.index >= 0;
    const isPantograph = this.e.type === 'pantograph';
    const hasContour = has && !isPantograph;
    this.contourTitle.hidden = isPantograph; // the pantograph gauges have no contour: their data give the reference profile
    this.body.hidden = !hasContour;
    this.rules.element.hidden = !hasContour;
    this.pantograph.element.hidden = !has || !isPantograph;
    this.empty.hidden = has;
    if (has && isPantograph) this.pantograph.paint(this.collection, this.index, problems);
    if (hasContour) {
      if (this.selected !== null && this.selected >= fullPoints(this.gauge.points, this.gauge.type).length) this.selected = null; // the last one may be the deduced axis point
      this.paintDrawing();
      clear(this.table);
      this.table.append(this.pointsTable(problems));
      this.rules.paint(this.collection, this.index, problems);
    }
    this.paintProblems(problems.filter((p) => !((POINT_PROBLEMS.has(p.code) || RULES_PROBLEMS.has(p.code)) && (isPantograph ? p.where.pantograph : p.where.gauge) === this.index)));
    this.applyMode();
    if (focus) this.root.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)?.focus();
  }

  /** In read-only mode, the edit and save buttons are disabled and the points table and the rules can no longer be written. */
  private applyMode(): void {
    const reading = this.readOnly;
    this.readOnlyNotice.hidden = !reading;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.bar-row button[data-action]')) {
      if (reading && b.dataset.action !== 'open') b.disabled = true;
      else if (!reading && ['newCollection', 'save', 'saveAs'].includes(b.dataset.action ?? '')) b.disabled = false;
    }
    for (const zone of [this.table, this.rules.element, this.pantograph.element, this.empty]) blockEditing(zone, reading);
  }

  private paintDrawing(): void {
    this.drawing.paint((view) => drawGauge(this.gauge.points, this.gauge.type, this.selected, view, DRAWING_RANGE, { title: t('gauges.drawing', { gauge: this.gauge.name }), axisB: t('gauges.table.axisB'), axisH: t('gauges.table.axisH') }));
  }

  /** The points table of the gauge, with the cells and rows that have problems marked. */
  private pointsTable(problems: readonly Problem[]): HTMLTableElement {
    const ofThisGauge = problems.filter((p) => p.where.gauge === this.index && POINT_PROBLEMS.has(p.code));
    const cellWithProblem = (k: number, c: Coordinate) => ofThisGauge.find((p) => p.where.point === k && (p.where.coordinate === c || p.code === 'point_repeated'));
    const points = this.gauge.points;
    const names = pointNames(points, this.gauge.type);
    const rows = points.map((p, k) => {
      const cell = (coordinate: Coordinate) => {
        const problem = cellWithProblem(k, coordinate);
        const invalid = problem !== undefined || !inRange(p[coordinate], rangeOf(this.gauge.type, coordinate));
        const title = problem ? t(problem.code === 'point_repeated' ? 'gaugesProblems.point_repeated' : `gaugeEdit.${problem.code}`, { range: this.rangeAsText(coordinate) }) : formatNumber(p[coordinate], 6, decimalSeparator());
        return el('td', { class: `value${invalid ? ' invalid' : ''}`, title: title },
          el('input', {
            type: 'text', inputmode: 'decimal', size: 7, value: numberWithMinDecimals(p[coordinate], DECIMALS, decimalSeparator()),
            'data-action': 'coordinate', 'data-coordinate': coordinate, 'data-point': k, 'data-focus': `${coordinate}:${k}`,
            'aria-label': t('gauges.table.valueOf', { coordinate, n: k + 1 }),
          }));
      };
      return el('tr', { 'data-point': k, class: k === this.selected ? 'selected' : '' },
        el('td', { class: 'point-number' }, String(k + 1)),
        el('td', { class: `point-name${(names[k] ?? []).length > 0 ? ' with-name' : ''}` }, (names[k] ?? []).join('/') || t('gauges.table.withoutName')),
        ...COORDINATES.map(cell));
    });
    // The axis point, which closes the contour, is deduced from the PT: it is shown, but not edited.
    const axis = axisPoint(points, this.gauge.type);
    if (axis) {
      const k = points.length;
      const fixed = (value: number) => el('td', { class: 'value derived', title: t('gauges.table.derived') }, numberWithMinDecimals(value, DECIMALS, decimalSeparator()));
      rows.push(el('tr', { 'data-point': k, class: `axis-point${k === this.selected ? ' selected' : ''}` },
        el('td', { class: 'point-number' }, String(k + 1)), el('td', { class: 'point-name' }, t('gauges.table.withoutName')), fixed(axis.b), fixed(axis.h)));
    }
    return el('table', { class: 'parameters-table points-table' },
      el('colgroup', {}, ...TABLE_WIDTHS.map((a) => el('col', a === null ? {} : { style: `width: ${a}px` }))),
      el('thead', {}, el('tr', {},
        el('th', {}, t('gauges.table.num')), el('th', {}), el('th', {}, t('gauges.table.b')), el('th', {}, t('gauges.table.h')))),
      el('tbody', {}, ...rows));
  }

  /**
   * The problems that have no cell to be flagged on (a gauge without a name or repeated, with fewer than two points, or a problem of another gauge):
   * they only appear if there are any, with a red background. Those of a cell are seen in it.
   */
  private paintProblems(withoutCell: readonly Problem[]): void {
    clear(this.problems);
    this.problems.hidden = withoutCell.length === 0;
    if (withoutCell.length === 0) return;
    // Problems that repeat (a gauge with the thirteen basic data unwritten) appear once, with their count.
    const lines = new Map<string, number>();
    for (const p of withoutCell) {
      const text = `${this.location(p)}: ${t(`gaugesProblems.${p.code}`, { detail: p.detail ?? '', range: this.rangeAsText(p.where.coordinate, this.collection.gauges[p.where.gauge ?? -1]) })}`;
      lines.set(text, (lines.get(text) ?? 0) + 1);
    }
    this.problems.append(
      el('h2', {}, t('problems.title')),
      el('p', {}, t('problems.warning')),
      el('ul', {}, ...[...lines].map(([text, times]) => el('li', {}, times > 1 ? `${text} (×${times})` : text))));
  }

  /** Where a problem is, in words: the gauge and, if there is one, the point. */
  private location(p: Problem): string {
    if (p.where.pantograph !== undefined) return `${t('pantograph.title')} ${this.collection.pantographs[p.where.pantograph]?.name.trim() || p.where.pantograph + 1}`;
    if (p.where.gauge === undefined) return t('problems.inCollection');
    const name = this.collection.gauges[p.where.gauge]?.name.trim() || String(p.where.gauge + 1);
    return p.where.point === undefined ? name : `${name} › ${t('gauges.table.point', { n: p.where.point + 1 })}`;
  }
}
