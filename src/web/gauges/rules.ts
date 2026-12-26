// Panel of the rules associated with a gauge, below its drawing and its points table (SPEC.md, section 6): where its basic data come from (own or a
// reference to another gauge, chosen in a second dropdown), the table of those data, the k_h table with its height brackets, which is only seen if
// some value carries kh, and the lateral projections table with its radius brackets and the note about the projection due to track gauge widening. It
// knows nothing about files or history: each gesture calls a core edit through `RulesActions`, and the editor repaints the panel with the new
// collection.
import { formulaText } from '../../core/formula';
import { fullNumber } from '../../core/format';
import { projectionHeightDomain, khDomain, resolveData, resolveProjections, resolveVerticals } from '../../core/gauges/kinematics';
import { BASIC_DATA_CATALOG, isOptionalDatum, isReference, HEIGHT_VARIABLE, VARIABLE_KH } from '../../core/gauges/basicData';
import { PARTS_SEPARATION_HEIGHT } from '../../core/gauges/ranges';
import {
  activateHeightBrackets,
  addProjectionRow,
  addHeightBracket,
  deactivateHeightBrackets,
  writeHeightLimit,
  writeProjectionLimit,
  writeProjection,
  gaugesWithReferableProjections,
  removeProjectionRow,
  removeHeightBracket,
  useProjectionsOf,
  useOwnProjections,
} from '../../core/gauges/projectionsEdit';
import {
  addKhBracket,
  writeDatum,
  writeKhLimit,
  writeKhValue,
  referableGauges,
  removeKhBracket,
  useDataOf,
  useOwnData,
} from '../../core/gauges/rulesEdit';
import { CURVES, type GaugeCollection, type Curve, type DatumId, type Gauge, type VerticalProjection, type OwnProjections, type ProjectionTable, type VerticalProjectionTable } from '../../core/gauges/model';
import { isProjectionReference, radiusTables, hasHeightBrackets, RADIUS_VARIABLE, PROJECTION_VARIABLES } from '../../core/gauges/projections';
import { isVerticalReference, verticalProjectionsOf, VERTICAL_VARIABLES } from '../../core/gauges/verticalProjections';
import { writeVerticalProjection, gaugesWithReferableVerticals, useVerticalsOf, useOwnVerticals } from '../../core/gauges/verticalsEdit';
import { choosePantograph } from '../../core/gauges/pantographEdit';
import type { Problem } from '../../core/gauges/validation';
import { ContextMenu } from '../components/contextMenu';
import { el, clear } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import { trackGaugeWideningFormula, mathSymbol } from '../trackParameters/symbol';
import { readNumberOf, readValueOf } from './fields';

type Change = (c: GaugeCollection, i: number) => GaugeCollection;

/** What the panel needs from the editor that contains it. */
export interface RulesActions {
  /** Applies an edit to the collection and says whether it was done; if it is not valid, it has already notified and everything stays as it was. */
  apply(change: Change): boolean;
  notify(text: string): void;
  /** Repaints the panel with what there is (for example, after writing something that is not valid). */
  repaint(): void;
}

/** Width of the s0 column, which can carry a formula; the others share the rest. */
const S0_WIDTH = 120;

const num = (value: number) => fullNumber(value, decimalSeparator());

/** The height bracket of a field of the projections table, if the table has them. */
const heightBracketOf = (field: HTMLElement): number | undefined => (field.dataset.heightBracket === undefined ? undefined : Number(field.dataset.heightBracket));

/** Values of the options of the pantograph dropdown that are not a gauge; those of the gauges carry a prefix, so that no name can be taken for them. */
const UNASSIGNED = 'unassigned';
const NOT_ADMITTED = 'not_admitted';
const NAME_PREFIX = 'name:';
const pantographOption = (value: string | null | undefined) => (value === undefined ? UNASSIGNED : value === null ? NOT_ADMITTED : NAME_PREFIX + value);
const chosenPantograph = (option: string) => (option === UNASSIGNED ? undefined : option === NOT_ADMITTED ? null : option.slice(NAME_PREFIX.length));

