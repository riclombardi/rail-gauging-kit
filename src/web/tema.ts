// Tema de colores de la interfaz: el del sistema (Windows o el navegador), claro u oscuro. Los colores
// están en estilos.css; aquí solo se elige cuál vale, con el atributo `data-tema` del documento.

export const TEMAS = ['sistema', 'claro', 'oscuro'] as const;
export type Tema = (typeof TEMAS)[number];

export function esTema(x: string): x is Tema {
  return (TEMAS as readonly string[]).includes(x);
}

/** Tema de la barra de título de la ventana: el elegido o, con «sistema», el que diga Windows (null). */
export function temaDeVentana(tema: Tema): 'light' | 'dark' | null {
  return tema === 'claro' ? 'light' : tema === 'oscuro' ? 'dark' : null;
}

/** Aplica el tema al documento; con «sistema» manda `prefers-color-scheme`. */
export function aplicarTema(tema: Tema): void {
  if (tema === 'sistema') delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = tema;
}
