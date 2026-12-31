// The detail of a vertex of the pantograph gauge, which is pinned when clicking on it (SPEC.md, section 6), with the same content as that of the
// installation gauge: the coordinates, the basic values and the budget of the half width b' and of the height h_eff, with each term and the subtotals.
import { fullNumber } from '../../core/format';
import type { MaxTermKind } from '../../core/quasiStaticEffects/combination';
import type { Side } from '../../core/randomPhenomena/model';
import { totalWidth, type PantographInput, type PantographVertex, type WidthAt } from '../../core/infrastructure/pantograph';
import type { CountedTerm } from '../../core/infrastructure/randomPhenomena';
import { el } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import { metres, note, row, textRow, type Column } from './budget';

export interface PantographDetailData {
  readonly vertex: PantographVertex;
  readonly input: PantographInput;
}

const text = (key: string) => t(`infrastructure.pantographDetail.${key}`);
const num = (value: number) => fullNumber(value, decimalSeparator());
const subscript = (side: Side) => (side === 'inside' ? 'i' : 'a');

/** How each term of the Max of Σ₂ is written. They are symbols of the standard, the same in all the languages. */
const MAX_TERMS: Readonly<Record<MaxTermKind, string>> = {
  inside_excess: 'Σ′₂,i + K·(D − D′₀)',
  second: 'Σ″₂',
  outside_reference: 'Σ′₂,a − K·I′₀',
  outside_deficiency: 'Σ′₂,a + K·(I − I′₀)',
  outside_excess: 'Σ′₂,a + K·(D − D′₀)',
  inside: 'Σ′₂,i',
};

/** The heights at which the random phenomena are calculated, each in its column: h'_u and h'_o, between which the width is interpolated, or that of the vertex. */
type Steps = readonly { column: Column; label: string; at: WidthAt }[];

function stepsOf({ width: { result, verification } }: PantographVertex): Steps {
  if (!verification) return [{ column: 'stepB', label: 'h', at: result }];
  return [{ column: 'stepA', label: 'h′_u', at: verification.lower }, { column: 'stepB', label: 'h′_o', at: verification.upper }];
}

const inSteps = (steps: Steps, value: (w: WidthAt) => string): Partial<Record<Column, string>> => Object.fromEntries(steps.map(({ column, at }) => [column, value(at)]));
const heading = (steps: Steps) => textRow(3, '', Object.fromEntries(steps.map(({ column, label }) => [column, label])), { styleClass: 'p-heading' });

/** k' and the random phenomena of a side of the curve at each height. */
function phenomenaRows({ k, random: { method } }: PantographInput, steps: Steps, of: (w: WidthAt) => readonly CountedTerm[]): HTMLElement[] {
  return [
    ...(method === 'nominal' ? [] : textRow(4, 'k′', inSteps(steps, () => num(k)), { help: text('safety') })),
    ...of(steps[0]!.at).flatMap((x, i) => textRow(4, x.phenomenon, inSteps(steps, (w) => metres(of(w)[i]!.value)), {
      help: `${x.phenomenon === 'T_susp' ? text('suspension') : t(`infrastructure.detail.phenomena.${x.phenomenon}`)}${x.counts ? '' : ` ${t('infrastructure.detail.notCounted')}`}`, ...(x.counts ? {} : { styleClass: 'not-counted' }),
    })),
  ];
}

function separateRows(input: PantographInput, steps: Steps, { side, addends }: WidthAt): HTMLElement[] {
  return [
    ...row(1, `qs′_${subscript(side)}`, addends.quasiStatic, { help: text('addends.quasiStatic') }),
    ...row(1, `${t('infrastructure.breakdown.randomPhenomena')} (Σ_${subscript(side)})`, addends.random),
    ...heading(steps),
    ...textRow(3, `Σ_${subscript(side)}`, inSteps(steps, (w) => metres(w.addends.random))),
    ...phenomenaRows(input, steps, (w) => w.phenomena),
  ];
}

/** The quasi-static and random effects combined: qs' + Σ₂ and, as the steps of Σ₂, each Σ′₂ with its phenomena, K and the terms of the Max, with the largest one marked. */
function combinedRows(input: PantographInput, steps: Steps, { side, addends }: WidthAt): HTMLElement[] {
  const s = subscript(side);
  const { terms } = steps[0]!.at.combination!.result;
  const largest = (w: WidthAt) => Math.max(...w.combination!.result.terms.map((x) => x.value));
  return [
    ...row(1, t('infrastructure.detail.combined'), addends.quasiStatic + addends.random),
    ...row(2, `qs′_${s}`, addends.quasiStatic, { help: text('addends.quasiStatic') }),
    ...row(2, `Σ₂,${s} = Max[${terms.map((_, i) => `(${i + 1})`).join(', ')}] − qs′_${s}`, addends.random),
    ...heading(steps),
    ...(['inside', 'outside'] as const).flatMap((x) => [
      ...textRow(3, `Σ′₂,${subscript(x)}`, inSteps(steps, (w) => metres(w.combination!.primes[x])), { help: text(`sides.${x}`) }),
      ...phenomenaRows(input, steps, (w) => w.combination!.phenomena[x]),
    ]),
    ...textRow(3, 'K', inSteps(steps, (w) => metres(w.combination!.K))),
    ...terms.flatMap(({ kind }, i) => textRow(3, `(${i + 1})`, inSteps(steps, (w) => metres(w.combination!.result.terms[i]!.value)), {
      help: MAX_TERMS[kind], marked: steps.filter(({ at }) => at.combination!.result.terms[i]!.value === largest(at)).map((x) => x.column),
    })),
    ...note(terms.map(({ kind }, i) => `(${i + 1}) ${MAX_TERMS[kind]}`).join('; ')),
    ...note(t('infrastructure.detail.maximum')),
  ];
}

