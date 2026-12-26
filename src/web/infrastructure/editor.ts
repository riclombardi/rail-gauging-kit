// «Infrastructure gauge» section (SPEC.md, section 6): a project of installation gauges. On the left, a box with the input data: those of the
// project, common to all its sections (the calculation method, the upper-parts and lower-parts gauges and the track parameter group), and those of
// the chosen section (track type, speed, radii, cant and cant deficiency). On the right, the drawing, with the contours of the two reference gauges.
// It does not calculate yet: the installation formulas will arrive little by little. The data live in the core (`core/infrastructure`); this section
// only paints them and calls its edits, and takes the libraries (gauges and track parameters) as they are in memory in their editors, with the
// changes even if they have not been saved.
import { formatNumber, readNumber, fullNumber } from '../../core/format';
import { axisPoint } from '../../core/gauges/rules';
import { fullContour } from '../../core/gauges/geometry';
import type { ResolvedGauge } from '../../core/gauges/resolved';
import { sectionInput } from '../../core/infrastructure/input';
import {
  addSection,
  changeCombination,
  changeTrackDisplacement,
  changeOscillationExpression,
  changeTrackParameters,
  changeAttachedObstacles,
  changeTrackGaugeWidening,
  changeMethodWithTrackGaugeWidening,
  changePantograph,
  duplicateSection,
  chooseUpperPartsGauge,
  chooseLowerPartsGauge,
  InfrastructureEditError,
  writeNumber,
  writeRadius,
  writeTrackType,
  newProject,
  removeSection,
  renameSection,
  replacedGauges,
} from '../../core/infrastructure/edit';
import { INFRASTRUCTURE_EXTENSION, readProject, serializeProject, withInfrastructureExtension } from '../../core/infrastructure/file';
import { admitsCombination, appliedCombination, projectRandomCalculation, type CombinationDetail } from '../../core/infrastructure/effectsCombination';
import { randomConfiguration, type CountedTerm, type RandomConfiguration } from '../../core/infrastructure/randomPhenomena';
import { pantographContours, pantographWarnings, preparePantograph, type PantographMissing, type PantographWarning } from '../../core/infrastructure/pantograph';
import { quasiStaticCalculation } from '../../core/infrastructure/quasiStaticEffects';
import type { Side } from '../../core/randomPhenomena/model';
import { primeSides, type MaxTermKind } from '../../core/quasiStaticEffects/combination';
import { installationContour, type InstallationVertex, type VertexRandomDetail } from '../../core/infrastructure/installation';
import type { NewProjectOptions } from '../../core/infrastructure/newProjectOptions';
import { linkWithCollection, type GroupLink } from '../../core/infrastructure/trackGroup';
import { freeName } from '../../core/trackParameters/groups';
import type { TrackParameterCollection, TrackParameterGroup } from '../../core/trackParameters/model';
import { findGauge, correctGauges, upperPartsGauges, compatibleLowerPartsGauges } from '../../core/infrastructure/gauges';
import { COMBINATIONS, OSCILLATION_EXPRESSIONS, METHODS, TRACK_TYPES, type NumericField, type RadiusField, type Combination, type OscillationExpression, type Method, type InfrastructureProject } from '../../core/infrastructure/model';
import type { OverheadCollection } from '../../core/overhead/model';
import { projectWarnings, projectProblems } from '../../core/infrastructure/validation';
import { isPlatformError, type FileFilter, type Platform } from '../../platform/platform';
import { ZoomableDrawing } from '../components/zoomableDrawing';
import { GroupSelector } from '../components/groupSelector';
import { el, clear } from '../dom';
import { fileErrorText, fileName, withAnyJson, writeFile } from '../files';
import type { WorkingFolder } from '../folders';
import { decimalSeparator, t } from '../i18n/i18n';
import { readOnly, type Mode } from '../mode';
import type { Section } from '../sections/section';
import type { AddResult } from '../trackParameters/addGroup';
import { askConflict, type ConflictChoice } from './conflictDialog';
import { drawInfrastructure, INFRASTRUCTURE_RANGE, rangeUpTo, type DrawnContour } from './drawing';
import { PantographControls } from './pantographControls';
import { pantographDetail, type PantographDetailData } from './pantographDetail';

/** How each term of the Max of the combination of effects is written. They are symbols of the standard, the same in all the languages. */
const MAX_TERM_SYMBOLS: Readonly<Record<MaxTermKind, string>> = {
  inside_excess: 'Σ′₂,i + K·(D − D₀)',
  second: 'Σ″₂',
  outside_reference: 'Σ′₂,a − K·I₀',
  outside_deficiency: 'Σ′₂,a + K·(I − I₀)',
  outside_excess: 'Σ′₂,a + K·(D − D₀)',
  inside: 'Σ′₂,i',
};

/** What the section cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface InfrastructureState {
  project: InfrastructureProject;
  /** Position of the section in view. It belongs to the interface, not to the file. */
  section: number;
  /** Whether the project box is collapsed (only the method and the two gauges are seen), as it always starts. It belongs to the interface, not to the file. */
  collapsed: boolean;
  filePath: string | null;
  /** Content of the file when it was opened or last saved (or of the project as it was created), to know whether there are changes. */
  saved: string;
  /** The notice about the track parameters that was closed, so as not to show it again; null if none. */
  closedNotice: string | null;
}

/** Where the section takes the libraries from: what is in memory in their editors, with the changes even if they are not saved. */
export interface InfrastructureSources {
  /** The gauges of the current collection with their rules resolved (those with broken references are not included). */
  gauges(): readonly ResolvedGauge[];
  /** The collection the track parameters of a project are taken from. The project does not calculate with it, but with its own copy. */
  trackParameters(): TrackParameterCollection;
  /** The collection the data of the pantograph gauge are taken from. Like the track parameters, the project calculates with its own copy. */
  overhead(): OverheadCollection;
  /** Adds a group to that collection, or to a new one if it is the default one, and switches on the experimental mode. */
  addTrackParameters(group: TrackParameterGroup): Promise<AddResult>;
  mode(): Mode;
}

/** Starting state: a new project with one section, on the given libraries. */
export function initialInfrastructureState(gauges: readonly ResolvedGauge[], trackParameters: TrackParameterGroup, options: NewProjectOptions): InfrastructureState {
  const project = blankProject(gauges, trackParameters, options);
  return { project, section: 0, collapsed: true, filePath: null, saved: serializeProject(project), closedNotice: null };
}

function blankProject(gauges: readonly ResolvedGauge[], trackParameters: TrackParameterGroup, options: NewProjectOptions): InfrastructureProject {
  return newProject(gauges, trackParameters, t('infrastructure.defaultSectionName', { n: '1' }), options);
}

/** Value, in the dropdown of groups, of that of the project when the collection does not have it. */
const OWN_GROUP = 'own';

const filters = (): FileFilter[] => [{ name: t('infrastructure.file.filter'), extensions: [INFRASTRUCTURE_EXTENSION] }];

const num = (value: number) => fullNumber(value, decimalSeparator());
/** The name of a track type on a single line, for the dropdowns. */
const trackTypeName = (type: string) => t(`criteria.values.${type}`).replace('\n', ' · ');

export class InfrastructureEditor implements Section {
  readonly id = 'infrastructure';
  private readonly listeners = new AbortController();
  private noticeTimer: number | undefined;

  private readonly openFile = el('span', { class: 'open-file' });
  private readonly state = el('span', { class: 'file-state', role: 'status' });
  /** What happened with the file: saved, could not be opened... */
  private readonly fileNotice = el('p', { class: 'warning file-notice', role: 'alert' });
  private fileNoticeTimer: number | undefined;
  /** How the track parameters of the project relate to the open collection, if there is something to say or do. */
  private readonly groupNotice = el('div', { class: 'group-notice', role: 'status', hidden: true });

