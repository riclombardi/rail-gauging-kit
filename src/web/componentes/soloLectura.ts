// Puts an area of the interface in read-only mode and returns it to how it was: text fields can no longer be written and dropdowns and buttons are
// disabled. It only touches what it blocked itself (`data-bloqueado`), so it neither disables nor enables what already was for another reason. What
// is marked with `data-lectura-permitida` (for example, a button that only expands something) is left as it is.

const MARCA = 'bloqueado';

export function bloquearEdicion(zona: HTMLElement, activo: boolean): void {
  zona.classList.toggle('solo-lectura', activo);
  for (const x of zona.querySelectorAll<HTMLElement>('input, textarea, select, button')) {
    if (x.dataset.lecturaPermitida !== undefined) continue;
    const campo = (x instanceof HTMLInputElement && x.type !== 'checkbox') || x instanceof HTMLTextAreaElement; // a checkbox has no readOnly: it is disabled
    const bloqueado = campo ? x.readOnly : (x as HTMLButtonElement | HTMLSelectElement).disabled;
    if (activo && !bloqueado) {
      if (campo) x.readOnly = true;
      else (x as HTMLButtonElement | HTMLSelectElement).disabled = true;
      x.dataset[MARCA] = '1';
    } else if (!activo && x.dataset[MARCA] !== undefined) {
      if (campo) x.readOnly = false;
      else (x as HTMLButtonElement | HTMLSelectElement).disabled = false;
      delete x.dataset[MARCA];
    }
  }
}
