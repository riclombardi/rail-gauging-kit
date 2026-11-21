// Modo de trabajo de la aplicación (se elige en la configuración). En el modo normal, los parámetros de vía, los contornos de referencia y sus
// reglas asociadas son de solo lectura; el modo experimental permite editarlos.

export const MODOS = ['normal', 'experimental'] as const;
export type Modo = (typeof MODOS)[number];

export function esModo(x: string): x is Modo {
  return (MODOS as readonly string[]).includes(x);
}

/** ¿Se pueden editar las bibliotecas en este modo? Solo en el experimental. */
export const soloLectura = (modo: Modo): boolean => modo === 'normal';
