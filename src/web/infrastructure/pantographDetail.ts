// The detail of a vertex of the pantograph gauge, which is pinned when clicking on it (SPEC.md, section 6). It follows the thread of the calculation, like
// that of the installation gauge: the values the formulas use, the cases the governing one was chosen from and, as a budget, the half width b' and the
// height h_eff, each addend with its formula and the steps it comes from. In the width, the steps are the values at h'_u and h'_o, between which it is
// interpolated; in the height, those of the vehicle stopped and running.
import { fullNumber } from '../../core/format';
import { formulaText } from '../../core/formula';
import type { Speed } from '../../core/overhead/model';
import type { MaxTermKind } from '../../core/quasiStaticEffects/combination';
import type { Side } from '../../core/randomPhenomena/model';
import { totalWidth, type PantographInput, type PantographVertex, type WidthAt } from '../../core/infrastructure/pantograph';
import type { CountedTerm } from '../../core/infrastructure/randomPhenomena';
import { el } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import { formula, metres, note, row, textRow, type Column } from './budget';

export interface PantographDetailData {
  readonly vertex: PantographVertex;
  readonly input: PantographInput;
}

const text = (key: string) => t(`infrastructure.pantographDetail.${key}`);
const num = (value: number) => fullNumber(value, decimalSeparator());
const subscript = (side: Side) => (side === 'inside' ? 'i' : 'a');
const flexibility = () => `s′₀/${num(0.4)}`;

/** How each term of the Max of Σ₂ is written. They are symbols of the standard, the same in all the languages. */
const MAX_TERMS: Readonly<Record<MaxTermKind, string>> = {
  inside_excess: 'Σ′₂,i + K·(D − D′₀)',
  second: 'Σ″₂',
  outside_reference: 'Σ′₂,a − K·I′₀',
  outside_deficiency: 'Σ′₂,a + K·(I − I′₀)',
  outside_excess: 'Σ′₂,a + K·(D − D′₀)',
  inside: 'Σ′₂,i',
};

/** The heights at which the width is calculated, each in its column of steps: h'_u and h'_o or, below h'_u, that of the vertex. */
type Steps = readonly { column: Column; label: string; at: WidthAt }[];

function stepsOf({ width: { result, verification } }: PantographVertex): Steps {
  if (!verification) return [{ column: 'stepB', label: 'h', at: result }];
  return [{ column: 'stepA', label: 'h′_u', at: verification.lower }, { column: 'stepB', label: 'h′_o', at: verification.upper }];
}

const inSteps = (steps: Steps, value: (w: WidthAt) => string): Partial<Record<Column, string>> => Object.fromEntries(steps.map(({ column, at }) => [column, value(at)]));

// --- Random phenomena ---

/** The value of the track parameter of a phenomenon, with its unit. */
function parameterOf({ random: c }: PantographInput, phenomenon: CountedTerm['phenomenon'], side: Side): string {
  const values = c.via[side];
  if (phenomenon === 'T_osc') return c.oscillationExpression === 'cant' ? `${num(values.T_osc!)} m` : `${num(values.T_osc_alfa!)}°`;
  if (phenomenon === 'T_voie') return `${num(c.manualTrackDisplacement ?? values.T_voie!)} m`;
  return phenomenon === 'T_charge' ? `${num(values.T_charge!)}°` : `${num(values[phenomenon]!)} m`;
}

/** The formula of each phenomenon; T_voie is added as it is. */
function formulaOf({ random: c }: PantographInput, phenomenon: CountedTerm['phenomenon']): string {
  const angle = `${flexibility()} · tan(${phenomenon}) · (h − h′_c0)`;
  const formulas: Partial<Record<CountedTerm['phenomenon'], string>> = {
    T_osc: c.oscillationExpression === 'cant' ? 's′₀/L · T_osc · (h − h′_c0)' : angle,
    T_D: 'T_D/L · h + s′₀/L · T_D · (h − h′_c0)',
    T_charge: angle,
  };
  return formulas[phenomenon] ?? '';
}

