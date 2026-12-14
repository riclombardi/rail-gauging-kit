// Colour theme of the interface: the system one (Windows or the browser), light or dark. The colours are in estilos.css; here only the one that
// applies is chosen, with the `data-tema` attribute of the document.

export const TEMAS = ['sistema', 'claro', 'oscuro'] as const;
export type Tema = (typeof TEMAS)[number];

export function esTema(x: string): x is Tema {
  return (TEMAS as readonly string[]).includes(x);
}

/** Theme of the window title bar: the chosen one or, with «system», whatever Windows says (null). */
export function temaDeVentana(tema: Tema): 'light' | 'dark' | null {
  return tema === 'claro' ? 'light' : tema === 'oscuro' ? 'dark' : null;
}

/** Applies the theme to the document; with «system», `prefers-color-scheme` rules. */
export function aplicarTema(tema: Tema): void {
  if (tema === 'sistema') delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = tema;
}
