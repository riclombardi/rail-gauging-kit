// Window that opens when a project carries track parameters with the name of a group of the collection but other values: it shows the differences and
// asks which ones to use.
import { fullNumber } from '../../core/format';
import { definitionOf } from '../../core/trackParameters/catalog';
import type { GroupDifference, SpeedRange } from '../../core/trackParameters/compare';
import { el } from '../dom';
import { decimalSeparator, t } from '../i18n/i18n';
import type { AddResult } from '../trackParameters/addGroup';
import { symbolOf } from '../trackParameters/symbol';

/** Those of the project, with another name (and, if they were added to the collection, how it went), or those of the collection. */
export type ConflictChoice = { use: 'project'; name: string; added: (AddResult & { ok: true }) | null } | { use: 'collection' };

export interface Conflict {
  /** The name both groups have. */
  name: string;
  /** `first`, the project; `second`, the collection. */
  differences: readonly GroupDifference[];
  suggestedName: string;
  /** Why a name cannot be used, or null if it can. */
  nameProblem(name: string): string | null;
  /** Will adding the group to the collection switch on the experimental mode? */
  switchesMode: boolean;
  add(name: string): Promise<AddResult>;
}

const num = (value: number) => fullNumber(value, decimalSeparator());
const oneLine = (text: string) => text.replace('\n', ' ');

function speedText(s: SpeedRange): string {
  if (s.from !== null && s.from === s.to) return `V = ${num(s.from)} km/h`;
  const from = s.from === null ? '' : `${num(s.from)} ${s.fromIncluded ? '≤' : '<'} `;
  const to = s.to === null ? '' : ` ${s.toIncluded ? '≤' : '<'} ${num(s.to)}`;
  return `${from}V${to} km/h`;
}

/** The symbol of what differs, where it does and the unit of its values. */
function describe(d: GroupDifference): { symbol: Node | string; where: string; unit: string } {
  if (d.kind === 'pantograph_k') return { symbol: "k'", where: t('safety.pantographK.description'), unit: '' };
  if (d.kind === 'K') return { symbol: 'K', where: `${t(`safety.k.directions.${d.direction}`)} · ${oneLine(t(`safety.k.points.${d.point}`))}`, unit: '' };
  const where = [
    ...(d.trackTypes ? [d.trackTypes.map((x) => oneLine(t(`criteria.values.${x}`))).join(', ')] : []),
    ...(d.side ? [t(`criteria.values.${d.side}`)] : []),
    ...(d.speed ? [speedText(d.speed)] : []),
  ];
  const unit = definitionOf(d.parameter)?.unit;
  return { symbol: symbolOf(d.parameter), where: where.join(' · ') || t('infrastructure.conflict.everywhere'), unit: unit ? ` ${t(`trackParameters.units.${unit}`).replace(/[[\]]/g, '')}` : '' };
}

function differencesTable(differences: readonly GroupDifference[]): HTMLElement {
  const header = ['parameter', 'where', 'project', 'collection'].map((k) => el('th', { scope: 'col' }, t(`infrastructure.conflict.${k}`)));
  const rows = differences.map((d) => {
    const { symbol, where, unit } = describe(d);
    const value = (x: number | null) => el('td', { class: 'value' }, x === null ? '—' : `${num(x)}${unit}`);
    return el('tr', {}, el('td', {}, symbol), el('td', {}, where), value(d.first), value(d.second));
  });
  return el('div', { class: 'conflict-differences', tabindex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...header)), el('tbody', {}, ...rows)));
}

/** null if the user cancels: the project is not opened. */
export function askConflict(c: Conflict): Promise<ConflictChoice | null> {
  return new Promise((resolve) => {
    let choice: ConflictChoice | null = null;
    const name = el('input', { type: 'text', id: 'conflict-name', autocomplete: 'off' });
    name.value = c.suggestedName;
    const problem = el('p', { class: 'warning', role: 'alert' });
    const finish = (chosen: ConflictChoice | null) => {
      choice = chosen;
      dialog.close();
    };
    /** Runs `use` with the written name, if it can be used. */
    const withName = (use: (written: string) => void) => {
      const written = name.value.trim();
      problem.textContent = c.nameProblem(written) ?? '';
      if (problem.textContent === '') use(written);
      else name.focus();
    };
    const button = (key: string, onClick: () => void, className?: string) => {
      const b = el('button', { type: 'button', class: className, 'data-choice': key }, t(`infrastructure.conflict.${key}`));
      b.addEventListener('click', onClick);
      return b;
    };
    const buttons = el('div', { class: 'stacked-buttons' },
      button('rename', () => withName((written) => finish({ use: 'project', name: written, added: null })), 'main'),
      button('renameAndAdd', () => withName((written) => void add(written))),
      button('useCollection', () => finish({ use: 'collection' })),
      button('cancel', () => finish(null)));
    const dialog = el('dialog', { class: 'question conflict', 'aria-labelledby': 'conflict-title' },
      el('h2', { id: 'conflict-title' }, t('infrastructure.conflict.title')),
      el('p', {}, t('infrastructure.conflict.text', { group: c.name })),
      differencesTable(c.differences),
      el('div', { class: 'conflict-name' }, el('label', { for: 'conflict-name' }, t('infrastructure.conflict.newName')), name),
      problem,
      buttons,
      c.switchesMode && el('p', { class: 'help' }, t('infrastructure.conflict.switchesMode')));

    async function add(written: string): Promise<void> {
      const all = [...buttons.querySelectorAll('button')];
      for (const b of all) b.disabled = true;
      const added = await c.add(written);
      for (const b of all) b.disabled = false;
      if (added.ok) finish({ use: 'project', name: written, added });
      else problem.textContent = added.message;
    }

    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(choice);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