/** k' and the random phenomena of a side of the curve, each with its formula and the value of its track parameter. */
function phenomenaRows(input: PantographInput, steps: Steps, side: Side, of: (w: WidthAt) => readonly CountedTerm[]): HTMLElement[] {
  const rows = of(steps[0]!.at).flatMap((x, i) => [
    ...textRow(3, x.phenomenon, inSteps(steps, (w) => metres(of(w)[i]!.value)), {
      help: `${t(`infrastructure.detail.phenomena.${x.phenomenon}`)}${x.counts ? '' : ` ${t('infrastructure.detail.notCounted')}`}`, ...(x.counts ? {} : { styleClass: 'not-counted' }),
    }),
    ...formula(3, [formulaOf(input, x.phenomenon), `${x.phenomenon} = ${parameterOf(input, x.phenomenon, side)}`].filter((part) => part !== '').join(';  ')),
  ]);
  const { method } = input.random;
  return [...(method === 'nominal' ? [] : textRow(3, 'k′', inSteps(steps, () => num(input.k)), { help: text('safety') })), ...rows];
}

/** How the phenomena are added in the method of the project. */
const sumFormula = ({ random: { method } }: PantographInput) => (method === 'nominal' ? 'Σ Δb' : `k′ · √(Σ Δb²)${method === 'verification' ? `,  ${text('withoutTrack')}` : ''}`);

// --- Quasi-static effect ---

function quasiStaticFormula({ side, cause }: WidthAt): string {
  if (cause === null) return text(`noTilt.${side}`);
  return `s′₀/L · (${cause === 'excess' ? 'D − D′₀' : 'I − I′₀'})>0 · (h − h′_c0)`;
}

function separateRows(input: PantographInput, steps: Steps, result: WidthAt): HTMLElement[] {
  const s = subscript(result.side);
  const { quasiStatic, random } = result.addends;
  return [
    ...textRow(1, `qs′_${s}`, { ...inSteps(steps, (w) => metres(w.addends.quasiStatic)), subtotal: metres(quasiStatic) }, { help: text('addends.quasiStatic') }),
    ...formula(1, quasiStaticFormula(result)),
    ...textRow(1, `Σ_${s}`, { ...inSteps(steps, (w) => metres(w.addends.random)), subtotal: metres(random) }, { help: text('addends.random') }),
    ...formula(1, sumFormula(input)),
    ...phenomenaRows(input, steps, result.side, (w) => w.phenomena),
  ];
}

/** The quasi-static and random effects combined: qs' + Σ₂, and the steps of Σ₂: each Σ′₂ with its phenomena, K and the terms of the Max, with the largest one marked. */
function combinedRows(input: PantographInput, steps: Steps, result: WidthAt): HTMLElement[] {
  const s = subscript(result.side);
  const { quasiStatic, random } = result.addends;
  const { terms } = steps[0]!.at.combination!.result;
  const largest = (w: WidthAt) => Math.max(...w.combination!.result.terms.map((x) => x.value));
  const references = terms.map((_, i) => `(${i + 1})`).join('; ');
  return [
    ...row(1, t('infrastructure.detail.combined'), quasiStatic + random),
    ...textRow(2, `qs′_${s}`, { ...inSteps(steps, (w) => metres(w.addends.quasiStatic)), component: metres(quasiStatic) }, { help: text('addends.quasiStatic') }),
    ...formula(2, quasiStaticFormula(result)),
    ...textRow(2, `Σ₂,${s}`, { ...inSteps(steps, (w) => metres(w.addends.random)), component: metres(random) }, { help: text('addends.random') }),
    ...formula(2, `Max[${references}] − qs′_${s}`),
    ...terms.flatMap(({ kind }, i) => [
      ...textRow(3, `(${i + 1})`, inSteps(steps, (w) => metres(w.combination!.result.terms[i]!.value)), {
        help: MAX_TERMS[kind], marked: steps.filter(({ at }) => at.combination!.result.terms[i]!.value === largest(at)).map((x) => x.column),
      }),
      ...formula(3, MAX_TERMS[kind]),
    ]),
    ...textRow(3, 'K', inSteps(steps, (w) => metres(w.combination!.K))),
    ...formula(3, 's′₀/L · (h − h′_c0)'),
    ...(['inside', 'outside'] as const).flatMap((side) => [
      ...textRow(2, `Σ′₂,${subscript(side)}`, inSteps(steps, (w) => metres(w.combination!.primes[side])), { help: `${text('addends.random')}: ${text(`sides.${side}`)}` }),
      ...formula(2, sumFormula(input)),
      ...phenomenaRows(input, steps, side, (w) => w.combination!.phenomena[side]),
    ]),
  ];
}

