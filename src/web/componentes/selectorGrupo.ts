// Desplegable editable de los elementos de una colección (los grupos de parámetros de vía, los gálibos...), con
// el aspecto de los demás desplegables (estilo Teams): la caja es un campo con el nombre del elemento elegido,
// que se cambia escribiendo en él (Enter o salir del campo lo confirma, Escape lo deja como estaba). La flecha
// abre la lista, con la marca ✓ en el elegido, y debajo las acciones de duplicar y quitar.
//
// El componente solo pinta y avisa: las ediciones las hace el editor con las funciones del núcleo. Cada
// editor le da un `id` propio, porque todas las secciones están en el documento a la vez, y sus textos.
import { el, vaciar } from '../dom';

export interface AccionesGrupo {
  elegir(i: number): void;
  renombrar(nombre: string): void;
  /** Si la hay, la acción de añadir un elemento nuevo; los editores sin ella solo duplican y quitan. */
  anadir?(): void;
  duplicar(): void;
  quitar(): void;
}

/** Textos del desplegable, ya en el idioma actual. */
export interface EtiquetasSelector {
  nombre: string;
  lista: string;
  /** El texto de la acción de añadir, si el editor la tiene. */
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

  /** El campo del nombre tiene el identificador `nombre-<id>`, para su etiqueta. */
  constructor(
    private readonly acciones: AccionesGrupo,
    id: string,
    private readonly etiquetas: EtiquetasSelector,
    /** Clase de más para la caja, por ejemplo para cambiarle el ancho. */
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
    // La lista se abre pegada debajo de la caja y con su ancho, como la de un desplegable.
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
   * Pinta los elementos y el elegido (`actual`, que es -1 si no hay ninguno); no toca el campo mientras se está
   * escribiendo en él. `puedeQuitar` dice si se puede quitar el elegido: por omisión, si hay más de uno.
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

  /** En solo lectura se puede elegir un elemento de la lista, pero no cambiarle el nombre, añadir, duplicar ni quitar. Hay que volver a pintar. */
  bloquear(activo: boolean): void {
    this.soloLectura = activo;
    this.campo.readOnly = activo;
  }

  /** Deja el campo con el nombre seleccionado, para escribir el nuevo (por ejemplo, tras duplicar). */
  editarNombre(): void {
    this.campo.focus();
    this.campo.select();
  }

  private cerrarY(hacer: () => void): void {
    this.lista.hidePopover();
    hacer();
  }

  /** Flechas arriba y abajo entre las opciones y acciones de la lista. */
  private moverFoco(ev: KeyboardEvent): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    const botones = [...this.lista.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    const siguiente = ev.key === 'ArrowDown' ? Math.min(botones.length - 1, i + 1) : Math.max(0, i - 1);
    botones[siguiente]?.focus();
  }
}
