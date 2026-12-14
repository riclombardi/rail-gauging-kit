// Minimal context menu (right click): a list of options next to the pointer. It closes on choosing one, on clicking outside or with Escape. The
// styles are those of `.menu` in the stylesheet.
import { el } from '../dom';

export interface OpcionContextual {
  texto: string;
  accion: () => void;
}

export class MenuContextual {
  private menu: HTMLElement | null = null;

  private readonly alPulsarFuera = (ev: Event): void => {
    if (this.menu && !this.menu.contains(ev.target as Node)) this.cerrar();
  };

  private readonly alTeclear = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') this.cerrar();
  };

  /** Opens the menu at the given point; without options it opens nothing. If one was already open, it replaces it. */
  abrir(x: number, y: number, opciones: readonly OpcionContextual[]): void {
    this.cerrar();
    if (opciones.length === 0) return;
    const menu = el('div', { class: 'menu', role: 'menu' });
    for (const opcion of opciones) {
      const boton = el('button', { type: 'button', role: 'menuitem' }, opcion.texto);
      boton.addEventListener('click', () => {
        this.cerrar();
        opcion.accion();
      });
      menu.append(boton);
    }
    document.body.append(menu);
    // inside the window, also if opened next to the bottom or right edge
    menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - menu.offsetWidth - 4))}px`;
    menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - menu.offsetHeight - 4))}px`;
    this.menu = menu;
    document.addEventListener('pointerdown', this.alPulsarFuera);
    document.addEventListener('keydown', this.alTeclear);
    menu.querySelector('button')?.focus();
  }

  cerrar(): void {
    this.menu?.remove();
    this.menu = null;
    document.removeEventListener('pointerdown', this.alPulsarFuera);
    document.removeEventListener('keydown', this.alTeclear);
  }
}
