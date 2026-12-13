// Pasa una zona de la interfaz a solo lectura y la devuelve a como estaba: los campos de texto dejan de poder escribirse y los desplegables y
// botones se desactivan. Solo toca lo que ella misma bloqueó (`data-bloqueado`), así que no desactiva ni activa lo que ya lo estaba por otra
// razón. Lo que se marque con `data-lectura-permitida` (por ejemplo, un botón que solo despliega algo) se deja como está.

const MARCA = 'bloqueado';

export function bloquearEdicion(zona: HTMLElement, activo: boolean): void {
  zona.classList.toggle('solo-lectura', activo);
  for (const x of zona.querySelectorAll<HTMLElement>('input, textarea, select, button')) {
    if (x.dataset.lecturaPermitida !== undefined) continue;
    const campo = (x instanceof HTMLInputElement && x.type !== 'checkbox') || x instanceof HTMLTextAreaElement; // una casilla no tiene readOnly: se desactiva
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
