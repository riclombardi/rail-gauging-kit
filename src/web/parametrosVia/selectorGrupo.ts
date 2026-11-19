// Desplegable de los grupos de una colección, con el aspecto de los demás desplegables (estilo Teams),
// pero editable: la caja es un campo con el nombre del grupo elegido, que se cambia escribiendo en él
// (Enter o salir del campo lo confirma, Escape lo deja como estaba). La flecha abre la lista de grupos,
// con la marca ✓ en el elegido, y debajo las acciones de duplicar y quitar el grupo.
//
// El componente solo pinta y avisa: las ediciones las hace el editor con las funciones del núcleo.
import { el, vaciar } from '../dom';
import { t } from '../i18n/i18n';

export interface AccionesGrupo {
  elegir(i: number): void;
  renombrar(nombre: string): void;
  duplicar(): void;
  quitar(): void;
}

export class SelectorGrupo {
  readonly campo = el('input', { type: 'text', id: 'nombre-grupo', class: 'combo-texto', autocomplete: 'off', spellcheck: false, 'aria-label': t('barra.nombreGrupo') });
  private readonly lista = el('div', { id: 'lista-grupos', class: 'combo-lista', popover: 'auto', role: 'listbox', 'aria-label': t('barra.listaGrupos') });
  private readonly flecha = el('button', {
    type: 'button', class: 'combo-flecha', popovertarget: 'lista-grupos', 'aria-haspopup': 'listbox', 'aria-expanded': 'false',
    title: t('barra.listaGrupos'), 'aria-label': t('barra.listaGrupos'),
  });
  readonly elemento = el('div', { class: 'combo' }, this.campo, this.flecha, this.lista);
  private nombreActual = '';

  constructor(private readonly acciones: AccionesGrupo) {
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

  /** Pinta los grupos y el elegido; no toca el campo mientras se está escribiendo en él. */
  pintar(nombres: readonly string[], actual: number): void {
    this.nombreActual = nombres[actual] ?? '';
    if (document.activeElement !== this.campo) this.campo.value = this.nombreActual;
    vaciar(this.lista);
    nombres.forEach((nombre, i) => {
      const opcion = el('button', { type: 'button', class: 'combo-opcion', role: 'option', 'aria-selected': String(i === actual) }, nombre);
      opcion.addEventListener('click', () => this.cerrarY(() => this.acciones.elegir(i)));
      this.lista.append(opcion);
    });
    const accion = (texto: string, hacer: () => void, desactivada = false) => {
      const b = el('button', { type: 'button', class: 'combo-accion', disabled: desactivada }, texto);
      b.addEventListener('click', () => this.cerrarY(hacer));
      return b;
    };
    this.lista.append(
      el('hr'),
      accion(t('barra.duplicarGrupo'), () => this.acciones.duplicar()),
      accion(t('barra.quitarGrupo'), () => this.acciones.quitar(), nombres.length < 2),
    );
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
