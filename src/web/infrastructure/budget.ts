// The breakdown of a calculated vertex as a budget (SPEC.md, section 6), common to the installation gauge and the pantograph gauge. Each indentation level
// has its own column: the values of a level add up to the one above, so that the subtotals give the total. The two innermost columns, the steps, are for
// what a value is calculated from. It only creates elements: they go in a `detail-budget` grid.
import { formatNumber } from '../../core/format';
import { el } from '../dom';
import { decimalSeparator } from '../i18n/i18n';

const COLUMNS = ['stepA', 'stepB', 'component', 'subtotal', 'total'] as const;
export type Column = (typeof COLUMNS)[number];
export type Level = 0 | 1 | 2 | 3 | 4;

export interface RowOptions {
  /** What is read on hovering over the label; without it, the label itself, which may not fit. */
  readonly help?: string;
  readonly styleClass?: string;
  /** The values that are marked: those that govern a maximum. */
  readonly marked?: readonly Column[];
}

/** A value in metres, with the decimals of the detail. */
export const metres = (value: number): string => formatNumber(value, 4, decimalSeparator());

export function textRow(level: Level, label: string, values: Partial<Record<Column, string>>, options: RowOptions = {}): HTMLElement[] {
  const styleClass = `p-level-${level} ${options.styleClass ?? ''}`.trim();
  // the label also takes the empty columns before the first value
  const first = COLUMNS.findIndex((c) => values[c] !== undefined);
  const taken = first < 0 ? COLUMNS.length : first;
  const ofValue = (c: Column) => (values[c] === undefined ? 'p-value' : `p-value ${styleClass}${c === 'stepA' || c === 'stepB' ? ' p-step' : ''}${options.marked?.includes(c) ? ' governs' : ''}`);
  return [
    el('span', { class: `p-label p-span-${taken + 1} ${styleClass}`, title: options.help ?? label }, label),
    ...COLUMNS.slice(taken).map((c) => el('span', { class: ofValue(c) }, values[c] ?? '')),
  ];
}

const COLUMN_OF_LEVEL = ['total', 'subtotal', 'component'] as const satisfies readonly Column[];

/** A row of the first levels, with its value in the column of its level. */
export const row = (level: 0 | 1 | 2, label: string, value: number, options: RowOptions = {}): HTMLElement[] => textRow(level, label, { [COLUMN_OF_LEVEL[level]]: metres(value) }, options);

export const note = (text: string): HTMLElement[] => [el('span', { class: 'p-note' }, text)];

/** The formula of the row above, across the whole width, with the indentation of its level. */
export const formula = (level: Level, text: string): HTMLElement[] => [el('span', { class: `p-formula p-formula-${level}` }, text)];