export class RulesPanel {
  readonly element = el('section', { class: 'rules', 'aria-label': t('rules.title') });
  /** The pantograph gauge of the upper-parts gauge, among those of the collection, «Not admitted» or «Not assigned». */
  private readonly pantograph = el('select', { id: 'gauge-pantograph', class: 'origin-selector' });
  private readonly pantographRow = el('div', { class: 'bar-row' }, el('label', { for: 'gauge-pantograph' }, t('pantograph.title')), this.pantograph);
  private readonly origin = el('select', { id: 'data-origin', class: 'origin-selector', 'aria-label': t('rules.origin') });
  /** The gauge it refers to, if the data are a reference. */
  private readonly referred = el('select', { id: 'referred-gauge', class: 'origin-selector', 'aria-label': t('rules.referredGauge') });
  /** The same for the projections table, which has its own origin: own or a reference to that of another gauge. */
  private readonly projectionOrigin = el('select', { id: 'projections-origin', class: 'origin-selector', 'aria-label': t('rules.projections.origin') });
  private readonly referredProjections = el('select', { id: 'referred-projections-gauge', class: 'origin-selector', 'aria-label': t('rules.referredGauge') });
  /** The toggle for the height brackets (h_CR) of the lateral projections: most gauges do not have them. */
  private readonly heightsToggle = el('input', { type: 'checkbox', role: 'switch', id: 'projection-heights' });
  /** And for the formulas of the vertical projections. */
  private readonly verticalOrigin = el('select', { id: 'verticals-origin', class: 'origin-selector', 'aria-label': t('rules.verticals.origin') });
  private readonly referredVerticals = el('select', { id: 'referred-verticals-gauge', class: 'origin-selector', 'aria-label': t('rules.referredGauge') });
  private readonly body = el('div', { class: 'rules-body' });
  private readonly menu = new ContextMenu();
  private collection!: GaugeCollection;
  private index = 0;
  private problems: readonly Problem[] = [];

  constructor(private readonly actions: RulesActions) {
    this.element.append(
      el('h2', {}, t('rules.title')),
      this.pantographRow,
      el('div', { class: 'bar-row' }, el('label', { for: 'data-origin' }, t('rules.origin')), this.origin, this.referred),
      this.body,
    );
    this.element.addEventListener('change', (ev) => this.onChange(ev.target as HTMLElement));
    this.element.addEventListener('contextmenu', (ev) => this.onContextMenu(ev));
  }

  private get gauge(): Gauge {
    return this.collection.gauges[this.index]!;
  }

  /** Paints the rules of gauge `i`, with the problems of the collection to mark the cells that are not valid. */
  paint(c: GaugeCollection, i: number, problems: readonly Problem[]): void {
    this.collection = c;
    this.index = i;
    this.problems = problems.filter((p) => p.where.gauge === i);
    this.paintPantograph();
    this.paintOrigin();
    this.paintProjectionOrigin();
    this.paintVerticalOrigin();
    clear(this.body);
    const kh = this.khContent();
    this.body.append(...this.dataContent(), ...(kh ? [kh] : []), ...this.projectionsContent(), ...this.verticalsContent());
  }

  // --- Pantograph gauge ---

  /** The pantograph gauges of the collection, «Not admitted» and «Not assigned»; the one it has, if it no longer exists, is kept in the list and marked. Only in the upper parts. */
  private paintPantograph(): void {
    this.pantographRow.hidden = this.gauge.type !== 'upper_parts';
    const current = this.gauge.pantograph;
    const names = this.collection.pantographs.map((p) => p.name);
    const broken = typeof current === 'string' && !names.includes(current);
    clear(this.pantograph);
    this.pantograph.append(
      ...names.map((name) => el('option', { value: pantographOption(name) }, name)),
      ...(broken ? [el('option', { value: pantographOption(current) }, t('pantograph.missing', { gauge: current }))] : []),
      el('option', { value: NOT_ADMITTED }, t('pantograph.notAdmitted')),
      el('option', { value: UNASSIGNED }, t('pantograph.unassigned')));
    this.pantograph.value = pantographOption(current);
  }

  // --- Origin of the data ---

  /**
   * The two dropdowns for the origin of the data: «Own values» or «Reference to» and, in that case, the gauge. A reference can only be made to a
   * gauge with own data, and to none if another one refers to this one (`referableGauges`).
   */
  private paintOrigin(): void {
    const data = this.gauge.rules.data;
    this.paintSelectors({
      origin: this.origin, referred: this.referred, own: t('rules.own'), withoutReferable: t('rules.withoutReferable'), invalidReference: 'rules.invalidReference',
      reference: isReference(data) ? data.same_data_as : null, referable: referableGauges(this.collection, this.index),
    });
  }

