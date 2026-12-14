// Editable dropdown of the elements of a collection (track parameter groups, gauges...), with the look of the other dropdowns (Teams style): the box
// is a field with the name of the chosen element, which is changed by typing in it (Enter or leaving the field confirms it, Escape leaves it as it
// was). The arrow opens the list, with the ✓ mark on the chosen one, and below it the duplicate and remove actions.
//
// The component only paints and notifies: the edits are made by the editor with the core functions. Each editor gives it its own `id`, because all
// the sections are in the document at the same time, and its texts.
import { el, clear } from '../dom';

export interface GroupActions {
  choose(i: number): void;
  rename(name: string): void;
  /** If there is one, the action to add a new element; editors without it only duplicate and remove. */
  add?(): void;
  duplicate(): void;
  remove(): void;
}

/** Texts of the dropdown, already in the current language. */
export interface SelectorLabels {
  name: string;
  list: string;
  /** The text of the add action, if the editor has it. */
  add?: string;
  duplicate: string;
  remove: string;
}

export class GroupSelector {
  readonly field: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly arrow: HTMLButtonElement;
  readonly element: HTMLElement;
  private currentName = '';
  private readOnly = false;

  /** The name field has the identifier `name-<id>`, for its label. */
  constructor(
    private readonly actions: GroupActions,
    id: string,
    private readonly labels: SelectorLabels,
    /** Extra class for the box, for example to change its width. */
    styleClass = '',
  ) {
    this.field = el('input', { type: 'text', id: `name-${id}`, class: 'combo-text', autocomplete: 'off', spellcheck: false, 'aria-label': labels.name });
    this.list = el('div', { id: `list-${id}`, class: 'combo-list', popover: 'auto', role: 'listbox', 'aria-label': labels.list });
    this.arrow = el('button', {
      type: 'button', class: 'combo-arrow', popovertarget: `list-${id}`, 'aria-haspopup': 'listbox', 'aria-expanded': 'false',
      title: labels.list, 'aria-label': labels.list,
    });
    this.element = el('div', { class: `combo ${styleClass}`.trim() }, this.field, this.arrow, this.list);
    this.field.addEventListener('change', () => this.actions.rename(this.field.value));
    this.field.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') this.field.blur();
      else if (ev.key === 'Escape') {
        this.field.value = this.currentName;
        this.field.blur();
      } else if (ev.key === 'ArrowDown' && ev.altKey) this.list.showPopover();
    });
    // The list opens attached below the box and with its width, like that of a dropdown.
    this.list.addEventListener('beforetoggle', (ev) => {
      const open = (ev as ToggleEvent).newState === 'open';
      this.element.classList.toggle('open', open);
      this.arrow.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const carbody = this.element.getBoundingClientRect();
      Object.assign(this.list.style, { left: `${carbody.left}px`, top: `${carbody.bottom + 4}px`, minWidth: `${carbody.width}px` });
    });
    this.list.addEventListener('toggle', (ev) => {
      if ((ev as ToggleEvent).newState === 'open') this.list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    });
    this.list.addEventListener('keydown', (ev) => this.moveFocus(ev));
  }

  /**
   * Paints the elements and the chosen one (`actual`, which is -1 if there is none); it does not touch the field while it is being typed in.
   * `canRemove` says whether the chosen one can be removed: by default, if there is more than one.
   */
  paint(names: readonly string[], actual: number, canRemove = names.length >= 2): void {
    this.currentName = names[actual] ?? '';
    this.field.disabled = names.length === 0;
    if (document.activeElement !== this.field) this.field.value = this.currentName;
    clear(this.list);
    names.forEach((name, i) => {
      const option = el('button', { type: 'button', class: 'combo-option', role: 'option', 'aria-selected': String(i === actual) }, name);
      option.addEventListener('click', () => this.closeAnd(() => this.actions.choose(i)));
      this.list.append(option);
    });
    const action = (text: string, commit: () => void, off = false) => {
      const b = el('button', { type: 'button', class: 'combo-action', disabled: off || this.readOnly }, text);
      b.addEventListener('click', () => this.closeAnd(commit));
      return b;
    };
    const { add } = this.actions;
    this.list.append(
      el('hr'),
      ...(add && this.labels.add ? [action(this.labels.add, () => add())] : []),
      action(this.labels.duplicate, () => this.actions.duplicate(), names.length === 0),
      action(this.labels.remove, () => this.actions.remove(), !canRemove || names.length === 0),
    );
  }

  /** In read-only mode an element can be chosen from the list, but not renamed, added, duplicated or removed. It must be repainted. */
  block(active: boolean): void {
    this.readOnly = active;
    this.field.readOnly = active;
  }

  /** Leaves the field with the name selected, to type the new one (for example, after duplicating). */
  editName(): void {
    this.field.focus();
    this.field.select();
  }

  private closeAnd(commit: () => void): void {
    this.list.hidePopover();
    commit();
  }

  /** Up and down arrows among the options and actions of the list. */
  private moveFocus(ev: KeyboardEvent): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    const buttons = [...this.list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = ev.key === 'ArrowDown' ? Math.min(buttons.length - 1, i + 1) : Math.max(0, i - 1);
    buttons[next]?.focus();
  }
}