// --- Width ---

function widthBudget({ vertex, input }: PantographDetailData): HTMLElement[] {
  const { result, verification } = vertex.width;
  const steps = stepsOf(vertex);
  const a = result.addends;
  const electrical = vertex.kind === 'electrical';
  const { hu, ho } = input.gauge.data;
  return [
    ...textRow(4, '', Object.fromEntries(steps.map(({ column, label }) => [column, label])), { styleClass: 'p-heading' }),
    ...textRow(0, 'b′', { ...inSteps(steps, (w) => metres(totalWidth(w.addends))), total: metres(totalWidth(a)) }, { help: text('width') }),
    ...(verification
      ? [...formula(0, 'b′ = b′_u + (h − h′_u)/(h′_o − h′_u) · (b′_o − b′_u)'), ...formula(0, `(h − h′_u)/(h′_o − h′_u) = ${metres((result.h - hu) / (ho - hu))}`)]
      : formula(0, text('direct'))),
    ...row(1, text('head'), a.bw + a.horns),
    ...row(2, 'b_w', a.bw, { help: text('addends.bw') }),
    ...formula(2, `${text('headWidth')} / 2 = ${num(2 * a.bw)} / 2`),
    ...(electrical && input.cw > 0 ? row(2, '−c_w', a.horns, { help: text('addends.horns') }) : []),
    ...(electrical ? [...row(1, 'M_elec', a.clearance, { help: text('addends.clearance') }), ...formula(1, text(`situations.${result.situation}`))] : []),
    ...textRow(1, 'e_p', { ...inSteps(steps, (w) => metres(w.addends.ep)), subtotal: metres(a.ep) }, { help: text('addends.ep') }),
    ...formula(1, verification ? 'e_pu, e_po' : 'e_pu'),
    ...row(1, t('infrastructure.breakdown.projection'), a.projection + a.trackGaugeWidening),
    ...row(2, 'S′_R', a.projection, { help: text('addends.projection') }),
    ...formula(2, typeof input.gauge.projection === 'string' ? formulaText(input.gauge.projection) : num(input.gauge.projection)),
    ...row(2, 'S′_l', a.trackGaugeWidening, { help: text('addends.trackGaugeWidening') }),
    ...formula(2, `(l − l_nom)/2 = ${num(input.trackGaugeWidening)}/2`),
    ...(result.combination ? combinedRows(input, steps, result) : separateRows(input, steps, result)),
    ...(verification ? note(text('interpolation')) : []),
    ...(result.combination ? note(t('infrastructure.detail.maximum')) : []),
  ];
}

/** The half widths the governing one was chosen from, with it marked. */
function candidateRows({ vertex: { width: { candidates, result } } }: PantographDetailData): HTMLElement[] {
  const straight = new Set(candidates.map((c) => c.side)).size > 1;
  return candidates.flatMap((c) => textRow(1, [...(straight ? [text(`sides.${c.side}`)] : []), text(`situations.${c.situation}`)].join(' · '), { total: metres(totalWidth(c.addends)) },
    { styleClass: c.side === result.side && c.situation === result.situation ? 'governs' : 'candidate' }));
}

// --- Height ---

function heightBudget({ vertex: { height, kind }, input: { uplift } }: PantographDetailData): HTMLElement[] {
  const { v0, vmax } = height.situations;
  const governing = height.situations[height.situation];
  const both = (of: (x: typeof v0) => number) => ({ stepA: metres(of(v0)), stepB: metres(of(vmax)) });
  const at = (position: 'midspan' | 'support') => {
    const value = (speed: Speed) => metres(uplift.line.fs[position][speed]!);
    return textRow(2, text(`positions.${position}`), { stepA: value('v0'), stepB: value('vmax') }, { help: t(`infrastructure.positions.${position}`) });
  };
  const positions = uplift.position === 'worst_case' ? (['midspan', 'support'] as const) : [uplift.position];
  return [
    ...textRow(4, '', { stepA: 'V = 0', stepB: 'V_max' }, { styleClass: 'p-heading' }),
    ...textRow(0, 'h_eff', { ...both((x) => x.total), total: metres(height.total) }, { help: text('height'), marked: [height.situation === 'v0' ? 'stepA' : 'stepB'] }),
    ...formula(0, text('largestSituation')),
    ...row(1, 'h_f', governing.hf, { help: text('heights.hf') }),
    ...textRow(1, 'f_s', { ...both((x) => x.fs), subtotal: metres(governing.fs) }, { help: text('heights.fs') }),
    ...formula(1, `${uplift.line.name}${uplift.position === 'worst_case' ? `, ${text('largestPosition')}` : ''}`),
    ...positions.flatMap(at),
    ...row(1, 'f_ws + f_wa', governing.fwsFwa, { help: text('heights.fwsFwa') }),
    ...(kind === 'electrical' ? textRow(1, 'M_elec', { ...both((x) => x.clearance), subtotal: metres(governing.clearance) }, { help: text('addends.clearance') }) : []),
  ];
}