  /** The same for the projections table, with its own referable gauges. */
  private paintProjectionOrigin(): void {
    const projections = this.gauge.rules.projections;
    this.paintSelectors({
      origin: this.projectionOrigin, referred: this.referredProjections, own: t('rules.projections.own'), withoutReferable: t('rules.projections.withoutReferable'),
      invalidReference: 'rules.projections.invalidReference', reference: isProjectionReference(projections) ? projections.same_projections_as : null,
      referable: gaugesWithReferableProjections(this.collection, this.index),
    });
  }

  /** The same for the formulas of the vertical projections. */
  private paintVerticalOrigin(): void {
    const verticals = this.gauge.rules.vertical_projections;
    this.paintSelectors({
      origin: this.verticalOrigin, referred: this.referredVerticals, own: t('rules.own'), withoutReferable: t('rules.verticals.withoutReferable'),
      invalidReference: 'rules.verticals.invalidReference', reference: verticals && isVerticalReference(verticals) ? verticals.same_vertical_projections_as : null,
      referable: gaugesWithReferableVerticals(this.collection, this.index),
    });
  }

  /** Fills in a pair of origin dropdowns: «own» or «Reference to» and, in that case, the gauge (the `referable`, and the current one if it no longer is). */
  private paintSelectors(o: { origin: HTMLSelectElement; referred: HTMLSelectElement; own: string; withoutReferable: string; invalidReference: string; reference: string | null; referable: string[] }): void {
    const reference = o.reference !== null;
    clear(o.origin);
    const own = el('option', {}, o.own);
    own.value = 'own';
    const toReference = el('option', {}, t('rules.reference'));
    toReference.value = 'reference';
    toReference.disabled = !reference && o.referable.length === 0;
    o.origin.append(own, toReference);
    o.origin.value = reference ? 'reference' : 'own';
    o.origin.title = toReference.disabled ? o.withoutReferable : '';
    clear(o.referred);
    o.referred.hidden = !reference;
    if (o.reference === null) return;
    const names = o.referable.includes(o.reference) ? o.referable : [...o.referable, o.reference];
    for (const name of names) {
      const option = el('option', {}, o.referable.includes(name) ? name : t(o.invalidReference, { gauge: name }));
      option.value = name;
      o.referred.append(option);
    }
    o.referred.value = o.reference;
  }

  // --- Basic data ---

  /** The problem of a datum in this gauge, if there is one. */
  private datumProblem(id: DatumId): Problem | undefined {
    return this.problems.find((p) => p.where.datum === id);
  }

