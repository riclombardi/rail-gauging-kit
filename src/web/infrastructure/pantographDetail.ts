// The detail of a vertex of the pantograph gauge, which is pinned when clicking on it (SPEC.md, section 6): the addends of its half width b', in a column
// for each height at which it is calculated (h'_u and h'_o, and then the interpolated one), and those of the height h_eff of the gauge.
import { formatNumber, fullNumber } from '../../core/format';
import { totalWidth, type PantographVertex, type WidthAddends, type WidthAt } from '../../core/infrastructure/pantograph';
import type { RandomConfiguration } from '../../core/infrastructure/randomPhenomena';
import { el } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';

export interface PantographDetailData {
  readonly vertex: PantographVertex;
  /** The name of the pantograph gauge. */
  readonly gauge: string;
  /** k', the safety coefficient, and the method, which may not use it. */
  readonly k: number;
  readonly method: RandomConfiguration['method'];
  readonly insulated: boolean;
}

const m = (value: number) => formatNumber(value, 4, decimalSeparator());
const text = (key: string) => t(`infrastructure.pantographDetail.${key}`);

/** The addends of the width in the order of the formulas, with their symbol. */
const ADDENDS: readonly { key: keyof WidthAddends; symbol: string }[] = [
  { key: 'bw', symbol: 'b_w' },
  { key: 'horns', symbol: '−c_w' },
  { key: 'clearance', symbol: 'M_elec' },
  { key: 'ep', symbol: 'e_p' },
  { key: 'projection', symbol: 'S′_R' },
  { key: 'trackGaugeWidening', symbol: 'S′_l' },
  { key: 'quasiStatic', symbol: 'qs′' },
  { key: 'random', symbol: 'Σ_j' },
];

type Cell = string;

function table(header: readonly Cell[], rows: readonly { label: string; help?: string; values: readonly Cell[]; styleClass?: string }[]): HTMLElement {
  return el('table', { class: 'pantograph-budget' },
    header.length === 0 ? null : el('thead', {}, el('tr', {}, el('th', {}), ...header.map((h) => el('th', {}, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', { class: r.styleClass }, el('th', { scope: 'row', title: r.help }, r.label), ...r.values.map((v) => el('td', {}, v))))));
}

function widthTable({ vertex: { kind, width }, k, method, insulated }: PantographDetailData): HTMLElement {
  const { result, verification } = width;
  const calculated: readonly WidthAt[] = verification ? [verification.lower, verification.upper] : [result];
  const all: readonly WidthAt[] = verification ? [...calculated, result] : calculated;
  const ofKind = ADDENDS.filter(({ key }) => kind === 'electrical' || (key !== 'clearance' && key !== 'horns')).filter(({ key }) => key !== 'horns' || insulated);
  // the phenomena are those of the heights at which Σ is calculated: the interpolated height has none of its own
  const phenomena = calculated[0]!.phenomena.map((x, i) => ({
    label: x.phenomenon, help: `${t(`infrastructure.detail.phenomena.${x.phenomenon}`)}${x.counts ? '' : ` ${t('infrastructure.detail.notCounted')}`}`,
    values: [...calculated.map((w) => m(w.phenomena[i]!.value)), ...(verification ? [''] : [])], styleClass: `step${x.counts ? '' : ' not-counted'}`,
  }));
  return table(
    verification ? [`h′_u = ${m(verification.lower.h)}`, `h′_o = ${m(verification.upper.h)}`, `h = ${m(result.h)}`] : [`h = ${m(result.h)}`],
    [
      { label: 'b′', help: text('width'), values: all.map((w) => m(totalWidth(w.addends))), styleClass: 'total' },
      ...ofKind.map(({ key, symbol }) => ({ label: symbol, help: text(`addends.${key}`), values: all.map((w) => m(w.addends[key])) })),
      ...(method === 'nominal' ? [] : [{ label: 'k′', help: text('safety'), values: [...calculated.map(() => fullNumber(k, decimalSeparator())), ...(verification ? [''] : [])], styleClass: 'step' }]),
      ...phenomena,
    ]);
}

function heightTable({ vertex: { height, kind } }: PantographDetailData): HTMLElement {
  return table([], [
    { label: 'h_eff', help: text('height'), values: [m(height.total)], styleClass: 'total' },
    { label: 'h_f', help: text('heights.hf'), values: [m(height.hf)] },
    { label: 'f_s', help: text('heights.fs'), values: [m(height.fs)] },
    { label: 'f_ws + f_wa', help: text('heights.fwsFwa'), values: [m(height.fwsFwa)] },
    ...(kind === 'electrical' ? [{ label: 'M_elec', help: text('addends.clearance'), values: [m(height.clearance)] }] : []),
  ]);
}

/** The content of the detail, with the function that closes it. */
export function pantographDetail(d: PantographDetailData, close: () => void): HTMLElement[] {
  const { vertex } = d;
  const { result } = vertex.width;
  const closeText = t('infrastructure.detail.close');
  const button = el('button', { type: 'button', class: 'close-detail', title: closeText, 'aria-label': closeText }, '×');
  button.addEventListener('click', close);
  const governs = (parts: readonly string[]) => el('p', { class: 'help' }, `${text('governs')} ${parts.join(', ')}.`);
  return [
    el('div', { class: 'detail-header' }, el('strong', {}, `${t(`infrastructure.pantographKinds.${vertex.kind}`)} · ${d.gauge} (${t(`infrastructure.side.${vertex.point.x > 0 ? 'right' : 'left'}`)})`), button),
    el('h3', {}, text('width')),
    widthTable(d),
    governs([text(`sides.${result.side}`), text(`situations.${result.situation}`)]),
    el('h3', {}, text('height')),
    heightTable(d),
    governs([text(`situations.${vertex.height.situation}`)]),
  ];
}