/** Which height the vertex has: that of the gauge, which is calculated, or one of the reference profile or of the upper-parts gauge. */
function heightContent(d: PantographDetailData): HTMLElement {
  const { vertex: { point, height }, input: { gauge: { data } } } = d;
  if (point.h === height.total) return el('div', { class: 'detail-budget' }, ...heightBudget(d));
  const origin = point.h === data.hu ? 'hu' : point.h === data.ho ? 'ho' : 'bottom';
  return el('p', { class: 'help' }, `h = ${metres(point.h)}: ${text(`origins.${origin}`)}`);
}

// --- Detail ---

/** The values the formulas use. D and I are those of the governing situation: stopped there is no cant deficiency, and running, no excess. */
function basicValues({ vertex: { width: { result } }, input }: PantographDetailData): HTMLElement {
  const { data } = input.gauge;
  const stopped = result.situation === 'v0';
  const { horizontalRadius: R, cant, cantDeficiency } = input.section;
  const values: readonly (readonly [string, string, string])[] = [
    ['h', metres(result.h), 'h'], ['h′_u', metres(data.hu), 'hu'], ['h′_o', metres(data.ho), 'ho'],
    ['s′₀', metres(data.s0), 's0'], ['L', metres(input.L), 'L'], ['h′_c0', metres(data.hc0), 'hc0'],
    ['D′₀', metres(data.D0), 'D0'], ['I′₀', metres(data.I0), 'I0'], ['R', Number.isFinite(R) ? num(R) : '∞', 'R'],
    ['D', metres(stopped ? Math.abs(cant) / 1000 : 0), 'D'], ['I', metres(stopped ? 0 : cantDeficiency / 1000), 'I'],
  ];
  return el('div', { class: 'detail-basics' }, ...values.map(([symbol, value, key]) => el('span', { class: 'basic', title: text(`data.${key}`) },
    el('span', { class: 'term' }, symbol), el('span', { class: 'term-value' }, value))));
}

function coordinates({ reference, point }: PantographVertex): HTMLElement {
  const rows: readonly (readonly [string, string])[] = [
    [t('infrastructure.reference'), `b = ${metres(reference.x)} · h = ${metres(reference.h)}`],
    [t('infrastructure.installation'), `b = ${metres(point.x)} · h = ${metres(point.h)}`],
  ];
  return el('div', { class: 'detail-grid' }, ...rows.flatMap(([label, value]) => [el('span', { class: 'term' }, label), el('span', { class: 'term-value' }, value)]));
}

/** The content of the detail, with the function that closes it. */
export function pantographDetail(d: PantographDetailData, close: () => void): HTMLElement[] {
  const { vertex, input } = d;
  const { result } = vertex.width;
  const closeText = t('infrastructure.detail.close');
  const button = el('button', { type: 'button', class: 'close-detail', title: closeText, 'aria-label': closeText }, '×');
  button.addEventListener('click', close);
  return [
    el('div', { class: 'detail-header' }, el('strong', {}, `${t(`infrastructure.pantographKinds.${vertex.kind}`)} · ${input.gauge.name} (${t(`infrastructure.side.${vertex.point.x > 0 ? 'right' : 'left'}`)})`), button),
    coordinates(vertex),
    el('h3', {}, text('cases')),
    el('div', { class: 'detail-budget' }, ...candidateRows(d)),
    el('h3', {}, `${text('width')} · ${text(`sides.${result.side}`)}, ${text(`situations.${result.situation}`)}`),
    basicValues(d),
    el('p', { class: 'help' }, text(`causes.${result.situation}`)),
    el('div', { class: 'detail-budget' }, ...widthBudget(d)),
    el('h3', {}, text('height')),
    heightContent(d),
  ];
}