  private dataContent(): HTMLElement[] {
    const rules = this.gauge.rules;
    const resolved = resolveData(this.collection, this.index);
    if (!resolved?.ok) {
      const gauge = resolved && !resolved.ok ? resolved.gauge : '';
      return [el('p', { class: 'help help-error' }, t('rules.brokenReference', { gauge }))];
    }
    const own = !isReference(rules.data);
    const unit = (u: 'm' | 'deg' | null) => (u === null ? '' : t(`rules.units.${u}`));
    const header = BASIC_DATA_CATALOG.map((d) => el('th', {}, mathSymbol(d.symbol.base, d.symbol.subscript, d.id), el('div', { class: 'datum-unit' }, unit(d.unit))));
    const cells = BASIC_DATA_CATALOG.map(({ id }) => {
      const value = resolved.data[id];
      const problem = this.datumProblem(id);
      return el('td', { class: `value${problem ? ' invalid' : ''}${own ? '' : ' from-reference'}`, title: problem ? t(`gaugesProblems.${problem.code}`) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 6, value: typeof value === 'string' ? formulaText(value) : value === undefined ? '' : num(value), readonly: !own,
          'data-action': 'datum', 'data-datum': id, 'data-focus': `r:datum:${id}`, 'aria-label': t('rules.valueOf', { datum: id }),
        }));
    });
    const table = el('table', { class: 'parameters-table data-table', 'aria-label': t('rules.dataTable') },
      el('colgroup', {}, ...BASIC_DATA_CATALOG.map(({ id }) => el('col', id === 's0' ? { style: `width: ${S0_WIDTH}px` } : {}))),
      el('thead', {}, el('tr', {}, ...header)),
      el('tbody', {}, el('tr', {}, ...cells)));
    const content: HTMLElement[] = [el('div', { class: 'table-frame data-frame' }, table)];
    if (isReference(rules.data)) content.push(el('p', { class: 'help' }, t('rules.referenceOnly', { gauge: rules.data.same_data_as })));
    return content;
  }

  // --- k_h table ---

  /** Where the limits of the k_h table must fall, between its fixed ends: `0,4 < hCR < 4,35 m`. */
  private domainText(): string {
    const domain = projectionHeightDomain(this.gauge);
    return domain ? `${num(domain.min)} < ${HEIGHT_VARIABLE} < ${num(domain.max)} m` : '';
  }

  /**
   * The k_h table with its buttons, if the gauge has it: it has it if and only if the s0 of its data carries kh, and the core creates or removes it
   * when s0 is written, so there is no checkbox.
   */
  private khContent(): HTMLElement | null {
    if (!this.gauge.rules.kh) return null;
    return el('div', { class: 'kh-block' }, this.khTable());
  }

  /** A table with one row per bracket, from the highest to the lowest, as in the standard. */
  private khTable(): HTMLElement {
    const kh = this.gauge.rules.kh!;
    const n = kh.limits.length;
    const heightCR = () => mathSymbol('h', 'CR', HEIGHT_VARIABLE);
    // The ends of the table are not changed: 0,4 m at the bottom and the PT height, which comes from the points of the gauge, at the top.
    const domain = khDomain(this.gauge);
    const minimum = num(domain?.min ?? PARTS_SEPARATION_HEIGHT);
    const maximum = domain ? num(domain.max) : '—';
    const limit = (k: number) => {
      const problem = this.problems.find((p) => p.where.limit === k);
      return el('span', { class: `kh-limit${problem ? ' invalid' : ''}`, title: problem ? t(`gaugesProblems.${problem.code}`, { range: this.domainText() }) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 5, value: num(kh.limits[k]!), 'data-action': 'kh-limit', 'data-k': k, 'data-focus': `r:limit:${k}`,
          'aria-label': t('rules.kh.limit', { n: k + 1 }),
        }));
    };
    const condition = (j: number): (Node | string)[] => {
      if (j === n) return [limit(n - 1), ' ≤ ', heightCR(), ` ≤ ${maximum}`];
      if (j === 0) return [`${minimum} ≤ `, heightCR(), ` < ${num(kh.limits[0]!)}`];
      return [limit(j - 1), ' ≤ ', heightCR(), ` < ${num(kh.limits[j]!)}`];
    };
    const rows = Array.from({ length: n + 1 }, (_, order) => {
      const j = n - order;
      const value = kh.values[j]!;
      const problem = this.problems.find((p) => p.where.bracket === j);
      return el('tr', {},
        el('td', { class: 'kh-condition' }, ...condition(j)),
        el('td', { class: `value${problem ? ' invalid' : ''}`, title: problem ? t(`gaugesProblems.${problem.code}`) : undefined },
          el('input', {
            type: 'text', size: 16, value: typeof value === 'string' ? formulaText(value) : num(value), 'data-action': 'kh-value', 'data-k': j, 'data-focus': `r:value:${j}`,
            'aria-label': t('rules.kh.bracketValue', { n: j + 1 }),
          })));
    });
    return el('div', { class: 'table-frame kh-frame' },
      el('table', { class: 'parameters-table kh-table' },
        el('colgroup', {}, el('col', { style: 'width: 190px' }), el('col', {})),
        el('thead', {}, el('tr', {}, el('th', {}, t('rules.kh.height'), ' ', heightCR()), el('th', {}, mathSymbol('k', 'h', 'k_h')))),
        el('tbody', {}, ...rows)));
  }

  // --- Projections table ---

  /**
   * The block of the lateral projections: its title with the origin of the table (own or reference, like the basic data) and, below, the table with
   * its buttons and at its right the note about the projection due to track gauge widening, whose formula is fixed.
   */
  private projectionsContent(): HTMLElement[] {
    const toggle = el('label', { class: 'toggle', for: 'projection-heights' }, this.heightsToggle, el('span', { class: 'switch-track' }), el('span', {}, t('rules.projections.heights'), ' ', mathSymbol('h', 'CR', HEIGHT_VARIABLE)));
    const header = el('div', { class: 'bar-row' }, el('label', { for: 'projections-origin' }, t('rules.projections.title')), this.projectionOrigin, this.referredProjections, toggle);
    const resolved = resolveProjections(this.collection, this.index);
    if (!resolved.ok) {
      this.heightsToggle.checked = false;
      this.heightsToggle.disabled = true;
      return [header, el('p', { class: 'help help-error' }, t('rules.projections.brokenReference', { gauge: resolved.gauge }))];
    }
    const own = !isProjectionReference(this.gauge.rules.projections);
    this.heightsToggle.checked = hasHeightBrackets(resolved.table);
    this.heightsToggle.disabled = !own;
    const note = el('p', { class: 'projections-note' }, t('rules.projections.trackGaugeWidening'), trackGaugeWideningFormula());
    const content = el('div', { class: 'projections-block' }, el('div', { class: 'projections-container' }, this.projectionsTable(resolved.table, own)), note);
    const projections = this.gauge.rules.projections;
    return [header, content, ...(isProjectionReference(projections) ? [el('p', { class: 'help' }, t('rules.projections.referenceOnly', { gauge: projections.same_projections_as }))] : [])];
  }

  /**
   * One row per radius bracket, from the largest radius (up to infinity) to the smallest, as in the standard: `∞ ≥ R ≥ 250`, `250 > R ≥ 150`. The
   * limit is edited in the row where it is the lower one, and the bottom end is the R_min of the basic data. With height brackets, one more column on
   * the left (`1,17 < h_CR ≤ 4,63`, one cell per bracket, from the highest to the lowest, like table 51 of the standard) and, inside each one, its
   * radius rows; the height limit is edited in the cell of the bracket of which it is the lower one.
   */
  private projectionsTable(projections: OwnProjections, own: boolean): HTMLElement {
    const byHeight = hasHeightBrackets(projections);
    const tables = radiusTables(projections);
    const radius = () => mathSymbol('R', '', RADIUS_VARIABLE);
    const heightCR = () => mathSymbol('h', 'CR', HEIGHT_VARIABLE);
    const data = resolveData(this.collection, this.index);
    const minimum = data.ok ? num(data.data.Rmin) : '—';
    const domain = projectionHeightDomain(this.gauge);
    const inBracket = (p: Problem, heightBracket: number | undefined) => p.where.heightBracket === heightBracket;
    const limitField = (value: number, action: string, k: number, heightBracket: number | undefined, problem: Problem | undefined, label: string) =>
      el('span', { class: `kh-limit${problem ? ' invalid' : ''}${own ? '' : ' from-reference'}`, title: problem ? t(`gaugesProblems.${problem.code}`, { range: this.domainText() }) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 5, value: num(value), readonly: !own, 'data-action': action, 'data-k': k, ...(heightBracket === undefined ? {} : { 'data-height-bracket': heightBracket }),
          'data-focus': `r:${action}:${heightBracket ?? ''}:${k}`, 'aria-label': label,
        }));
    const radiusLimit = (table: ProjectionTable, heightBracket: number | undefined, k: number) =>
      limitField(table.limits[k]!, 'projection-limit', k, heightBracket, this.problems.find((p) => p.where.radiusLimit === k && inBracket(p, heightBracket)), t('rules.projections.limit', { n: k + 1 }));
    const cell = (table: ProjectionTable, heightBracket: number | undefined, j: number, curve: Curve) => {
      const value = table.rows[j]![curve];
      const problem = this.problems.find((p) => p.where.projection?.row === j && p.where.projection.curve === curve && inBracket(p, heightBracket));
      return el('td', { class: `value${problem ? ' invalid' : ''}${own ? '' : ' from-reference'}`, title: problem ? t(`gaugesProblems.${problem.code}`) : undefined },
        el('input', {
          type: 'text', size: 16, value: typeof value === 'string' ? formulaText(value) : num(value), readonly: !own, 'data-action': 'projection', 'data-row': j, 'data-curve': curve,
          ...(heightBracket === undefined ? {} : { 'data-height-bracket': heightBracket }), 'data-focus': `r:projection:${heightBracket ?? ''}:${j}:${curve}`,
          'aria-label': t('rules.projections.cellValue', { curve: t(`rules.projections.${curve}`), n: j + 1 }),
        }));
    };
    const radiusCondition = (table: ProjectionTable, heightBracket: number | undefined, j: number): (Node | string)[] => {
      const n = table.limits.length;
      const up = j === n ? '∞ ≥ ' : `${num(table.limits[j]!)} > `;
      return [up, radius(), ' ≥ ', j === 0 ? minimum : radiusLimit(table, heightBracket, j - 1)];
    };
    /** The condition of a height bracket: `limit < h_CR ≤ limit` (the limit belongs to the lower one); the bottom and top ends are those of the domain. */
    const heightCondition = (b: number): (Node | string)[] => {
      const limits = (projections as { hcr_limits: number[] }).hcr_limits;
      const n = limits.length;
      const up = b === n ? (domain ? num(domain.max) : '—') : num(limits[b]!);
      if (b === 0) return [`${domain ? num(domain.min) : '—'} ≤ `, heightCR(), ` ≤ ${up}`];
      return [limitField(limits[b - 1]!, 'height-limit', b - 1, undefined, this.problems.find((p) => p.where.heightLimit === b - 1), t('rules.projections.heightLimit', { n: b })), ' < ', heightCR(), ` ≤ ${up}`];
    };
    const body: HTMLElement[] = [];
    [...tables.keys()].reverse().forEach((b) => {
      const table = tables[b]!;
      const heightBracket = byHeight ? b : undefined;
      const n = table.limits.length;
      for (let order = 0; order <= n; order++) {
        const j = n - order;
        const row = el('tr', { ...(heightBracket === undefined ? {} : { 'data-height-bracket': heightBracket }) },
          ...(byHeight && order === 0 ? [el('td', { class: 'kh-condition height-condition', rowspan: n + 1 }, ...heightCondition(b))] : []),
          el('td', { class: 'kh-condition' }, ...radiusCondition(table, heightBracket, j)),
          ...CURVES.map((curve) => cell(table, heightBracket, j, curve)));
        body.push(row);
      }
    });
    const symbol = (curve: Curve) => (curve === 'inside' ? mathSymbol('S', 'R,i', 'S_R,i') : mathSymbol('S', 'R,a', 'S_R,a'));
    return el('div', { class: 'table-frame projections-frame' },
      el('table', { class: 'parameters-table projections-table', 'aria-label': t('rules.projections.table') },
        el('colgroup', {}, ...(byHeight ? [el('col', { style: 'width: 200px' })] : []), el('col', { style: `width: ${byHeight ? 150 : 130}px` }), el('col', {}), el('col', {})),
        el('thead', {}, el('tr', {}, ...(byHeight ? [el('th', {}, t('rules.kh.height'), ' ', heightCR())] : []), el('th', {}, t('rules.projections.radius'), ' ', radius()), ...CURVES.map((curve) => el('th', {}, t(`rules.projections.${curve}`), ' ', symbol(curve))))),
        el('tbody', {}, ...body)));
  }

  // --- Vertical projections ---

  /**
   * The block of the vertical projections: its title with the origin of the formulas (own or reference) and a table
   * with one column per projection of the type (downwards, S_v,u, and upwards, S_v,o) and a row with its formula.
   */
  private verticalsContent(): HTMLElement[] {
    const header = el('div', { class: 'bar-row' }, el('label', { for: 'verticals-origin' }, t('rules.verticals.title')), this.verticalOrigin, this.referredVerticals);
    const resolved = resolveVerticals(this.collection, this.index);
    if (!resolved.ok) return [header, el('p', { class: 'help help-error' }, t('rules.verticals.brokenReference', { gauge: resolved.gauge }))];
    const verticals = this.gauge.rules.vertical_projections;
    const referred = verticals && isVerticalReference(verticals) ? verticals.same_vertical_projections_as : null;
    return [
      header,
      el('div', { class: 'verticals-block' }, this.verticalsTable(resolved.table, referred === null)),
      el('p', { class: 'help' }, referred === null ? t('rules.verticals.help') : t('rules.verticals.referenceOnly', { gauge: referred })),
    ];
  }

  private verticalsTable(table: VerticalProjectionTable, own: boolean): HTMLElement {
    const projections = verticalProjectionsOf(this.gauge.type);
    const symbol = (which: VerticalProjection) => (which === 'lower' ? mathSymbol('S', 'v,u', 'S_v,u') : mathSymbol('S', 'v,o', 'S_v,o'));
    const cell = (which: VerticalProjection) => {
      const value = table[which];
      const problem = this.problems.find((p) => p.where.vertical === which);
      return el('td', { class: `value${problem ? ' invalid' : ''}${own ? '' : ' from-reference'}`, title: problem ? t(`gaugesProblems.${problem.code}`) : undefined },
        el('input', {
          type: 'text', size: 24, value: value === undefined ? '' : typeof value === 'string' ? formulaText(value) : num(value), readonly: !own,
          'data-action': 'vertical', 'data-vertical': which, 'data-focus': `r:vertical:${which}`, 'aria-label': t('rules.verticals.valueOf', { projection: t(`rules.verticals.${which}`) }),
        }));
    };
    return el('div', { class: 'table-frame verticals-frame' },
      el('table', { class: 'parameters-table verticals-table', 'aria-label': t('rules.verticals.table') },
        el('colgroup', {}, ...projections.map(() => el('col', { style: 'width: 280px' }))),
        el('thead', {}, el('tr', {}, ...projections.map((which) => el('th', {}, t(`rules.verticals.${which}`), ' ', symbol(which))))),
        el('tbody', {}, el('tr', {}, ...projections.map(cell)))));
  }

  // --- Events ---

  private onChange(target: HTMLElement): void {
    if (target === this.pantograph) {
      const name = chosenPantograph(this.pantograph.value);
      this.actions.apply((c, i) => choosePantograph(c, i, name));
      return;
    }
    if (target === this.origin) return this.onChooseOrigin(this.origin.value);
    if (target === this.verticalOrigin) return this.onChooseVerticalOrigin(this.verticalOrigin.value);
    if (target === this.referredVerticals) {
      const name = this.referredVerticals.value;
      this.actions.apply((c, i) => useVerticalsOf(c, i, name));
      return;
    }
    if (target === this.projectionOrigin) return this.onChooseProjectionOrigin(this.projectionOrigin.value);
    if (target === this.heightsToggle) {
      const activate = this.heightsToggle.checked;
      this.actions.apply((c, i) => (activate ? activateHeightBrackets(c, i) : deactivateHeightBrackets(c, i)));
      return;
    }
    if (target === this.referredProjections) {
      const name = this.referredProjections.value;
      this.actions.apply((c, i) => useProjectionsOf(c, i, name));
      return;
    }
    if (target === this.referred) {
      const name = this.referred.value;
      this.actions.apply((c, i) => useDataOf(c, i, name));
      return;
    }
    if (!(target instanceof HTMLInputElement)) return;
    const { action } = target.dataset;
    if (action === 'datum') this.onWriteDatum(target, target.dataset.datum as DatumId);
    else if (action === 'kh-limit') this.onWriteLimit(target, Number(target.dataset.k));
    else if (action === 'kh-value') this.onWriteKhValue(target, Number(target.dataset.k));
    else if (action === 'projection-limit') this.onWriteProjectionLimit(target, Number(target.dataset.k), heightBracketOf(target));
    else if (action === 'height-limit') this.onWriteHeightLimit(target, Number(target.dataset.k));
    else if (action === 'vertical') this.onWriteVertical(target, target.dataset.vertical as VerticalProjection);
    else if (action === 'projection') this.onWriteProjection(target, Number(target.dataset.row), target.dataset.curve as Curve, heightBracketOf(target));
  }

  /** «Own values», or «Reference to», which starts with the first gauge that can be referred to. */
  private onChooseOrigin(value: string): void {
    if (value === 'own') this.actions.apply((c, i) => useOwnData(c, i));
    else if (value === 'reference') {
      const first = referableGauges(this.collection, this.index)[0];
      if (first !== undefined) this.actions.apply((c, i) => useDataOf(c, i, first));
    }
  }

  /** «Own values», or «Reference to», which starts with the first gauge that can be referred to. */
  private onChooseVerticalOrigin(value: string): void {
    if (value === 'own') this.actions.apply((c, i) => useOwnVerticals(c, i));
    else if (value === 'reference') {
      const first = gaugesWithReferableVerticals(this.collection, this.index)[0];
      if (first !== undefined) this.actions.apply((c, i) => useVerticalsOf(c, i, first));
    }
  }

  /** «Own values», or «Reference to», which starts with the first gauge that can be referred to. */
  private onChooseProjectionOrigin(value: string): void {
    if (value === 'own') this.actions.apply((c, i) => useOwnProjections(c, i));
    else if (value === 'reference') {
      const first = gaugesWithReferableProjections(this.collection, this.index)[0];
      if (first !== undefined) this.actions.apply((c, i) => useProjectionsOf(c, i, first));
    }
  }

  /** What was written in a field is not valid: it notifies and repaints the panel, with what there was. */
  private readonly invalidValue = (text: string): void => {
    this.actions.notify(text);
    this.actions.repaint();
  };

  private onWriteDatum(field: HTMLInputElement, id: DatumId): void {
    if (field.value.trim() === '' && isOptionalDatum(this.gauge.type, id)) {
      this.actions.apply((c, i) => writeDatum(c, i, id, null)); // an optional datum is removed by leaving it blank
      return;
    }
    const value = id === 's0' ? readValueOf(field, [VARIABLE_KH], this.invalidValue) : readNumberOf(field, this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeDatum(c, i, id, value));
  }

  private onWriteLimit(field: HTMLInputElement, k: number): void {
    const value = readNumberOf(field, this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeKhLimit(c, i, k, value));
  }

  private onWriteKhValue(field: HTMLInputElement, k: number): void {
    const value = readValueOf(field, [HEIGHT_VARIABLE], this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeKhValue(c, i, k, value));
  }

  private onWriteProjectionLimit(field: HTMLInputElement, k: number, heightBracket: number | undefined): void {
    const value = readNumberOf(field, this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeProjectionLimit(c, i, k, value, heightBracket));
  }

  private onWriteHeightLimit(field: HTMLInputElement, k: number): void {
    const value = readNumberOf(field, this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeHeightLimit(c, i, k, value));
  }

  private onWriteVertical(field: HTMLInputElement, which: VerticalProjection): void {
    const value = readValueOf(field, VERTICAL_VARIABLES, this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeVerticalProjection(c, i, which, value));
  }

  private onWriteProjection(field: HTMLInputElement, row: number, curve: Curve, heightBracket: number | undefined): void {
    const value = readValueOf(field, PROJECTION_VARIABLES, this.invalidValue);
    if (value !== null) this.actions.apply((c, i) => writeProjection(c, i, row, curve, value, heightBracket));
  }

  /**
   * Right click on a row of the k_h or lateral projections table (if they are own, not those of a reference): add a bracket at the top or remove the
   * top one, which replaces the + and − buttons that used to be above each table. In projections with height brackets, the menu offers the radius
   * ones of the height bracket of the row and, besides, the height ones.
   */
  private onContextMenu(ev: MouseEvent): void {
    const target = ev.target as HTMLElement;
    const kh = !!target.closest('.kh-table tbody tr');
    const row = target.closest<HTMLElement>('.projections-table tbody tr');
    if (!kh && !row) return;
    const table = kh ? this.gauge.rules.kh : this.gauge.rules.projections;
    if (!table || ('same_projections_as' in table)) return; // no table, or it is a reference and is not edited
    ev.preventDefault();
    const options: { text: string; action: () => void }[] = [];
    if (kh) {
      options.push({ text: t('rules.kh.add'), action: () => this.actions.apply((c, i) => addKhBracket(c, i)) });
      if ('limits' in table && table.limits.length > 1) options.push({ text: t('rules.kh.remove'), action: () => this.actions.apply((c, i) => removeKhBracket(c, i)) });
    } else {
      const heightBracket = row!.dataset.heightBracket === undefined ? undefined : Number(row!.dataset.heightBracket);
      const own = table as OwnProjections;
      const ofRadii = hasHeightBrackets(own) ? own.tables[heightBracket ?? -1] : own;
      const suffix = heightBracket === undefined ? '' : 'AtHeight';
      options.push({ text: t(`rules.projections.add${suffix}`), action: () => this.actions.apply((c, i) => addProjectionRow(c, i, heightBracket)) });
      if (ofRadii && ofRadii.limits.length > 1) options.push({ text: t(`rules.projections.remove${suffix}`), action: () => this.actions.apply((c, i) => removeProjectionRow(c, i, heightBracket)) });
      if (hasHeightBrackets(own)) {
        options.push({ text: t('rules.projections.addHeight'), action: () => this.actions.apply((c, i) => addHeightBracket(c, i)) });
        if (own.hcr_limits.length > 1) options.push({ text: t('rules.projections.removeHeight'), action: () => this.actions.apply((c, i) => removeHeightBracket(c, i)) });
      }
    }
    this.menu.open(ev.clientX, ev.clientY, options);
  }
}
