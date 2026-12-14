// Processing of the data of a section before calculating (SPEC.md, section 6): it is the only thing that looks at the sign of the radii. The
// calculation rules receive only absolute values and the side of the inside of the curve, and know nothing about signs. Pure functions.
import type { SeccionInfraestructura } from './modelo';

/** Which side of the track axis the inside of the curve is on, looking in the direction of travel. */
export type LadoInterior = 'derecha' | 'izquierda';

/** The data of a section as the calculation rules receive them. */
export interface EntradaCalculo {
  tipoVia: string;
  /** km/h. */
  velocidad: number;
  /** m, always positive; `Infinity` on a straight. */
  radioHorizontal: number;
  /** The side of the inside of the curve; null on a straight, which has none. */
  interior: LadoInterior | null;
  /** mm, positive if the outer rail is raised. */
  peralte: number;
  /** mm. */
  insuficienciaPeralte: number;
  /** m, always positive; `Infinity` if it is infinite. */
  radioVertical: number;
}

/**
 * The data of a section for the calculation: the sign of the horizontal radius becomes the side of the inside (positive, on the right; negative, on
 * the left) and the two radii, in absolute value, with `Infinity` where there is no radius.
 */
export function entradaDeSeccion(s: SeccionInfraestructura): EntradaCalculo {
  const horizontal = s.radio_horizontal;
  return {
    tipoVia: s.tipo_via,
    velocidad: s.velocidad,
    radioHorizontal: horizontal === null ? Number.POSITIVE_INFINITY : Math.abs(horizontal),
    interior: horizontal === null || horizontal === 0 ? null : horizontal > 0 ? 'derecha' : 'izquierda',
    peralte: s.peralte,
    insuficienciaPeralte: s.insuficiencia_peralte,
    radioVertical: s.radio_vertical === null ? Number.POSITIVE_INFINITY : Math.abs(s.radio_vertical),
  };
}
