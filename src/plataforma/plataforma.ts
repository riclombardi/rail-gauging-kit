// Lo único de la interfaz que habla con la parte de escritorio (CLAUDE.md, regla 2): diálogos, ficheros,
// preguntas, tema y cierre de la ventana. Detrás de esta interfaz, para poder sustituirla en las pruebas o en
// el navegador.

export interface FiltroFicheros {
  nombre: string;
  extensiones: string[];
}

/** Error de un fichero: un código (lectura, escritura) y el detalle del sistema. */
export interface ErrorPlataforma {
  codigo: string;
  detalle: string;
}

export interface Plataforma {
  /** Diálogo de Windows para abrir; null si se cancela. */
  elegirParaAbrir(titulo: string, filtros: FiltroFicheros[]): Promise<string | null>;
  /** Diálogo de Windows para guardar; null si se cancela. */
  elegirParaGuardar(titulo: string, sugerido: string, filtros: FiltroFicheros[]): Promise<string | null>;
  leer(ruta: string): Promise<string>;
  /** Escritura atómica: si falla, el fichero anterior queda intacto. */
  escribir(ruta: string, contenido: string): Promise<void>;
  preguntar(texto: string, titulo: string): Promise<boolean>;
  /** Tema de la barra de título de la ventana; null, el de Windows. */
  temaVentana(tema: 'light' | 'dark' | null): void;
  /** Antes de cerrar la ventana: si `puedeCerrar` devuelve false, no se cierra. */
  alCerrar(puedeCerrar: () => Promise<boolean>): void;
}

export function esErrorPlataforma(e: unknown): e is ErrorPlataforma {
  return typeof e === 'object' && e !== null && 'codigo' in e && 'detalle' in e;
}
