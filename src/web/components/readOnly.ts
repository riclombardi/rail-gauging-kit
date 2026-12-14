// Puts an area of the interface in read-only mode and returns it to how it was: text fields can no longer be written and dropdowns and buttons are
// disabled. It only touches what it blocked itself (`data-blocked`), so it neither disables nor enables what already was for another reason. What
// is marked with `data-reading-allowed` (for example, a button that only expands something) is left as it is.

const MARK = 'blocked';

export function blockEditing(zone: HTMLElement, active: boolean): void {
  zone.classList.toggle('read-only', active);
  for (const x of zone.querySelectorAll<HTMLElement>('input, textarea, select, button')) {
    if (x.dataset.readingAllowed !== undefined) continue;
    const field = (x instanceof HTMLInputElement && x.type !== 'checkbox') || x instanceof HTMLTextAreaElement; // a checkbox has no readOnly: it is disabled
    const blocked = field ? x.readOnly : (x as HTMLButtonElement | HTMLSelectElement).disabled;
    if (active && !blocked) {
      if (field) x.readOnly = true;
      else (x as HTMLButtonElement | HTMLSelectElement).disabled = true;
      x.dataset[MARK] = '1';
    } else if (!active && x.dataset[MARK] !== undefined) {
      if (field) x.readOnly = false;
      else (x as HTMLButtonElement | HTMLSelectElement).disabled = false;
      delete x.dataset[MARK];
    }
  }
}
