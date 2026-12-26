// The tables of the data of a country (SPEC.md, section 6): its types of overhead contact line, the pantograph heads and the electrical
// clearances. They only paint: each field carries in `data-focus` the identifier of its cell, with which the editor knows what was written.
import { numberWithMinDecimals } from '../../core/format';
import { availableSystems } from '../../core/overhead/edit';
import {
  CLEARANCE_SITUATIONS, defaultClearance, defaultLine, halfWidth, POSITIONS, SPEEDS, upliftOf, VALUE_IDS, valueOf,
  type ClearanceSituation, type CountryData, type ElectrificationSystem, type Metres, type Speed, type ValueId,
} from '../../core/overhead/model';
import { clearanceCell, headCell, lineCell, WIRE_HEIGHT_CELL, type Problem } from '../../core/overhead/validation';
import { el } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import { mathSymbol } from '../trackParameters/symbol';
import { spanSketch } from './sketch';

const LINE_COLUMNS = [78, 150, 130, 130, 130, 130, 100] as const;
const CLEARANCE_COLUMNS = [78, 200, 130, 130] as const;

/** Minimum decimals of the values, in metres: 0,07 is seen as «0,070», and 0,0125 keeps all its own. */
const DECIMALS = 3;
const metres = (value: Metres) => numberWithMinDecimals(value, DECIMALS, decimalSeparator());

const stopped = () => [mathSymbol('V', '', 'V'), ' = 0'];
const columns = (widths: readonly number[]) => el('colgroup', {}, ...widths.map((width) => el('col', { style: `width: ${width}px` })));

/** The attributes of a cell: marked, and with the reason, if it has a problem. */
function cellAttributes(problems: readonly Problem[], cell: string, styleClass: string, title?: string): { class: string; title: string | undefined } {
  const problem = problems.find((p) => p.cell === cell);
  return { class: `${styleClass}${problem ? ' invalid' : ''}`, title: problem ? t(`overheadProblems.${problem.code}`) : title };
}

const numberField = (cell: string, value: Metres, label: string) =>
  el('input', { type: 'text', inputmode: 'decimal', size: 6, value: metres(value), 'data-focus': cell, 'aria-label': label });

/** The radio button that chooses a row as the one new projects start with. */
const defaultCell = (group: string, cell: string, checked: boolean, label: string) =>
  el('td', { class: 'default-cell' }, el('input', { type: 'radio', name: group, checked, 'data-focus': cell, 'aria-label': `${t('overhead.default')}: ${label}` }));

// --- Contact wire ---

/** The height of the contact wire the sections start with: a field with its label. */
export function wireHeightField({ default_contact_wire_height: height }: CountryData, problems: readonly Problem[]): HTMLElement {
  const label = t('overhead.wireHeight');
  return el('label', cellAttributes(problems, WIRE_HEIGHT_CELL, 'wire-height', t('overhead.wireHeightHelp')), label, numberField(WIRE_HEIGHT_CELL, height, label), 'm');
}

// --- Types of overhead contact line ---

function speedHeader(speed: Speed): HTMLElement {
  const cant = speed === 'vmax' ? 'I' : 'D';
  return el('th', { title: t(`overhead.speedHelp.${speed}`) }, ...(speed === 'vmax' ? [mathSymbol('V', 'max', 'V_max')] : stopped()), ` (${t('overhead.with')} `, mathSymbol(cant, '', cant), ')');
}

function valueLabel(id: ValueId): string {
  if (id === 'fws_fwa') return 'f_ws + f_wa';
  const [position, speed] = upliftOf(id);
  return `f_s, ${t(`overhead.positions.${position}`)}, ${t(`overhead.speedHelp.${speed}`)}`;
}