function widthRows({ vertex, input }: PantographDetailData): HTMLElement[] {
  const { result } = vertex.width;
  const a = result.addends;
  const electrical = vertex.kind === 'electrical';
  const steps = stepsOf(vertex);
  return [
    ...row(0, `${text('width')} (b′) · ${text(`sides.${result.side}`)}, ${text(`situations.${result.situation}`)}`, totalWidth(a)),
    ...row(1, text('head'), a.bw + a.horns),
    ...row(2, 'b_w', a.bw, { help: text('addends.bw') }),
    ...(electrical ? row(2, '−c_w', a.horns, { help: text('addends.horns') }) : []),
    ...(electrical ? row(1, 'M_elec', a.clearance, { help: text('addends.clearance') }) : []),
    ...row(1, 'e_p', a.ep, { help: text('addends.ep') }),
    ...row(1, t('infrastructure.breakdown.projection'), a.projection + a.trackGaugeWidening),
    ...row(2, t('infrastructure.detail.projection.geometric'), a.projection, { help: text('addends.projection') }),
    ...row(2, t('infrastructure.detail.projection.trackGaugeWidening'), a.trackGaugeWidening, { help: text('addends.trackGaugeWidening') }),
    ...(result.combination ? combinedRows(input, steps, result) : separateRows(input, steps, result)),
    ...(vertex.width.verification ? note(text('interpolation')) : []),
  ];
}

/** Only at the top of the gauge: the height of the other vertices is not calculated. */
function heightRows({ point, height: a, kind, situation }: PantographVertex): HTMLElement[] {
  if (point.h !== a.total) return [];
  return [
    ...row(0, `${text('height')} (h_eff) · ${text(`situations.${situation}`)}`, a.total),
    ...row(1, 'h_f', a.hf, { help: text('heights.hf') }),
    ...row(1, 'f_s', a.fs, { help: text('heights.fs') }),
    ...row(1, 'f_ws + f_wa', a.fwsFwa, { help: text('heights.fwsFwa') }),
    ...(kind === 'electrical' ? row(1, 'M_elec', a.clearance, { help: text('addends.clearance') }) : []),
  ];
}

function basicValues({ gauge: { data }, L, section }: PantographInput): HTMLElement {
  const values: readonly (readonly [string, number, string])[] = [
    ['h′_u', data.hu, 'hu'], ['h′_o', data.ho, 'ho'], ['s′₀', data.s0, 's0'],
    ['L', L, 'L'], ['h′_c0', data.hc0, 'hc0'], ['D′₀', data.D0, 'D0'],
    ['I′₀', data.I0, 'I0'], ['D', Math.abs(section.cant) / 1000, 'D'], ['I', section.cantDeficiency / 1000, 'I'],
  ];
  return el('div', { class: 'detail-basics' }, ...values.map(([symbol, value, key]) => el('span', { class: 'basic', title: text(`data.${key}`) },
    el('span', { class: 'term' }, symbol), el('span', { class: 'term-value' }, metres(value)))));
}

function coordinates({ reference, point }: PantographVertex): HTMLElement {
  const rows: readonly (readonly [string, string])[] = [
    [t('infrastructure.reference'), `b = ${metres(reference.x)} · h = ${metres(reference.h)}`],
    [t('infrastructure.installation'), `b = ${metres(point.x)} · h = ${metres(point.h)}`],
    ['Δ', `Δb = ${metres(point.x - reference.x)} · Δh = ${metres(point.h - reference.h)}`],
  ];
  return el('div', { class: 'detail-grid' }, ...rows.flatMap(([label, value]) => [el('span', { class: 'term' }, label), el('span', { class: 'term-value' }, value)]));
}

/** The content of the detail, with the function that closes it. */
export function pantographDetail(d: PantographDetailData, close: () => void): HTMLElement[] {
  const { vertex, input } = d;
  const closeText = t('infrastructure.detail.close');
  const button = el('button', { type: 'button', class: 'close-detail', title: closeText, 'aria-label': closeText }, '×');
  button.addEventListener('click', close);
  return [
    el('div', { class: 'detail-header' }, el('strong', {}, `${t('infrastructure.pantograph')} · ${t(`infrastructure.pantographKinds.${vertex.kind}.${vertex.situation}`)} · ${input.gauge.name} (${t(`infrastructure.side.${vertex.point.x > 0 ? 'right' : 'left'}`)})`), button),
    coordinates(vertex),
    el('h3', {}, t('infrastructure.detail.data.title')),
    basicValues(input),
    el('h3', {}, t('infrastructure.detail.budget')),
    el('div', { class: 'detail-budget' }, ...widthRows(d), ...heightRows(vertex)),
  ];
}
