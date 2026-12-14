// Editable dropdown of the elements of a collection (track parameter groups, gauges...), with the look of the other dropdowns (Teams style): the box
// is a field with the name of the chosen element, which is changed by typing in it (Enter or leaving the field confirms it, Escape leaves it as it
// was). The arrow opens the list, with the ✓ mark on the chosen one, and below it the duplicate and remove actions.
//
// The component only paints and notifies: the edits are made by the editor with the core functions. Each editor gives it its own `id`, because all
// the sections are in the document at the same time, and its texts.
import { el, vaciar } from '../dom';

export interface AccionesGrupo {
  elegir(i: number): void;
  renombrar(nombre: string): void;
  /** If there is one, the action to add a new element; editors without it only duplicate and remove. */
  anadir?(): void;
  duplicar(): void;
  quitar(): void;
}

/** Texts of the dropdown, already in the current language. */
export interface EtiquetasSelector {
  nombre: string;
  lista: string;
  /** The text of the add action, if the editor has it. */
  anadir?: string;
  duplicar: string;
  quitar: string;
}

export class SelectorGrupo {
  readonly campo: HTMLInputElement;
  private readonly lista: HTMLElement;
  private readonly flecha: HTMLButtonElement;
  readonly elemento: HTMLElement;
  private nombreActual = '';
  private soloLectura = false;

  /** The name field has the identifier `nombre-<id>`, for its label. */
  constructor(
    private readonly acciones: AccionesGrupo,
    id: string,
    private readonly etiquetas: EtiquetasSelector,
    /** Extra class for the box, for example to change its width. */
    clase = '',
  ) {
    this.campo = el('input', { type: 'text', id: `nombre-${id}`, class: 'combo-texto', autocomplete: 'off', spellcheck: false, 'aria-label': etiquetas.nombre });
    this.lista = el('div', { id: `lista-${id}`, class: 'combo-lista', popover: 'auto', role: 'listbox', 'aria-label': etiquetas.lista });
    this.flecha = el('button', {
      type: 'button', class: 'combo-flecha', popovertarget: `lista-${id}`, 'aria-haspopup': 'listbox', 'aria-expanded': 'false',
      title: etiquetas.lista, 'aria-label': etiquetas.lista,
    });
    this.elemento = el('div', { class: `combo ${clase}`.trim() }, this.campo, this.flecha, this.lista);
    this.campo.addEventListener('change', () => this.acciones.renombrar(this.campo.value));
    this.campo.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') this.campo.blur();
      else if (ev.key === 'Escape') {
        this.campo.value = this.nombreActual;
        this.campo.blur();
      } else if (ev.key === 'ArrowDown' && ev.altKey) this.lista.showPopover();
    });
    // The list opens attached below the box and with its width, like that of a dropdown.
    this.lista.addEventListener('beforetoggle', (ev) => {
      const abierta = (ev as ToggleEvent).newState === 'open';
      this.elemento.classList.toggle('abierto', abierta);
      this.flecha.setAttribute('aria-expanded', String(abierta));
      if (!abierta) return;
      const caja = this.elemento.getBoundingClientRect();
      Object.assign(this.lista.style, { left: `${caja.left}px`, top: `${caja.bottom + 4}px`, minWidth: `${caja.width}px` });
    });
    this.lista.addEventListener('toggle', (ev) => {
      if ((ev as ToggleEvent).newState === 'open') this.lista.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    });
    this.lista.addEventListener('keydown', (ev) => this.moverFoco(ev));
  }

  /**
   * Paints the elements and the chosen one (`actual`, which is -1 if there is none); it does not touch the field while it is being typed in.
   * `puedeQuitar` says whether the chosen one can be removed: by default, if there is more than one.
   */
  pintar(nombres: readonly string[], actual: number, puedeQuitar = nombres.length >= 2): void {
    this.nombreActual = nombres[actual] ?? '';
    this.campo.disabled = nombres.length === 0;
    if (document.activeElement !== this.campo) this.campo.value = this.nombreActual;
    vaciar(this.lista);
    nombres.forEach((nombre, i) => {
      const opcion = el('button', { type: 'button', class: 'combo-opcion', role: 'option', 'aria-selected': String(i === actual) }, nombre);
      opcion.addEventListener('click', () => this.cerrarY(() => this.acciones.elegir(i)));
      this.lista.append(opcion);
    });
    const accion = (texto: string, hacer: () => void, desactivada = false) => {
      const b = el('button', { type: 'button', class: 'combo-accion', disabled: desactivada || this.soloLectura }, texto);
      b.addEventListener('click', () => this.cerrarY(hacer));
      return b;
    };
    const { anadir } = this.acciones;
    this.lista.append(
      el('hr'),
      ...(anadir && this.etiquetas.anadir ? [accion(this.etiquetas.anadir, () => anadir())] : []),
      accion(this.etiquetas.duplicar, () => this.acciones.duplicar(), nombres.length === 0),
      accion(this.etiquetas.quitar, () => this.acciones.quitar(), !puedeQuitar || nombres.length === 0),
    );
  }

  /** In read-only mode an element can be chosen from the list, but not renamed, added, duplicated or removed. It must be repainted. */
  bloquear(activo: boolean): void {
    this.soloLectura = activo;
    this.campo.readOnly = activo;
  }

  /** Leaves the field with the name selected, to type the new one (for example, after duplicating). */
  editarNombre(): void {
    this.campo.focus();
    this.campo.select();
  }

  private cerrarY(hacer: () => void): void {
    this.lista.hidePopover();
    hacer();
  }

  /** Up and down arrows among the options and actions of the list. */
  private moverFoco(ev: KeyboardEvent): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    const botones = [...this.lista.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    const siguiente = ev.key === 'ArrowDown' ? Math.min(botones.length - 1, i + 1) : Math.max(0, i - 1);
    botones[siguiente]?.focus();
  }
}
