// The box of the pantograph gauge in the infrastructure section (SPEC.md, section 6), under that of the project: a row with what all the sections share,
// another with the data of the section in view and what is missing or unusual. The dropdowns offer the data of the open overhead library and, first, the copy the project carries if the library does
// not have it the same. They only paint and call the edits of the core through `apply`.
import { fullNumber, numberWithMinDecimals, readNumber } from '../../core/format';
import {
  changeInsulatedHorns, changeOverheadPosition, chooseElectricalClearance, chooseOverheadLine, choosePantographCountry, choosePantographHead, writeContactWireHeight,
} from '../../core/infrastructure/edit';
import { OVERHEAD_POSITIONS, type InfrastructureProject, type OverheadPosition } from '../../core/infrastructure/model';
import type { PantographMissing, PantographWarning } from '../../core/infrastructure/pantograph';
import { countryData, type CountryData, type OverheadCollection, type PantographHead } from '../../core/overhead/model';
import { clear, el } from '../dom';
import { currentLanguage, decimalSeparator, t } from '../i18n/i18n';

export interface PantographActions {
  apply(change: (p: InfrastructureProject) => InfrastructureProject): void;
  notify(text: string): void;
  overhead(): OverheadCollection;
  /** The position of the section in view. */
  section(): number;
}

/** Values of the options that are not a position in a list of the library. */
const NONE = '';
const OWN = 'own';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const metres = (value: number) => numberWithMinDecimals(value, 3, decimalSeparator());

/** The data a list starts with if its country is not in the library. */
const NOTHING: Omit<CountryData, 'country'> = { overhead_lines: [], pantograph_heads: [], electrical_clearances: [] };

export class PantographControls {
  private readonly country = this.selector('country');
  private readonly width = this.selector('headWidth');
  private readonly line = this.selector('line');
  private readonly system = this.selector('system');
  private readonly insulated = el('input', { type: 'checkbox', role: 'switch', id: 'panto-insulated' });
  /** c_w of the chosen head, which is written in the overhead library. */
  private readonly hornWidth = this.field('hornWidth');
  private readonly wireHeight = this.field('wireHeight');
  private readonly position = this.selector('position');
  private readonly sectionName = el('span', { class: 'section-name' });
  private readonly notice = el('div', { class: 'warnings', hidden: true });
  readonly element = el('section', { class: 'infra-project pantograph-box', 'aria-label': t('infrastructure.pantograph'), hidden: true },
    el('h2', { class: 'box-title' }, t('infrastructure.pantograph')),
    el('div', { class: 'project-body' },
      el('div', { class: 'project-row' },
        this.row('country', this.country),
        this.row('headWidth', this.width, 'm'),
        el('div', { class: 'infra-row', title: t('infrastructure.pantographData.hornsHelp') },
          el('label', { class: 'toggle', for: 'panto-insulated' }, el('span', {}, t('infrastructure.pantographData.horns')), this.insulated, el('span', { class: 'switch-track' })),
          this.hornWidth,
          el('span', { class: 'infra-unit' }, 'm')),
        this.row('line', this.line),
        this.row('system', this.system)),
      el('div', { class: 'project-row section-row' },
        this.sectionName,
        this.row('wireHeight', this.wireHeight, 'm'),
        this.row('position', this.position)),
      this.notice));

  constructor(private readonly actions: PantographActions) {
    const onChange = (element: HTMLElement, run: () => void) => element.addEventListener('change', run);
    for (const x of OVERHEAD_POSITIONS) this.position.append(el('option', { value: x }, t(`infrastructure.positions.${x}`)));
    onChange(this.country, () => {
      const data = countryData(actions.overhead(), this.country.value);
      if (data) actions.apply((p) => choosePantographCountry(p, data));
    });
    onChange(this.width, () => this.choose(this.width, (d) => d.pantograph_heads, (country, head) => actions.apply((p) => choosePantographHead(p, country, head))));
    onChange(this.line, () => this.choose(this.line, (d) => d.overhead_lines, (country, line) => actions.apply((p) => chooseOverheadLine(p, country, line))));
    onChange(this.system, () => {
      if (this.system.value === NONE) actions.apply((p) => chooseElectricalClearance(p, this.country.value, null));
      else this.choose(this.system, (d) => d.electrical_clearances, (country, clearance) => actions.apply((p) => chooseElectricalClearance(p, country, clearance)));
    });
    onChange(this.insulated, () => actions.apply((p) => changeInsulatedHorns(p, this.insulated.checked)));
    onChange(this.wireHeight, () => {
      // a blank height is one not written yet
      const blank = this.wireHeight.value.trim() === '';
      const value = blank ? null : this.read(this.wireHeight);
      actions.apply((p) => (value === null && !blank ? p : writeContactWireHeight(p, actions.section(), value)));
    });
    onChange(this.position, () => actions.apply((p) => changeOverheadPosition(p, actions.section(), this.position.value as OverheadPosition)));
  }

  // --- Elements ---

  private selector(name: string): HTMLSelectElement {
    return el('select', { id: `panto-${name}`, class: 'infra-selector' });
  }

