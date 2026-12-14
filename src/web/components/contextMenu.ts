// Minimal context menu (right click): a list of options next to the pointer. It closes on choosing one, on clicking outside or with Escape. The
// styles are those of `.menu` in the stylesheet.
import { el } from '../dom';

export interface ContextOption {
  text: string;
  action: () => void;
}

export class ContextMenu {
  private menu: HTMLElement | null = null;

  private readonly onPressOutside = (ev: Event): void => {
    if (this.menu && !this.menu.contains(ev.target as Node)) this.close();
  };

  private readonly onKeyPress = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') this.close();
  };

  /** Opens the menu at the given point; without options it opens nothing. If one was already open, it replaces it. */
  open(x: number, y: number, options: readonly ContextOption[]): void {
    this.close();
    if (options.length === 0) return;
    const menu = el('div', { class: 'menu', role: 'menu' });
    for (const option of options) {
      const button = el('button', { type: 'button', role: 'menuitem' }, option.text);
      button.addEventListener('click', () => {
        this.close();
        option.action();
      });
      menu.append(button);
    }
    document.body.append(menu);
    // inside the window, also if opened next to the bottom or right edge
    menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - menu.offsetWidth - 4))}px`;
    menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - menu.offsetHeight - 4))}px`;
    this.menu = menu;
    document.addEventListener('pointerdown', this.onPressOutside);
    document.addEventListener('keydown', this.onKeyPress);
    menu.querySelector('button')?.focus();
  }

  close(): void {
    this.menu?.remove();
    this.menu = null;
    document.removeEventListener('pointerdown', this.onPressOutside);
    document.removeEventListener('keydown', this.onKeyPress);
  }
}
