// The only part of the interface that talks to the desktop side (CLAUDE.md, rule 2): dialogs, files, questions, theme and window closing. Behind this
// interface, so that it can be replaced in tests or in the browser.

export interface FiltroFicheros {
  nombre: string;
  extensiones: string[];
}

/** Error of a file: a code (read, write) and the system detail. */
export interface ErrorPlataforma {
  codigo: string;
  detalle: string;
}

export interface Plataforma {
  /** Windows dialog to open; null if cancelled. */
  elegirParaAbrir(titulo: string, filtros: FiltroFicheros[]): Promise<string | null>;
  /** Windows dialog to save; null if cancelled. */
  elegirParaGuardar(titulo: string, sugerido: string, filtros: FiltroFicheros[]): Promise<string | null>;
  leer(ruta: string): Promise<string>;
  /** Atomic write: if it fails, the previous file stays intact. */
  escribir(ruta: string, contenido: string): Promise<void>;
  preguntar(texto: string, titulo: string): Promise<boolean>;
  /** Theme of the window title bar; null, that of Windows. */
  temaVentana(tema: 'light' | 'dark' | null): void;
  /** Before closing the window: if `puedeCerrar` returns false, it is not closed. */
  alCerrar(puedeCerrar: () => Promise<boolean>): void;
}

export function esErrorPlataforma(e: unknown): e is ErrorPlataforma {
  return typeof e === 'object' && e !== null && 'codigo' in e && 'detalle' in e;
}