  private field(name: string): HTMLInputElement {
    return el('input', { type: 'text', inputmode: 'decimal', id: `panto-${name}`, readonly: name === 'hornWidth', class: `infra-field${name === 'hornWidth' ? ' from-reference' : ''}`, size: 10, autocomplete: 'off', 'aria-label': t(`infrastructure.pantographData.${name}`) });
  }

  private row(name: string, control: HTMLElement, unit = ''): HTMLElement {
    return el('div', { class: 'infra-row' }, el('label', { for: control.id }, t(`infrastructure.pantographData.${name}`)), control, el('span', { class: 'infra-unit' }, unit));
  }

  // --- Changes ---

  /** Runs `use` with the datum of the library chosen in a dropdown; the copy of the project changes nothing. */
  private choose<T>(selector: HTMLSelectElement, list: (d: CountryData) => readonly T[], use: (country: string, x: T) => void): void {
    const data = countryData(this.actions.overhead(), this.country.value);
    const chosen = selector.value === OWN || !data ? undefined : list(data)[Number(selector.value)];
    if (data && chosen !== undefined) use(data.country, chosen);
  }

  /** The number written in a field, or null if it is not one (and it has already been notified). */
  private read(field: HTMLInputElement): number | null {
    const value = readNumber(field.value);
    if (value !== null && value !== 'invalid') return value;
    this.actions.notify(t(value === null ? 'values.empty' : 'values.notANumber'));
    return null;
  }

  // --- Painting ---

  /** `shown`: whether the project calculates the pantograph gauge. */
  paint(p: InfrastructureProject, shown: boolean): void {
    this.element.hidden = !shown;
    if (!shown) return;
    const { pantograph_data: own } = p;
    const library = this.actions.overhead();
    this.paintCountries(library, own.country);
    const data = countryData(library, this.country.value) ?? NOTHING;
    const ofProject = (name: string) => t('infrastructure.trackParameters.own', { group: name });
    const choose = t('infrastructure.pantographData.choose');
    const width = (head: PantographHead) => (head.width === null ? null : metres(head.width));
    this.fill(this.width, data.pantograph_heads, own.pantograph_head, width, (head) => ofProject(width(head) ?? '—'), choose);
    this.fill(this.line, data.overhead_lines, own.overhead_line, (x) => x.name, (x) => ofProject(x.name), choose);
    const system = (x: { system: string }) => t(`overhead.systems.${x.system}`);
    this.fill(this.system, data.electrical_clearances, own.electrical_clearance, system, (x) => ofProject(system(x)), t('infrastructure.pantographData.noSystem'), true);
    this.insulated.checked = own.insulated_horns;
    const horn = own.pantograph_head?.insulated_horn_width ?? null;
    this.hornWidth.value = horn === null ? '—' : metres(horn);
    this.hornWidth.disabled = !own.insulated_horns;
    const section = p.sections[this.actions.section()];
    if (!section) return;
    this.sectionName.textContent = t('infrastructure.pantographData.inSection', { section: section.name });
    this.setField(this.wireHeight, fullNumber(section.contact_wire_height, decimalSeparator()));
    this.position.value = section.overhead_position;
  }

  /** What the gauge lacks to be calculated, or what is unusual in it. */
  notify(missing: readonly PantographMissing[], warnings: readonly PantographWarning[]): void {
    const lines = [...missing.map((x) => t(`pantographMissing.${x}`)), ...warnings.map((x) => t(`pantographWarnings.${x}`))];
    clear(this.notice);
    this.notice.hidden = lines.length === 0;
    if (lines.length > 0) this.notice.append(el('ul', {}, ...lines.map((l) => el('li', {}, l))));
  }

  private setField(field: HTMLInputElement, value: string): void {
    if (document.activeElement !== field) field.value = value;
  }

  /** The countries of the library and that of the project; without one yet, the first is seen. */
  private paintCountries(library: OverheadCollection, own: string): void {
    const names = new Intl.DisplayNames([currentLanguage()], { type: 'region' });
    const codes = library.countries.map((d) => d.country);
    clear(this.country);
    for (const code of own === '' || codes.includes(own) ? codes : [own, ...codes]) this.country.append(el('option', { value: code }, names.of(code) ?? code));
    this.country.value = own === '' ? (codes[0] ?? '') : own;
  }

  /** Fills a dropdown with a list of the library (what has no text yet is left out), the copy of the project if the list does not have it, and `none`, which can only be chosen if `optional`. */
  private fill<T>(selector: HTMLSelectElement, list: readonly T[], own: T | null, text: (x: T) => string | null, ownText: (x: T) => string, none: string, optional = false): void {
    clear(selector);
    const i = own === null ? -1 : list.findIndex((x) => same(x, own));
    if (own === null || optional) selector.append(el('option', { value: NONE, disabled: !optional }, none));
    if (own !== null && i < 0) selector.append(el('option', { value: OWN }, ownText(own)));
    list.forEach((x, k) => {
      const label = text(x);
      if (label !== null) selector.append(el('option', { value: k }, label));
    });
    selector.value = own === null ? NONE : i < 0 ? OWN : String(i);
  }
}
