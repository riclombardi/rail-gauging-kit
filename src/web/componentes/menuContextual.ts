// Menú contextual mínimo (clic derecho): una lista de opciones junto al puntero. Se cierra al elegir una, al pulsar fuera o con
// Escape. Los estilos son los de `.menu` de la hoja de estilos.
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

  /** Abre el menú en el punto dado; sin opciones no abre nada. Si ya había uno abierto, lo sustituye. */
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
    // dentro de la ventana, también si se abre junto al borde de abajo o de la derecha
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