  private readonly method = this.selector('infra-method', t('infrastructure.method'));
  private readonly upperPartsGauge = this.selector('infra-upper-gauge', t('infrastructure.upperPartsGauge'));
  private readonly lowerPartsGauge = this.selector('infra-lower-gauge', t('infrastructure.lowerPartsGauge'));
  private readonly trackGroup = this.selector('infra-track-group', t('infrastructure.trackGroup'));
  private readonly trackGaugeWidening = this.field('infra-track-gauge-widening', t('infrastructure.trackGaugeWidening'));
  private readonly reading = el('div', { class: 'vertex-reading', hidden: true, 'aria-live': 'polite' });
  /** The detail of a vertex, which is pinned when clicking on it: the basic values and each random phenomenon. */
  private readonly detail = el('section', { class: 'vertex-detail', hidden: true, 'aria-live': 'polite' });
  /** The installation vertices of the drawing, by their identifier (`data-vertex`), with the name of their gauge. */
  private vertices = new Map<string, { vertex: InstallationVertex; gauge: string }>();
  /** Those of the pantograph gauge, with what their detail needs. */
  private pantographVertices = new Map<string, PantographDetailData>();
  /** The pinned vertex, if there is one. */
  private pinned: string | null = null;
  /** Where and over which vertex the mouse press started, to tell a click from a drag. */
  private press: { id: string | null; x: number; y: number } | null = null;
  private readonly combination = this.selector('infra-combination', t('infrastructure.combination'));
  private readonly oscillationsExpression = this.selector('infra-osc-expression', t('infrastructure.oscillationsExpression'));
  /** T_voie: the checkbox to override the value of the track parameters and, next to it, the cell (mm), which unchecked shows that of the chosen section. */
  private readonly trackDisplacementMark = el('input', { type: 'checkbox', id: 'infra-track-displacement-mark' });
  private readonly trackDisplacementValue = this.field('infra-track-displacement', t('infrastructure.trackDisplacementValue'));
  /** T_voie of the track parameters for the chosen section, in mm; null if unknown. */
  private parametersTvoie: number | null = null;
  private readonly attachedObstacles = this.selector('infra-attached', t('infrastructure.attachedObstacles'));
  /** The pantograph gauge is a checkbox, at the right of its label and larger than that of T_voie. */
  private readonly pantograph = el('input', { type: 'checkbox', id: 'infra-pantograph', class: 'large-checkbox' });
  private readonly pantographControls = new PantographControls({
    apply: (change) => this.apply(change),
    notify: (text) => this.notify(text),
    overhead: () => this.sources.overhead(),
    section: () => this.e.section,
  });
  /** What the pantograph gauge lacks to be calculated, or what is unusual in it. */
  private readonly pantographNotice = el('div', { class: 'warnings', hidden: true });
  /** The whole header of the project box is the button that collapses and expands it. */
  private readonly collapseButton = el('button', { type: 'button', class: 'project-header', 'aria-controls': 'infra-project-options' });
  /** The tab with a V in the centre of the bottom edge of the box, which indicates that it expands downwards; it also collapses and expands. */
  private readonly collapseHandle = el('button', { type: 'button', class: 'collapse-handle', 'aria-controls': 'infra-project-options' }, el('span', { class: 'collapse-v', 'aria-hidden': 'true' }));
  private readonly projectOptions = el('div', { class: 'project-options', id: 'infra-project-options' });
  private readonly trackType = this.selector('infra-track-type', t('infrastructure.trackType'));
  private readonly fields = {
    speed: this.field('infra-speed', t('infrastructure.speed')),
    horizontal_radius: this.field('infra-horizontal-radius', t('infrastructure.horizontalRadius'), '∞'),
    cant: this.field('infra-cant', t('infrastructure.cant')),
    cant_deficiency: this.field('infra-deficiency', t('infrastructure.cantDeficiency')),
    vertical_radius: this.field('infra-vertical-radius', t('infrastructure.verticalRadius'), '∞'),
  } as const;
  private readonly sectionSelector = new GroupSelector({
    choose: (i) => this.chooseSection(i),
    rename: (name) => this.apply((p) => renameSection(p, this.e.section, name)),
    add: () => this.createSection(),
    duplicate: () => this.copySection(),
    remove: () => void this.deleteSection(),
  }, 'infra-section', { name: t('infrastructure.sectionName'), list: t('infrastructure.sectionList'), add: t('infrastructure.addSection'), duplicate: t('infrastructure.duplicateSection'), remove: t('infrastructure.removeSection') });
  private readonly warning = el('p', { class: 'warning', role: 'alert' });
  /** The track gauge widening warning, next to its cell and not in the section: why what was written, or what a project brings, is not valid. */
  private readonly trackGaugeWideningNotice = el('p', { class: 'warning field-notice', role: 'alert' });
  private trackGaugeWideningNoticeTimer: number | undefined;
  private readonly problems = el('div', { class: 'problems', hidden: true });
  /** The warnings, which do not prevent calculating. */
  private readonly warnings = el('div', { class: 'warnings', hidden: true });
  private readonly drawing = new ZoomableDrawing({ zoomIn: t('gauges.zoom.zoomIn'), zoomOut: t('gauges.zoom.zoomOut') }, INFRASTRUCTURE_RANGE, this.listeners.signal);

  constructor(
    private readonly container: HTMLElement,
    private readonly platform: Platform,
    private readonly e: InfrastructureState,
    private readonly sources: InfrastructureSources,
    /** The options a new project starts with, from the settings. */
    private readonly newProjectOptions: () => NewProjectOptions,
    /** Where the dialogs to open and save projects start. */
    private readonly folder: WorkingFolder,
  ) {}

  // --- Elements ---

  private selector(id: string, label: string): HTMLSelectElement {
    return el('select', { id, class: 'infra-selector', 'aria-label': label });
  }

  private field(id: string, label: string, mark = ''): HTMLInputElement {
    return el('input', { type: 'text', inputmode: 'decimal', id, class: 'infra-field', size: 10, placeholder: mark, 'aria-label': label, autocomplete: 'off' });
  }

  /** A row of the box: the label, the control and, if there is one, the unit. */
  private row(id: string, label: string, control: HTMLElement, unit = ''): HTMLElement {
    return el('div', { class: 'infra-row' }, el('label', { for: id }, label), control, el('span', { class: 'infra-unit' }, unit));
  }

  // --- Section ---

