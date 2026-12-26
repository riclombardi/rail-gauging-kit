// Panel of a pantograph gauge (SPEC.md, section 6): the table of its data, as in the standard, and its lateral projection, with the note about the
// projection due to track gauge widening. Like the rules panel, it knows nothing about files or history: each gesture calls a core edit through
// `RulesActions`, and the editor repaints it with the new collection.
import { fullNumber } from '../../core/format';
import { formulaText } from '../../core/formula';
import type { GaugeCollection, PantographDatumId, PantographGauge } from '../../core/gauges/model';
import { PANTOGRAPH_DATA_CATALOG, PANTOGRAPH_PROJECTION_VARIABLES, type PantographDatumDefinition } from '../../core/gauges/pantograph';
import { writePantographDatum, writePantographProjection } from '../../core/gauges/pantographEdit';
import type { Problem } from '../../core/gauges/validation';
import { el, clear } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import { mathSymbol, primedSymbol, trackGaugeWideningFormula } from '../trackParameters/symbol';
import { readNumberOf, readValueOf } from './fields';
import type { RulesActions } from './rules';

const num = (value: number) => fullNumber(value, decimalSeparator());

const symbolOf = ({ id, symbol }: PantographDatumDefinition) => (symbol.primed ? primedSymbol : mathSymbol)(symbol.base, symbol.subscript, id);

export class PantographPanel {
  readonly element = el('section', { class: 'rules', 'aria-label': t('pantograph.title') });

  constructor(private readonly actions: RulesActions) {
    this.element.addEventListener('change', (ev) => this.onChange(ev.target as HTMLElement));
  }

  /** Paints pantograph gauge `k`, with the problems of the collection to mark the cells that are not valid. */
  paint(c: GaugeCollection, k: number, problems: readonly Problem[]): void {
    const own = problems.filter((p) => p.where.pantograph === k);
    const pantograph = c.pantographs[k]!;
    clear(this.element);
    this.element.append(
      el('h2', {}, t('pantograph.data')),
      this.dataTable(pantograph, own),
      el('h2', {}, t('rules.projections.title')),
      el('div', { class: 'projections-block' },
        this.projectionTable(pantograph, own),
        el('p', { class: 'projections-note' }, t('rules.projections.trackGaugeWidening'), trackGaugeWideningFormula(true))),
    );
  }

  private dataTable({ data }: PantographGauge, problems: readonly Problem[]): HTMLElement {
    const header = PANTOGRAPH_DATA_CATALOG.map((d) => el('th', {}, symbolOf(d), el('div', { class: 'datum-unit' }, d.unit === null ? '' : t(`rules.units.${d.unit}`))));
    const cells = PANTOGRAPH_DATA_CATALOG.map(({ id }) => {
      const problem = problems.find((p) => p.where.pantographDatum === id);
      return el('td', { class: `value${problem ? ' invalid' : ''}`, title: problem ? t(`gaugesProblems.${problem.code}`) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 6, value: num(data[id]), 'data-action': 'pantograph-datum', 'data-datum': id, 'data-focus': `p:datum:${id}`,
          'aria-label': t('rules.valueOf', { datum: id }),
        }));
    });
    return el('div', { class: 'table-frame data-frame' },
      el('table', { class: 'parameters-table data-table', 'aria-label': t('pantograph.data') },
        el('thead', {}, el('tr', {}, ...header)),
        el('tbody', {}, el('tr', {}, ...cells))));
  }

  /** A single formula: the projection of the pantograph is the same on both sides of the curve and for any radius. */
  private projectionTable({ projection }: PantographGauge, problems: readonly Problem[]): HTMLElement {
    const problem = problems.find((p) => p.code === 'pantograph_projection_invalid' || p.code === 'pantograph_projection_unwritten');
    return el('div', { class: 'table-frame verticals-frame' },
      el('table', { class: 'parameters-table verticals-table', 'aria-label': t('rules.projections.table') },
        el('colgroup', {}, el('col', { style: 'width: 280px' })),
        el('thead', {}, el('tr', {}, el('th', {}, t('pantograph.projection'), ' ', primedSymbol('S', 'R', 'S_R')))),
        el('tbody', {}, el('tr', {},
          el('td', { class: `value${problem ? ' invalid' : ''}`, title: problem ? t(`gaugesProblems.${problem.code}`) : undefined },
            el('input', {
              type: 'text', size: 24, value: typeof projection === 'string' ? formulaText(projection) : num(projection), 'data-action': 'pantograph-projection',
              'data-focus': 'p:projection', 'aria-label': t('pantograph.projection'),
            }))))));
  }

  private onChange(target: HTMLElement): void {
    if (!(target instanceof HTMLInputElement)) return;
    if (target.dataset.action === 'pantograph-datum') this.onWriteDatum(target, target.dataset.datum as PantographDatumId);
    else if (target.dataset.action === 'pantograph-projection') this.onWriteProjection(target);
  }

  /** What was written is not valid: it notifies and repaints the panel, with what there was. */
  private readonly invalidValue = (text: string): void => {
    this.actions.notify(text);
    this.actions.repaint();
  };

  private onWriteDatum(field: HTMLInputElement, id: PantographDatumId): void {
    const value = readNumberOf(field, this.invalidValue);
    if (value !== null) this.actions.apply((c, k) => writePantographDatum(c, k, id, value));
  }

  private onWriteProjection(field: HTMLInputElement): void {
    const value = readValueOf(field, PANTOGRAPH_PROJECTION_VARIABLES, this.invalidValue);
    if (value !== null) this.actions.apply((c, k) => writePantographProjection(c, k, value));
  }
}
