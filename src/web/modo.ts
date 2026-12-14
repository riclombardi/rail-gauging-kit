// Working mode of the application (chosen in the settings). In the normal mode, the track parameters, the reference contours and their associated
// rules are read-only; the experimental mode allows editing them.

export const MODOS = ['normal', 'experimental'] as const;
export type Modo = (typeof MODOS)[number];

export function esModo(x: string): x is Modo {
  return (MODOS as readonly string[]).includes(x);
}

/** Can the libraries be edited in this mode? Only in the experimental one. */
export const soloLectura = (modo: Modo): boolean => modo === 'normal';