  mount(): void {
    this.container.classList.add('wide-section');
    // What is common to all the sections goes at the top, full width: the method and the two gauges are always seen; the rest expands. The options
    // below go one per row (the group and T_voie ones together in the second), with labels of the same width so that the cells line up
    const wide = (row: HTMLElement) => {
      row.classList.add('wide-label');
      return row;
    };
    const rowOf = (...rows: HTMLElement[]) => el('div', { class: 'project-row' }, ...rows);
    this.projectOptions.append(
      rowOf(
        wide(this.row('infra-track-group', t('infrastructure.trackGroup'), this.trackGroup)),
        el('div', { class: 'infra-row' },
          el('label', { class: 'checkbox-label', title: t('infrastructure.trackDisplacementHelp') }, this.trackDisplacementMark, t('infrastructure.trackDisplacement')),
          this.trackDisplacementValue,
          el('span', { class: 'infra-unit' }, 'mm'))),
      rowOf(wide(this.row('infra-track-gauge-widening', t('infrastructure.trackGaugeWidening'), this.trackGaugeWidening, 'mm')), this.trackGaugeWideningNotice),
      rowOf(wide(this.row('infra-combination', t('infrastructure.combination'), this.combination))),
      rowOf(wide(this.row('infra-osc-expression', t('infrastructure.oscillationsExpression'), this.oscillationsExpression))),
      rowOf(wide(this.row('infra-attached', t('infrastructure.attachedObstacles'), this.attachedObstacles))),
    );
    this.collapseButton.append(el('span', { class: 'project-title' }, t('infrastructure.project')));
    const project = el('section', { class: 'infra-project', 'aria-label': t('infrastructure.project') },
      this.collapseButton,
      el('div', { class: 'project-body' },
        el('div', { class: 'project-row main-row' },
          this.row('infra-method', t('infrastructure.method'), this.method),
          this.row('infra-upper-gauge', t('infrastructure.upperPartsGauge'), this.upperPartsGauge),
          this.row('infra-lower-gauge', t('infrastructure.lowerPartsGauge'), this.lowerPartsGauge),
          this.row('infra-pantograph', t('infrastructure.pantograph'), this.pantograph)),
        this.pantographControls.projectRow,
        this.projectOptions),
      this.collapseHandle,
    );
    const panel = el('div', { class: 'infra-panel' },
      el('h2', {}, t('infrastructure.section')),
      el('div', { class: 'infra-row' }, el('label', { for: 'infra-section-name' }, t('infrastructure.sectionName')), this.sectionSelector.element, el('span')),
      this.row('infra-track-type', t('infrastructure.trackType'), this.trackType),
      this.row('infra-speed', t('infrastructure.speed'), this.fields.speed, 'km/h'),
      this.row('infra-horizontal-radius', t('infrastructure.horizontalRadius'), this.fields.horizontal_radius, 'm'),
      this.row('infra-cant', t('infrastructure.cant'), this.fields.cant, 'mm'),
      this.row('infra-deficiency', t('infrastructure.cantDeficiency'), this.fields.cant_deficiency, 'mm'),
      this.row('infra-vertical-radius', t('infrastructure.verticalRadius'), this.fields.vertical_radius, 'm'),
      ...this.pantographControls.sectionRows,
      el('p', { class: 'help' }, t('infrastructure.radiiHelp')),
      this.warning,
      this.problems,
      this.warnings,
      this.pantographNotice,
    );
    panel.addEventListener('keydown', (ev) => this.onNavigate(ev), { signal: this.listeners.signal });
    const button = (action: string, text: string, title?: string) => el('button', { type: 'button', 'data-action': action, title }, text);
    const bar = el('div', { class: 'bar' },
      el('div', { class: 'bar-row', role: 'toolbar', 'aria-label': t('sections.infrastructure') },
        button('new', t('infrastructure.file.new')),
        button('open', t('bar.open')),
        button('save', t('bar.save'), t('bar.saveShortcut')),
        button('saveAs', t('bar.saveAs')),
        el('span', { class: 'gap' }),
        this.state));
    bar.addEventListener('click', (ev) => this.onBarPress(ev.target as HTMLElement));
    document.addEventListener('keydown', (ev) => this.onKeyPress(ev), { signal: this.listeners.signal });
    this.container.append(
      el('div', { class: 'section-header' }, el('h1', {}, t('sections.infrastructure')), this.openFile),
      bar,
      this.fileNotice,
      this.groupNotice,
      project,
      el('div', { class: 'infra' }, el('div', { class: 'infra-column' }, panel, this.detail), this.drawing.element),
    );
    this.drawing.element.append(this.reading);
    this.fillFixed();
    this.fieldListeners();
    this.vertexListeners();
    this.paint();
  }

  unmount(): void {
    this.listeners.abort();
    window.clearTimeout(this.noticeTimer);
    window.clearTimeout(this.fileNoticeTimer);
    clear(this.container);
    this.container.classList.remove('wide-section');
  }

  windowTitle(): string {
    return this.fileName;
  }

  private get fileName(): string {
    return this.e.filePath ? fileName(this.e.filePath) : t('infrastructure.file.unsaved');
  }

  private get modified(): boolean {
    return serializeProject(this.e.project) !== this.e.saved;
  }

  async canClose(): Promise<boolean> {
    this.commitField();
    return !this.modified || this.platform.ask(t('infrastructure.file.close'), t('questions.title'));
  }

  /** On switching to this section, the libraries may have changed in their editors: they are taken again. */
  onShow(): void {
    this.paint();
  }

  private fillFixed(): void {
    clear(this.method);
    for (const m of METHODS) this.method.append(el('option', { value: m }, t(`infrastructure.methods.${m}`)));
    clear(this.attachedObstacles);
    for (const v of ['no', 'yes']) this.attachedObstacles.append(el('option', { value: v }, t(`infrastructure.yesNo.${v}`)));
    clear(this.oscillationsExpression);
    for (const x of OSCILLATION_EXPRESSIONS) this.oscillationsExpression.append(el('option', { value: x }, t(`infrastructure.expressions.${x}`)));
    clear(this.trackType);
    for (const type of TRACK_TYPES) this.trackType.append(el('option', { value: type }, trackTypeName(type)));
  }

  private fieldListeners(): void {
    const { signal } = this.listeners;
    const onChange = (element: HTMLElement, commit: () => void) => element.addEventListener('change', commit, { signal });
    onChange(this.method, () => this.apply((p, c) => changeMethodWithTrackGaugeWidening(p, c, this.method.value as Method)));
    onChange(this.upperPartsGauge, () => this.apply((p, c) => chooseUpperPartsGauge(p, c, this.upperPartsGauge.value)));
    onChange(this.lowerPartsGauge, () => this.apply((p, c) => chooseLowerPartsGauge(p, c, this.lowerPartsGauge.value)));
    onChange(this.trackGroup, () => this.chooseTrackParameters());
    onChange(this.trackGaugeWidening, () => this.onWriteTrackGaugeWidening());
    this.pantograph.addEventListener('change', () => this.apply((p) => changePantograph(p, this.pantograph.checked)), { signal });
    onChange(this.oscillationsExpression, () => this.apply((p) => changeOscillationExpression(p, this.oscillationsExpression.value as OscillationExpression)));
    // when checking the checkbox, the starting value is the one that was being seen, that of the track parameters; when unchecking it, what was
    // written is discarded
    this.trackDisplacementMark.addEventListener('change', () => this.apply((p) => changeTrackDisplacement(p, this.trackDisplacementMark.checked ? (this.parametersTvoie ?? 0) : null)), { signal });
    onChange(this.trackDisplacementValue, () => this.onWriteTrackDisplacement());
    onChange(this.attachedObstacles, () => this.apply((p) => changeAttachedObstacles(p, this.attachedObstacles.value === 'yes')));
    onChange(this.combination, () => this.apply((p) => changeCombination(p, this.combination.value as Combination)));
    for (const button of [this.collapseButton, this.collapseHandle]) {
      button.addEventListener('click', () => {
        this.e.collapsed = !this.e.collapsed;
        this.paintCollapsed();
      }, { signal });
    }
    onChange(this.trackType, () => this.apply((p) => writeTrackType(p, this.e.section, this.trackType.value)));
    for (const field of ['speed', 'cant', 'cant_deficiency'] as const) onChange(this.fields[field], () => this.onWriteNumber(field));
    for (const field of ['horizontal_radius', 'vertical_radius'] as const) onChange(this.fields[field], () => this.onWriteRadius(field));
  }