export function linesTable(data: CountryData, problems: readonly Problem[]): HTMLElement {
  const { overhead_lines: lines } = data;
  const byDefault = defaultLine(data);
  const rows = lines.map((line, i) => el('tr', { 'data-line': i },
    defaultCell('default-line', lineCell(i, 'default'), line === byDefault, line.name),
    el('td', cellAttributes(problems, lineCell(i, 'name'), 'value text-cell'), el('input', { type: 'text', value: line.name, 'data-focus': lineCell(i, 'name'), 'aria-label': t('overhead.name') })),
    ...VALUE_IDS.map((id) => el('td', cellAttributes(problems, lineCell(i, id), 'value'), numberField(lineCell(i, id), valueOf(line, id), `${line.name}: ${valueLabel(id)}`)))));
  return el('div', { class: 'table-frame' },
    el('table', { class: 'parameters-table overhead-table lines-table', 'aria-label': t('overhead.table') },
      columns(LINE_COLUMNS),
      el('thead', {},
        el('tr', {},
          el('th', { rowspan: 2, title: t('overhead.defaultHelp') }, t('overhead.default')),
          el('th', { rowspan: 2 }, t('overhead.name')),
          ...POSITIONS.map((position) => el('th', { colspan: 2, title: t(`overhead.positionHelp.${position}`) },
            el('div', { class: 'with-sketch' }, el('span', {}, mathSymbol('f', 's', 'f_s'), ` ${t(`overhead.uplift.${position}`)} [m]`), spanSketch(position)))),
          el('th', { rowspan: 2, title: t('overhead.fwsFwaHelp') }, mathSymbol('f', 'ws', 'f_ws'), ' + ', mathSymbol('f', 'wa', 'f_wa'), el('div', {}, '[m]'))),
        el('tr', {}, ...POSITIONS.flatMap(() => SPEEDS.map(speedHeader)))),
      el('tbody', {}, ...rows)));
}

// --- Pantograph heads ---

/**
 * A column per pantograph head, from left to right, with its width and, below, its c_w. The names of the two rows go at the left and the button that adds
 * a head at the right: if the columns do not fit, they scroll and both stay in view.
 */
export function headsTable({ pantograph_heads: heads }: CountryData, problems: readonly Problem[], addButton: HTMLElement): HTMLElement {
  const columns = heads.map(({ width, insulated_horn_width: horn }, i) => {
    const cell = (which: 'width' | 'horn', value: Metres, label: string, help?: string) =>
      el('div', cellAttributes(problems, headCell(i, which), 'head-cell', help), numberField(headCell(i, which), value, `${label} ${i + 1}`));
    return el('div', { class: 'head-column', 'data-head': i },
      cell('width', width, t('overhead.headWidth'), width === null ? undefined : `b_w = ${metres(halfWidth(width))} m`),
      cell('horn', horn, 'c_w', t('overhead.hornHelp')));
  });
  return el('div', { class: 'heads-row' },
    heads.length > 0 && el('div', { class: 'heads-frame' },
      el('div', { class: 'head-names' }, el('div', {}, t('overhead.headWidth')), el('div', { title: t('overhead.hornHelp') }, mathSymbol('c', 'w', 'c_w'))),
      el('div', { class: 'head-columns' }, ...columns)),
    addButton);
}

// --- Electrical clearances ---

const clearanceHeader = (situation: ClearanceSituation) =>
  el('th', { title: t(`overhead.clearanceHelp.${situation}`) }, mathSymbol('M', 'elec', 'M_elec'), ' (', ...(situation === 'v0' ? stopped() : [mathSymbol('V', '', 'V'), ' ≠ 0']), ') [m]');

function systemSelector(cell: string, systems: readonly ElectrificationSystem[], chosen: ElectrificationSystem): HTMLElement {
  const selector = el('select', { 'data-focus': cell, 'aria-label': t('overhead.system') }, ...systems.map((system) => el('option', { value: system }, t(`overhead.systems.${system}`))));
  selector.value = chosen;
  return selector;
}

export function clearancesTable(data: CountryData, problems: readonly Problem[]): HTMLElement {
  const { electrical_clearances: clearances } = data;
  const byDefault = defaultClearance(data);
  const rows = clearances.map((x, i) => {
    const systems = availableSystems(clearances, i);
    const name = t(`overhead.systems.${x.system}`);
    return el('tr', { 'data-clearance': i },
      defaultCell('default-system', clearanceCell(i, 'default'), x === byDefault, name),
      // a file can bring a system twice: then its own is not among the available ones, but it is shown
      el('td', cellAttributes(problems, clearanceCell(i, 'system'), 'value'), systemSelector(clearanceCell(i, 'system'), systems.includes(x.system) ? systems : [x.system, ...systems], x.system)),
      ...CLEARANCE_SITUATIONS.map((situation) => el('td', cellAttributes(problems, clearanceCell(i, situation), 'value'), numberField(clearanceCell(i, situation), x[situation], `${name}: M_elec, ${t(`overhead.clearanceHelp.${situation}`)}`))));
  });
  return el('div', { class: 'table-frame clearances-frame' },
    el('table', { class: 'parameters-table overhead-table', 'aria-label': t('overhead.clearances') },
      columns(CLEARANCE_COLUMNS),
      el('thead', {}, el('tr', {}, el('th', { title: t('overhead.defaultHelp') }, t('overhead.default')), el('th', {}, t('overhead.system')), ...CLEARANCE_SITUATIONS.map(clearanceHeader))),
      el('tbody', {}, ...rows)));
}
