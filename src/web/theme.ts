// Colour theme of the interface: the system one (Windows or the browser), light or dark. The colours are in styles.css; here only the one that
// applies is chosen, with the `data-theme` attribute of the document.

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export function isTheme(x: string): x is Theme {
  return (THEMES as readonly string[]).includes(x);
}

/** Theme of the window title bar: the chosen one or, with «system», whatever Windows says (null). */
export function windowTheme(theme: Theme): 'light' | 'dark' | null {
  return theme === 'light' ? 'light' : theme === 'dark' ? 'dark' : null;
}

/** Applies the theme to the document; with «system», `prefers-color-scheme` rules. */
export function applyTheme(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
