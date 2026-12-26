// Working mode of the application (chosen in the settings). In the normal mode, the track parameters, the reference contours with their
// associated rules and the overhead contact lines are read-only; the experimental mode allows editing them.

export const MODES = ['normal', 'experimental'] as const;
export type Mode = (typeof MODES)[number];

export function isMode(x: string): x is Mode {
  return (MODES as readonly string[]).includes(x);
}

/** Can the libraries be edited in this mode? Only in the experimental one. */
export const readOnly = (mode: Mode): boolean => mode === 'normal';