  /** When the mouse moves over a vertex of an installation contour, it is highlighted and its coordinates (b, h) and those of the reference contour are given. */
  private vertexListeners(): void {
    const { signal } = this.listeners;
    const frame = this.drawing.element;
    const vertex = (ev: Event) => (ev.target as Element).closest<SVGGElement>('.vertex-infra');
    frame.addEventListener('pointerover', (ev) => {
      const v = vertex(ev);
      if (v) this.showVertex(v);
    }, { signal });
    frame.addEventListener('pointerout', (ev) => {
      if (vertex(ev)) this.hideVertex();
    }, { signal });
    // A click on a vertex pins its detail (another click on it, or outside the vertices, or Escape, releases it); dragging the drawing does not count
    // as a click.
    frame.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || (ev.target as Element).closest('.zoom-controls')) return;
      this.press = { id: vertex(ev)?.dataset.vertex ?? null, x: ev.clientX, y: ev.clientY };
    }, { signal });
    frame.addEventListener('pointerup', (ev) => {
      const p = this.press;
      this.press = null;
      if (!p || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 4) return;
      this.pin(p.id === this.pinned ? null : p.id);
    }, { signal });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && this.pinned !== null) this.pin(null);
    }, { signal });
  }

  private pin(id: string | null): void {
    this.pinned = id;
    this.applyPinned();
  }

  /** Marks the pinned vertex in the drawing and paints its detail; if it no longer exists (the contour changed), it releases it. */
  private applyPinned(): void {
    this.drawing.element.querySelectorAll('.vertex-infra.pinned').forEach((x) => x.classList.remove('pinned'));
    const id = this.pinned;
    const element = id === null ? null : this.drawing.element.querySelector(`[data-vertex="${id}"]`);
    const data = id === null ? undefined : this.vertices.get(id);
    const ofPantograph = id === null ? undefined : this.pantographVertices.get(id);
    if (!element || (!data && !ofPantograph)) {
      this.pinned = null;
      this.detail.hidden = true;
      clear(this.detail);
      return;
    }
    element.classList.add('pinned');
    if (data) this.paintDetail(data.vertex, data.gauge);
    else if (ofPantograph) this.paintPantographDetail(ofPantograph);
  }

  private paintPantographDetail(data: PantographDetailData): void {
    clear(this.detail);
    this.detail.append(...pantographDetail(data, () => this.pin(null)));
    this.detail.hidden = false;
  }

  /**
   * The detail of a vertex: its coordinates, the basic values the formulas come from (b, k_h, s₀, L, h_c0, D₀, I₀, D and I) and the breakdown of each
   * direction as a budget: the total of the direction in the last column, the subtotals that add up to it in the one before and, inwards, the
   * components. The random phenomena carry each term, with the safety coefficient; combined with the quasi-static effects, on the sides of the curve that take part.
   */
  private paintDetail(v: InstallationVertex, gauge: string): void {
    const sep = decimalSeparator();
    const m = (x: number) => formatNumber(x, 4, sep);
    const d = v.breakdown;
    const side = v.reference.x === 0 ? '' : ` (${t(`infrastructure.side.${v.reference.x > 0 ? 'right' : 'left'}`)})`;
    const names = (key: string) => t(`infrastructure.detail.${key}`);
    const grid = (rows: readonly (readonly [string, string])[]) => el('div', { class: 'detail-grid' },
      ...rows.flatMap(([label, value]) => [el('span', { class: 'term' }, label), el('span', { class: 'term-value' }, value)]));
    const data = d.data;
    // the basic values in three columns: h_CR is already in the coordinates of the point
    const basic: readonly (readonly [string, number | null, string])[] = [
      ['b', data.b, 'b'], ['k_h', data.kh, 'kh'], ['s₀', data.s0, 's0'],
      ['L', data.L, 'L'], ['h_c0', data.hc0, 'hc0'], ['D₀', data.D0, 'D0'],
      ['I₀', data.I0, 'I0'], ['D', data.D, 'D'], ['I', data.I, 'I'],
    ];
    const a = d.randomPhenomena;
    const combination = a?.combination ?? null;
    // A row of the budget: the label, with its indentation level, and its values. The column goes with the level, as in a budget: the values of a level
    // add up to the one above, so that the subtotals give the total. The steps of the combination of effects go in the deepest columns: the random
    // phenomena, in one for each side of the curve that takes part in the calculation.
    type Column = 'inside' | 'outside' | 'component' | 'subtotal' | 'total';
    type Level = 0 | 1 | 2 | 3 | 4;
    const columns: readonly Column[] = ['inside', 'outside', 'component', 'subtotal', 'total'];
    interface RowOptions { readonly help?: string; readonly styleClass?: string }
    const textRow = (level: Level, label: string, values: Partial<Record<Column, string>>, options: RowOptions = {}) => {
      const styleClass = `p-level-${level} ${options.styleClass ?? ''}`.trim();
      // the label also takes the empty columns before the first value
      const first = columns.findIndex((c) => values[c] !== undefined);
      const taken = first < 0 ? columns.length : first;
      return [
        el('span', { class: `p-label p-span-${taken + 1} ${styleClass}`, title: options.help ?? label }, label),
        ...columns.slice(taken).map((c) => el('span', { class: values[c] === undefined ? 'p-value' : `p-value ${styleClass}` }, values[c] ?? '')),
      ];
    };
    const COLUMN_OF_LEVEL = ['total', 'subtotal', 'component'] as const satisfies readonly Column[];
    const row = (level: 0 | 1 | 2, label: string, value: number, options: RowOptions = {}) => textRow(level, label, { [COLUMN_OF_LEVEL[level]]: m(value) }, options);
    const note = (text: string) => [el('span', { class: 'p-note' }, text)];
    const symbol = (f: string) => ({ T_No: 'T_N,o', T_Nu: 'T_N,u' })[f] ?? f;
    const subscript = (side: Side) => (side === 'inside' ? 'i' : 'a');
    const phenomenonHelp = (x: CountedTerm) => ({ help: `${names(`phenomena.${x.phenomenon}`)}${x.counts ? '' : ` ${names('notCounted')}`}`, ...(x.counts ? {} : { styleClass: 'not-counted' }) });
    /** The random phenomena of a direction: the subtotal, the safety coefficient k, if the method uses it, with the decimals it has in the track parameters, and each term with the sign of the direction. */
    const randomPhenomena = (direction: 'lateral' | 'vertical', label: string, subtotal: number, sign: number) => {
      if (!a) return [...row(1, label, subtotal), ...note(names('withoutRandom'))];
      const k = a.K[direction];
      return [
        ...row(1, label, subtotal),
        ...(k === null || a[direction].length === 0 ? [] : textRow(2, 'k', { component: num(k) }, { help: names('safety') })),
        ...a[direction].flatMap((x) => row(2, symbol(x.phenomenon), sign * x.value, phenomenonHelp(x))),
      ];
    };
    const lateral = d.lateral;
    const lateralSign = Math.sign(v.reference.x) || 1;
    const sense = a?.sense ?? null;
    const randomLabel = t('infrastructure.breakdown.randomPhenomena');
    // in the limit method, the lateral random phenomena are Σ′₂ of the side of the point; on a straight without combination, that of the outside
    const primeLabel = a?.method === 'limit' && a.lateral.length > 0 ? `${randomLabel} (Σ′₂,${subscript(a.side ?? 'outside')})` : randomLabel;
    /** The quasi-static effect and the random phenomena combined: qs + Σ₂ as the subtotal, its two addends and, as the steps of Σ₂, the random phenomena, K and the terms of the Max, with the largest one marked. */
    const combined = (c: CombinationDetail, r: VertexRandomDetail) => {
      const sides = primeSides(c.result); // only the Σ′₂ that take part in the calculation
      const ofSides = (value: (side: Side) => string) => (sides.length === 1 ? { outside: value(sides[0]!) } : { inside: value('inside'), outside: value('outside') });
      const step = (label: string, value: number, options: RowOptions = {}) => textRow(2, label, { outside: m(value) }, options);
      const s = subscript(c.side);
      const qs = r.side === null ? 'qs' : `qs_${s}`; // on a straight, the effect is not that of a side of the curve
      const largest = Math.max(...c.result.terms.map((x) => x.value));
      const references = c.result.terms.map((_, i) => `(${i + 1})`).join(', '); // each term of the Max, with its number in the rows below
      return [
        ...row(1, names('combined'), lateral.quasiStatic + lateral.random),
        ...row(2, qs, lateral.quasiStatic),
        ...row(2, `Σ₂,${s} = Max[${references}] − qs_${s}`, lateral.random),
        ...textRow(2, randomLabel, {}),
        ...(sides.length === 1 ? [] : textRow(3, '', ofSides((side) => t(`infrastructure.${side}`)), { styleClass: 'p-heading' })),
        ...textRow(3, sides.map((side) => `Σ′₂,${subscript(side)}`).join(' / '), ofSides((side) => m(lateralSign * (side === 'inside' ? c.primeInside : c.primeOutside)))),
        ...textRow(4, 'k', ofSides(() => num(r.K.lateral ?? 0)), { help: names('safety') }),
        ...c.phenomena.inside.flatMap((x, i) => textRow(4, symbol(x.phenomenon), ofSides((side) => m(lateralSign * c.phenomena[side][i]!.value)), phenomenonHelp(x))),
        ...step('K', c.K),
        ...c.result.terms.flatMap((x, i) => step(`(${i + 1}) ${MAX_TERM_SYMBOLS[x.kind]}`, lateralSign * x.value, x.value === largest ? { styleClass: 'governs' } : {})),
        ...note(names('maximum')),
      ];
    };
    const budget = [
      ...row(0, t('infrastructure.breakdown.lateral'), lateral.trackGaugeWidening + lateral.projection + lateral.quasiStatic + lateral.random),
      ...row(1, t('infrastructure.breakdown.projection'), lateral.projection + lateral.trackGaugeWidening),
      ...row(2, names('projection.geometric'), lateral.projection, { help: names('projection.geometricHelp') }),
      ...row(2, names('projection.trackGaugeWidening'), lateral.trackGaugeWidening, { help: t('infrastructure.breakdown.trackGaugeWideningHelp') }),
      ...(a && combination ? combined(combination, a) : [
        ...row(1, t('infrastructure.breakdown.qs'), lateral.quasiStatic),
        ...randomPhenomena('lateral', primeLabel, lateral.random, lateralSign),
      ]),
      ...row(0, `${t('infrastructure.breakdown.vertical')}${sense === null ? '' : ` · ${names(`sense.${sense}`)}`}`, d.vertical.projection + d.vertical.quasiStatic + d.vertical.random),
      ...row(1, t('infrastructure.breakdown.projection'), d.vertical.projection),
      ...row(1, t('infrastructure.breakdown.qs'), d.vertical.quasiStatic),
      ...randomPhenomena('vertical', randomLabel, d.vertical.random, sense === 'down' ? -1 : 1),
    ];
    clear(this.detail);
    this.detail.append(
      el('div', { class: 'detail-header' },
        el('strong', {}, `${gauge} · ${t('infrastructure.vertex')}${side}`),
        el('button', { type: 'button', class: 'close-detail', title: names('close'), 'aria-label': names('close') }, '×')),
      grid([
        [t('infrastructure.reference'), `b = ${m(v.reference.x)} · h = ${m(v.reference.h)}`],
        [t('infrastructure.installation'), `b = ${m(v.installation.x)} · h = ${m(v.installation.h)}`],
        ['Δ', `Δb = ${m(v.installation.x - v.reference.x)} · Δh = ${m(v.installation.h - v.reference.h)}`],
      ]),
      el('h3', {}, names('data.title')),
      el('div', { class: 'detail-basics' }, ...basic.map(([sym, value, key]) => el('span', { class: 'basic', title: names(`data.${key}`) },
        el('span', { class: 'term' }, sym), el('span', { class: 'term-value' }, value === null ? '—' : m(value))))),
      el('h3', {}, names('budget')),
      el('div', { class: 'detail-budget' }, ...budget),
    );
    this.detail.querySelector('.close-detail')?.addEventListener('click', () => this.pin(null));
    this.detail.hidden = false;
  }

  /** The calculated terms of the combination of effects for the hover reading: Σ₂ of the side of the point, K and, if it is in the Max of that side, Σ″₂. */
  private combinationRows(c: CombinationDetail): (readonly [string, string])[] {
    const m = (value: number) => formatNumber(value, 4, decimalSeparator());
    return [
      [c.side === 'inside' ? 'Σ₂,i' : 'Σ₂,a', m(c.result.sigma)],
      ['K', m(c.K)],
      ...c.result.terms.filter((x) => x.kind === 'second').map((x) => [MAX_TERM_SYMBOLS[x.kind], m(x.value)] as const),
    ];
  }

  private showVertex(v: SVGGElement): void {
    this.hideVertex();
    v.classList.add('active');
    const decimals = 4;
    const datum = (name: string) => Number(v.dataset[name]);
    const m = (value: number) => formatNumber(value, decimals, decimalSeparator());
    const side = v.dataset.side ? ` (${t(`infrastructure.side.${v.dataset.side}`)})` : '';
    const b = (value: number) => (v.dataset.side === 'left' ? -value : value);
    const row = (label: string, bValue: number, hValue: number) => [el('span', {}, label), el('span', {}, `b = ${m(b(bValue))}`), el('span', {}, `h = ${m(hValue)}`)];
    const combination = this.vertices.get(v.dataset.vertex ?? '')?.vertex.breakdown.randomPhenomena?.combination;
    clear(this.reading);
    this.reading.append(
      el('strong', {}, `${t('infrastructure.vertex')}${side}`),
      el('div', { class: 'vertex-data' },
        ...row(t('infrastructure.reference'), datum('refB'), datum('refH')),
        ...row(t('infrastructure.installation'), datum('instB'), datum('instH')),
        el('span', {}, 'Δ'), el('span', {}, `Δb = ${m(b(datum('instB')) - b(datum('refB')))}`), el('span', {}, `Δh = ${m(datum('instH') - datum('refH'))}`),
      ),
      ...(combination ? [el('div', { class: 'detail-grid reading-combination' },
        ...this.combinationRows(combination).flatMap(([label, value]) => [el('span', { class: 'term' }, label), el('span', { class: 'term-value' }, value)]))] : []),
      el('p', { class: 'detail-hint' }, t('infrastructure.detail.switch-track')),
    );
    this.reading.hidden = false;
  }

  private hideVertex(): void {
    this.drawing.element.querySelectorAll('.vertex-infra.active').forEach((v) => v.classList.remove('active'));
    this.reading.hidden = true;
  }

  // --- Files ---

  /** What is being typed in a field is only written when leaving it: before saving or closing, it is written. */
  private commitField(): void {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement) || !this.container.contains(field)) return;
    field.blur();
    if (field.classList.contains('infra-field')) field.focus();
  }

  /** A notice about the file. It goes away on its own after 8 s, unless it is `lasting`: then it stays until the next one. */
  private notifyFile(text: string, lasting = false): void {
    window.clearTimeout(this.fileNoticeTimer);
    this.fileNotice.textContent = text;
    if (!lasting) this.fileNoticeTimer = window.setTimeout(() => (this.fileNotice.textContent = ''), 8000);
  }

  private platformError(e: unknown, key: string): void {
    if (isPlatformError(e) && e.code === 'no_files') this.notifyFile(t('file.withoutFiles'));
    else this.notifyFile(t(key, { detail: isPlatformError(e) ? e.detail : String(e) }));
  }

  private async proceedIfChanges(): Promise<boolean> {
    this.commitField();
    return !this.modified || this.platform.ask(t('infrastructure.file.discardChanges'), t('questions.title'));
  }

  /** Switches to another project, at its first section and without a pinned vertex. `saved` is what its file contains. */
  private reset(project: InfrastructureProject, filePath: string | null, saved = serializeProject(project)): void {
    this.e.project = project;
    this.e.section = 0;
    this.e.filePath = filePath;
    this.e.saved = saved;
    this.e.closedNotice = null;
    this.pinned = null;
    this.warning.textContent = '';
    this.trackGaugeWideningNotice.textContent = '';
    this.notifyFile('');
    this.paint();
    this.refreshTitle();
  }

  /** The title of the window carries the name of the file. */
  private refreshTitle(): void {
    document.title = `${this.windowTitle()} · ${t('app.name')}`;
  }

  private async newProject(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    // a collection without groups can only come from a hand-written file: then those of the current project are used
    const trackParameters = this.sources.trackParameters().groups[0] ?? this.e.project.track_parameters;
    this.reset(blankProject(this.sources.gauges(), trackParameters, this.newProjectOptions()), null);
  }

  private async open(): Promise<void> {
    if (!(await this.proceedIfChanges())) return;
    try {
      const filePath = await this.platform.chooseToOpen(t('infrastructure.file.openTitle'), await this.folder.current(), withAnyJson(filters()));
      if (!filePath) return;
      const reading = readProject(await this.platform.read(filePath));
      if (!reading.ok) {
        this.notifyFile([t('file.couldNotOpen'), ...reading.errors.map(fileErrorText)].join(' '));
        return;
      }
      const choice = await this.solveConflict(reading.project.track_parameters);
      if (choice === 'cancelled') return;
      const project = choice ? changeTrackParameters(reading.project, choice.group) : reading.project;
      this.folder.remember(filePath);
      this.reset(project, filePath, serializeProject(reading.project));
      if (choice?.notice) this.notifyFile(choice.notice);
      // The project only carries the names of its gauges: if the collection in memory lacks any, painting has changed it.
      const replaced = replacedGauges(project, this.e.project);
      if (replaced.length > 0) this.notifyFile(t('infrastructure.file.replaced', { names: replaced.map(({ from, to }) => `${from || '—'} → ${to || '—'}`).join(', ') }), true);
    } catch (e) {
      this.platformError(e, 'file.couldNotRead');
    }
  }

  /**
   * If the collection has another group with the name of that of a project that is being opened and other values, asks which one to use. It gives the
   * group chosen and what to notify, or null if there is no conflict.
   */
  private async solveConflict(own: TrackParameterGroup): Promise<{ group: TrackParameterGroup; notice: string } | 'cancelled' | null> {
    const collection = this.sources.trackParameters();
    const link = linkWithCollection(own, collection);
    if (link.kind !== 'conflict') return null;
    const choice: ConflictChoice | null = await askConflict({
      name: own.name,
      differences: link.differences,
      suggestedName: freeName(collection, own.name.trim()),
      nameProblem: (name) => {
        if (name === '') return t('edit.group_without_name');
        return collection.groups.some((g) => g.name.trim() === name) ? t('edit.group_repeated', { detail: name }) : null;
      },
      switchesMode: readOnly(this.sources.mode()),
      add: (name) => this.sources.addTrackParameters({ ...own, name }),
    });
    if (choice === null) return 'cancelled';
    if (choice.use === 'collection') return { group: link.group, notice: '' };
    return { group: { ...own, name: choice.name }, notice: choice.added ? this.addedText(choice.added) : '' };
  }

  private addedText(added: AddResult & { ok: true }): string {
    return added.filePath ? t('file.savedTo', { filePath: added.filePath }) : t('infrastructure.trackParameters.added');
  }

  private async save(asNew: boolean): Promise<void> {
    this.commitField();
    try {
      const suggested = this.e.filePath ? fileName(this.e.filePath) : withInfrastructureExtension(t('infrastructure.file.suggestedName'));
      const chosen = asNew || !this.e.filePath ? await this.platform.chooseToSave(t('infrastructure.file.saveTitle'), await this.folder.current(), suggested, filters()) : null;
      const filePath = chosen ? withInfrastructureExtension(chosen) : asNew ? null : this.e.filePath;
      if (!filePath) return;
      const content = serializeProject(this.e.project);
      await writeFile(this.platform, filePath, content);
      this.folder.remember(filePath);
      this.e.filePath = filePath;
      this.e.saved = content;
      this.notifyFile(t('file.savedTo', { filePath }));
      this.paint();
      this.refreshTitle();
    } catch (e) {
      this.platformError(e, 'file.couldNotSave');
    }
  }

  private onBarPress(target: HTMLElement): void {
    const action = target.closest<HTMLElement>('button[data-action]')?.dataset.action;
    if (action === 'new') void this.newProject();
    else if (action === 'open') void this.open();
    else if (action === 'save') void this.save(false);
    else if (action === 'saveAs') void this.save(true);
  }

  private onKeyPress(ev: KeyboardEvent): void {
    if (this.container.hidden || !(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 's') return;
    ev.preventDefault();
    void this.save(false);
  }

  // --- Changes ---

  /** Applies an edit to the project; if it is not valid, it notifies and leaves everything as it was. */
  private apply(change: (p: InfrastructureProject, gauges: readonly ResolvedGauge[]) => InfrastructureProject): void {
    try {
      this.e.project = change(this.e.project, this.sources.gauges());
    } catch (error) {
      if (!(error instanceof InfrastructureEditError)) throw error;
      this.notify(t(`infrastructureEdit.${error.code}`, { detail: error.detail ?? '' }));
    }
    this.paint();
  }

  private notify(text: string): void {
    this.warning.textContent = text;
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => (this.warning.textContent = ''), 8000);
  }

  /** Copies the chosen group of the collection into the project; the first entry, if there is one of the project itself, changes nothing. */
  private chooseTrackParameters(): void {
    const group = this.sources.trackParameters().groups[Number(this.trackGroup.value)];
    if (this.trackGroup.value !== OWN_GROUP && group) this.apply((p) => changeTrackParameters(p, group));
  }

  private async addOwnGroup(): Promise<void> {
    const added = await this.sources.addTrackParameters(this.e.project.track_parameters);
    this.notifyFile(added.ok ? this.addedText(added) : added.message);
    this.paint();
  }

  private onWriteNumber(field: NumericField): void {
    const parsed = readNumber(this.fields[field].value);
    if (parsed === null || parsed === 'invalid') {
      this.notify(t(parsed === null ? 'values.empty' : 'values.notANumber'));
      this.paint();
      return;
    }
    this.apply((p) => writeNumber(p, this.e.section, field, parsed));
  }

  /** An empty radius, or «∞», is infinite. */
  private onWriteRadius(field: RadiusField): void {
    const text = this.fields[field].value.trim();
    const infinity = text === '' || text === '∞' || /^inf(inito|inity)?$/i.test(text);
    const parsed = infinity ? null : readNumber(text);
    if (parsed === 'invalid') {
      this.notify(t('values.notANumber'));
      this.paint();
      return;
    }
    this.apply((p) => writeRadius(p, this.e.section, field, parsed));
    // a radius of 0 becomes infinity: the cell is left blank (its mark, ∞, is seen) even if it keeps the focus
    if (parsed === 0) this.fields[field].value = '';
  }

  /** The data of the section, in the order in which they are seen, to move through them with the arrows. */
  private get sectionData(): HTMLElement[] {
    const c = this.fields;
    return [this.trackType, c.speed, c.horizontal_radius, c.cant, c.cant_deficiency, c.vertical_radius, ...(this.pantographShown ? [this.pantographControls.wireHeight] : [])];
  }

  /** Whether the pantograph gauge is calculated: the project asks for it and its upper-parts gauge admits one. */
  private get pantographShown(): boolean {
    return this.e.project.pantograph && this.admitsPantograph;
  }

  private get admitsPantograph(): boolean {
    const pantograph = findGauge(this.sources.gauges(), 'upper_parts', this.e.project.upper_parts_gauge)?.pantograph;
    return !(pantograph && !pantograph.ok && pantograph.reason === 'not_admitted');
  }

  /**
   * The up and down arrows move from one datum of the section to the previous or next one, like the tab key. In the track type dropdown they do
   * nothing, because there they change the chosen option.
   */
  private onNavigate(ev: KeyboardEvent): void {
    if ((ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const data = this.sectionData;
    const i = data.indexOf(ev.target as HTMLElement);
    if (i === -1 || !(ev.target instanceof HTMLInputElement)) return;
    const target = data[i + (ev.key === 'ArrowDown' ? 1 : -1)];
    if (!target) return;
    ev.preventDefault();
    target.focus();
    if (target instanceof HTMLInputElement) target.select();
  }

  /** A warning next to the track gauge widening cell, which goes away on its own after 8 s. */
  private notifyTrackGaugeWidening(text: string): void {
    this.trackGaugeWideningNotice.textContent = text;
    window.clearTimeout(this.trackGaugeWideningNoticeTimer);
    this.trackGaugeWideningNoticeTimer = window.setTimeout(() => (this.trackGaugeWideningNotice.textContent = ''), 8000);
  }

  private onWriteTrackGaugeWidening(): void {
    const parsed = readNumber(this.trackGaugeWidening.value);
    if (parsed === null || parsed === 'invalid') {
      this.notifyTrackGaugeWidening(t(parsed === null ? 'values.empty' : 'values.notANumber'));
      this.paint();
      return;
    }
    try {
      this.e.project = changeTrackGaugeWidening(this.e.project, this.sources.gauges(), parsed);
      this.trackGaugeWideningNotice.textContent = '';
    } catch (error) {
      if (!(error instanceof InfrastructureEditError)) throw error;
      this.notifyTrackGaugeWidening(t(`infrastructureEdit.${error.code}`, { detail: error.detail ?? '' }));
    }
    this.paint();
  }

  private onWriteTrackDisplacement(): void {
    const parsed = readNumber(this.trackDisplacementValue.value);
    if (parsed === null || parsed === 'invalid') {
      this.notify(t(parsed === null ? 'values.empty' : 'values.notANumber'));
      this.paint();
      return;
    }
    this.apply((p) => changeTrackDisplacement(p, parsed));
  }

  private chooseSection(i: number): void {
    this.e.section = i;
    this.paint();
  }

  private createSection(): void {
    this.apply((p) => addSection(p, t('infrastructure.defaultSectionName', { n: String(p.sections.length + 1) })));
    this.e.section = this.e.project.sections.length - 1;
    this.paint();
    this.sectionSelector.editName();
  }

  private copySection(): void {
    this.apply((p) => duplicateSection(p, this.e.section));
    this.e.section += 1;
    this.paint();
    this.sectionSelector.editName();
  }

  private async deleteSection(): Promise<void> {
    const name = this.e.project.sections[this.e.section]?.name ?? '';
    if (!(await this.platform.ask(t('infrastructure.removeQuestion', { section: name }), t('questions.title')))) return;
    this.apply((p) => removeSection(p, this.e.section));
    this.e.section = Math.min(this.e.section, this.e.project.sections.length - 1);
    this.paint();
  }

  // --- Painting ---

  private paint(): void {
    const gauges = this.sources.gauges();
    const collection = this.sources.trackParameters();
    // The libraries may have changed since the last time: the gauges are kept consistent, and the track parameters of the project, which are its own,
    // only take the name that the same values have in the collection. That is not a change of the project that has to be saved.
    let link = linkWithCollection(this.e.project.track_parameters, collection);
    if (link.kind === 'other_name') {
      const { modified } = this;
      this.e.project = changeTrackParameters(this.e.project, { ...this.e.project.track_parameters, name: link.group.name });
      if (!modified) this.e.saved = serializeProject(this.e.project);
      link = { kind: 'same', group: link.group };
    }
    const untouched = this.e.filePath === null && !this.modified;
    const project = correctGauges(this.e.project, gauges);
    this.e.project = project;
    // a new project nobody has written in has nothing to save, although the libraries have changed under it
    if (untouched) this.e.saved = serializeProject(project);
    this.openFile.textContent = this.fileName;
    this.state.textContent = this.modified ? t('bar.unsavedChanges') : '';
    this.state.classList.toggle('with-changes', this.modified);
    this.e.section = Math.min(Math.max(this.e.section, 0), project.sections.length - 1);
    const section = project.sections[this.e.section];

    this.method.value = project.method;
    this.paintCombination(project);
    // like the combination of effects, a project whose gauge does not admit a pantograph keeps the option without using it
    this.pantograph.checked = this.pantographShown;
    this.pantograph.disabled = !this.admitsPantograph;
    this.pantograph.title = this.admitsPantograph ? '' : t('pantographMissing.not_admitted');
    this.pantographControls.paint(project, this.pantographShown);
    this.oscillationsExpression.value = project.oscillations_expression;
    this.attachedObstacles.value = project.attached_obstacles ? 'yes' : 'no';
    this.paintCollapsed();
    this.fill(this.upperPartsGauge, upperPartsGauges(gauges), project.upper_parts_gauge);
    this.fill(this.lowerPartsGauge, compatibleLowerPartsGauges(gauges, project.upper_parts_gauge), project.lower_parts_gauge);
    this.paintTrackGroups(collection, link);
    this.paintGroupNotice(link);
    this.setField(this.trackGaugeWidening, project.track_gauge_widening);
    this.sectionSelector.paint(project.sections.map((s) => s.name), this.e.section);
    if (section) {
      this.trackType.value = section.track_type;
      this.setField(this.fields.speed, section.speed);
      this.setField(this.fields.horizontal_radius, section.horizontal_radius);
      this.setField(this.fields.cant, section.cant);
      this.setField(this.fields.cant_deficiency, section.cant_deficiency);
      this.setField(this.fields.vertical_radius, section.vertical_radius);
    }
    const problems = projectProblems(project, gauges);
    // the track parameters of the section: if its group does not give a value, there are no installation contours and a warning is given
    const via = section ? randomConfiguration(project, project.track_parameters, section) : null;
    const withoutParameter = via && !via.ok ? [t('infrastructureProblems.track_parameter_without_value', { detail: via.parameter })] : [];
    this.paintTrackDisplacement(project, via?.ok ? (via.settings.via.outside.T_voie ?? null) : null);
    // the problems of the track gauge widening are stated next to its cell; the rest, in the section list
    const ofTrackGaugeWidening = problems.filter((p) => p.where.field === 'track_gauge_widening' || p.code === 'track_gauge_widening_out_of_range');
    this.trackGaugeWidening.setAttribute('aria-invalid', String(ofTrackGaugeWidening.length > 0));
    if (ofTrackGaugeWidening.length === 0 && this.trackGaugeWideningNotice.dataset.persistent) {
      this.trackGaugeWideningNotice.textContent = '';
      delete this.trackGaugeWideningNotice.dataset.persistent;
    }
    if (ofTrackGaugeWidening.length > 0) this.trackGaugeWideningNotice.dataset.persistent = '1';
    if (ofTrackGaugeWidening.length > 0) this.trackGaugeWideningNotice.textContent = t(`infrastructureProblems.${ofTrackGaugeWidening[0]!.code}`, { detail: ofTrackGaugeWidening[0]!.detail ?? '', field: t('infrastructure.fields.trackGaugeWidening') });
    this.paintWarnings();
    this.paintProblems(problems.filter((p) => !ofTrackGaugeWidening.includes(p)), withoutParameter);
    this.paintDrawing(gauges, project, section, problems.length === 0 && withoutParameter.length === 0, via?.ok ? via.settings : null);
  }

  /** The combination of effects only exists in the limit method: in the others, the dropdown does not open and says so. */
  private paintCombination(project: InfrastructureProject): void {
    const admits = admitsCombination(project);
    clear(this.combination);
    if (admits) for (const c of COMBINATIONS) this.combination.append(el('option', { value: c }, t(`infrastructure.combinations.${c}`)));
    else this.combination.append(el('option', { value: '' }, t('infrastructure.onlyLimit')));
    this.combination.disabled = !admits;
    this.combination.value = admits ? project.effects_combination : '';
  }

  /**
   * T_voie: with the checkbox checked, the cell has the project value, which can be written; unchecked, in grey and not writable, that of the track
   * parameters for the chosen section (`ofGroup`, in metres), which changes with its track type.
   */
  private paintTrackDisplacement(project: InfrastructureProject, ofGroup: number | null): void {
    const manual = project.manual_track_displacement;
    this.parametersTvoie = ofGroup === null ? null : Math.round(ofGroup * 1e9) / 1e6;
    this.trackDisplacementMark.checked = manual !== null;
    this.trackDisplacementValue.readOnly = manual === null;
    this.trackDisplacementValue.classList.toggle('from-reference', manual === null);
    this.setField(this.trackDisplacementValue, manual ?? this.parametersTvoie);
  }

  /** The groups of the collection and, if the one of the project is not among them, first that of the project. */
  private paintTrackGroups(collection: TrackParameterCollection, link: GroupLink): void {
    clear(this.trackGroup);
    if (link.kind !== 'same') this.trackGroup.append(el('option', { value: OWN_GROUP }, t('infrastructure.trackParameters.own', { group: this.e.project.track_parameters.name })));
    collection.groups.forEach((g, i) => this.trackGroup.append(el('option', { value: i }, g.name)));
    this.trackGroup.value = link.kind === 'same' ? String(collection.groups.indexOf(link.group)) : OWN_GROUP;
  }

  /** The notice that the collection does not have the track parameters of the project, or has others with their name, with what can be done. */
  private paintGroupNotice(link: GroupLink): void {
    const group = this.e.project.track_parameters.name;
    const notices: Record<GroupLink['kind'], (() => { id: string; text: string; action: string; run: () => void }) | null> = {
      same: null,
      other_name: null,
      missing: () => ({
        id: `missing ${group}`,
        text: [t('infrastructure.trackParameters.missing', { group }), ...(readOnly(this.sources.mode()) ? [t('infrastructure.trackParameters.switchesMode')] : [])].join(' '),
        action: t('infrastructure.trackParameters.add'),
        run: () => void this.addOwnGroup(),
      }),
      conflict: () => {
        const inCollection = (link as GroupLink & { kind: 'conflict' }).group;
        return {
          // with its values: if they change again, it is told again
          id: `conflict ${JSON.stringify(inCollection)}`,
          text: t('infrastructure.trackParameters.different', { group }),
          action: t('infrastructure.trackParameters.update'),
          run: () => this.apply((p) => changeTrackParameters(p, inCollection)),
        };
      },
    };
    const notice = notices[link.kind]?.();
    clear(this.groupNotice);
    this.groupNotice.hidden = !notice || notice.id === this.e.closedNotice;
    if (!notice || this.groupNotice.hidden) return;
    const action = el('button', { type: 'button', 'data-action': 'group' }, notice.action);
    action.addEventListener('click', notice.run);
    const closeText = t('infrastructure.trackParameters.close');
    const close = el('button', { type: 'button', class: 'close-notice', title: closeText, 'aria-label': closeText }, '×');
    close.addEventListener('click', () => {
      this.e.closedNotice = notice.id;
      this.groupNotice.hidden = true;
    });
    this.groupNotice.append(el('p', {}, notice.text), action, close);
  }

  /** Collapses or expands the project box: collapsed, only the method and the two gauges are seen. */
  private paintCollapsed(): void {
    const collapsed = this.e.collapsed;
    this.projectOptions.hidden = collapsed;
    const text = t(collapsed ? 'infrastructure.expandProject' : 'infrastructure.collapseProject');
    for (const button of [this.collapseButton, this.collapseHandle]) {
      button.title = text;
      button.setAttribute('aria-label', text);
      button.setAttribute('aria-expanded', String(!collapsed));
    }
  }

  /** Fills a dropdown with the given names and leaves the current one chosen; without names, it stays empty and disabled. */
  private fill(selector: HTMLSelectElement, names: readonly string[], actual: string): void {
    clear(selector);
    for (const name of names) selector.append(el('option', { value: name }, name));
    selector.disabled = names.length === 0;
    selector.value = actual;
  }

  /** The value of a field, unless the person is typing in it. An infinite radius is left blank (its mark, ∞, is seen). */
  private setField(field: HTMLInputElement, value: number | null): void {
    if (document.activeElement === field) return;
    field.value = value === null ? '' : num(value);
  }

  /** The warnings of the project (they do not prevent calculating), each with the name of its section. */
  private paintWarnings(): void {
    const warnings = projectWarnings(this.e.project);
    clear(this.warnings);
    this.warnings.hidden = warnings.length === 0;
    if (warnings.length === 0) return;
    const lines = warnings.map((a) => `${this.e.project.sections[a.where.section ?? -1]?.name.trim() || (a.where.section ?? 0) + 1}: ${t(`infrastructureWarnings.${a.code}`, { detail: a.detail ?? '' })}`);
    this.warnings.append(el('h2', {}, t('infrastructure.warnings')), el('ul', {}, ...lines.map((l) => el('li', {}, l))));
  }

  private paintProblems(problems: ReturnType<typeof projectProblems>, extra: readonly string[]): void {
    clear(this.problems);
    this.problems.hidden = problems.length === 0 && extra.length === 0;
    if (this.problems.hidden) return;
    const lines = problems.map((p) => {
      const where = p.where.section === undefined ? '' : `${this.e.project.sections[p.where.section]?.name.trim() || p.where.section + 1}: `;
      const text = t(`infrastructureProblems.${p.code}`, { detail: p.detail ?? '', field: p.where.field ? t(`infrastructure.fields.${p.where.field}`) : '' });
      return where === '' ? text.charAt(0).toUpperCase() + text.slice(1) : `${where}${text}`;
    });
    this.problems.append(el('h2', {}, t('problems.title')), el('ul', {}, ...[...lines, ...extra].map((l) => el('li', {}, l))));
  }

  private paintPantographNotice(missing: readonly PantographMissing[], warnings: readonly PantographWarning[]): void {
    clear(this.pantographNotice);
    const lines = [...missing.map((x) => t(`pantographMissing.${x}`)), ...warnings.map((x) => t(`pantographWarnings.${x}`))];
    this.pantographNotice.hidden = lines.length === 0;
    if (lines.length > 0) this.pantographNotice.append(el('h2', {}, t('infrastructure.pantograph')), el('ul', {}, ...lines.map((l) => el('li', {}, l))));
  }

  /** The contours of the pantograph gauge, if the project asks for it and has its data; what is missing or unusual is notified. */
  private pantographContoursOf(gauges: readonly ResolvedGauge[], project: InfrastructureProject, section: InfrastructureProject['sections'][number], random: RandomConfiguration): { contour: DrawnContour; vertices: PantographDetailData[] }[] {
    const upper = findGauge(gauges, 'upper_parts', project.upper_parts_gauge)!;
    const prepared = preparePantograph(project, section, upper, appliedCombination(project), random, sectionInput(section));
    const bottom = axisPoint(upper.points, upper.type)?.h ?? 0;
    this.paintPantographNotice(prepared.missing, prepared.ok ? pantographWarnings(prepared.input, bottom) : []);
    if (!prepared.ok) return [];
    const { input } = prepared;
    return pantographContours(input, bottom).map(({ kind, vertices }) => ({
      contour: {
        points: vertices.map((v) => v.point), styleClass: `pantograph-${kind}`, vertices: vertices.map((v) => ({ reference: v.reference, installation: v.point })),
        gauge: input.gauge.name, label: t(`infrastructure.pantographKinds.${kind}`),
      },
      vertices: vertices.map((vertex) => ({ vertex, gauge: input.gauge.name, k: input.k, method: project.method, insulated: project.pantograph_data.insulated_horns })),
    }));
  }

  /**
   * The reference contours of the two chosen gauges, the installation ones that come from them (the horizontal projection and the track gauge
   * widening; only if the project has no problems), the pantograph gauge and the sides of the curve.
   */
  private paintDrawing(gauges: readonly ResolvedGauge[], project: InfrastructureProject, section: InfrastructureProject['sections'][number] | undefined, calculable: boolean, randomPhenomena: RandomConfiguration | null): void {
    const input = section ? sectionInput(section) : null;
    const installation = new Map<DrawnContour, readonly InstallationVertex[]>();
    const contour = (type: 'upper_parts' | 'lower_parts', name: string, styleClass: 'gauge' | 'lower'): DrawnContour[] => {
      const g = findGauge(gauges, type, name);
      // a half-written gauge (points that are not numbers) is not drawn
      if (!g || !g.points.every((p) => Number.isFinite(p.b) && Number.isFinite(p.h))) return [];
      const reference: DrawnContour = { points: fullContour(g.points, type), styleClass };
      if (!calculable || !input) return [reference];
      const vertices = installationContour(g, input, project.track_gauge_widening / 1000, randomPhenomena ? projectRandomCalculation(project, randomPhenomena, input) : undefined, quasiStaticCalculation(input));
      const calculated: DrawnContour = { points: vertices.map((v) => v.installation), styleClass: `installation-${styleClass}`, vertices, gauge: g.name };
      installation.set(calculated, vertices);
      return [reference, calculated];
    };
    const ofGauges = [...contour('upper_parts', project.upper_parts_gauge, 'gauge'), ...contour('lower_parts', project.lower_parts_gauge, 'lower')];
    const ofPantograph = this.pantographShown && calculable && section && randomPhenomena ? this.pantographContoursOf(gauges, project, section, randomPhenomena) : [];
    if (ofPantograph.length === 0 && !(this.pantographShown && calculable)) this.paintPantographNotice([], []);
    const contours = [...ofGauges, ...ofPantograph.map((x) => x.contour)];
    const inside = input?.inside ?? null;
    // the vertices by their identifier, the same one each carries in the drawing (`${contour position}-${vertex position}`)
    this.vertices = new Map();
    contours.forEach((c, i) => installation.get(c)?.forEach((v, k) => this.vertices.set(`${i}-${k}`, { vertex: v, gauge: c.gauge ?? '' })));
    this.pantographVertices = new Map(ofPantograph.flatMap(({ vertices }, i) => vertices.map((v, k) => [`${ofGauges.length + i}-${k}`, v] as const)));
    const range = rangeUpTo(Math.max(0, ...ofPantograph.flatMap(({ contour: c }) => c.points.map((p) => p.h))));
    this.drawing.setRange(range);
    this.drawing.paint((view) => drawInfrastructure(contours, inside, view, range, {
      title: t('infrastructure.drawing'), axisB: t('gauges.table.axisB'), axisH: t('gauges.table.axisH'),
      inside: t('infrastructure.inside'), outside: t('infrastructure.outside'),
    }));
    this.applyPinned();
  }
}
