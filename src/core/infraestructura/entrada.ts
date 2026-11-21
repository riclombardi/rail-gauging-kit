// Tratamiento de los datos de una sección antes de calcular (SPEC.md, sección 6): es lo único que mira el signo de los radios. Las
// reglas de cálculo reciben solo valores absolutos y el lado del interior de la curva, y no saben de signos. Funciones puras.
import type { SeccionInfraestructura } from './modelo';

/** A qué lado del eje de vía queda el interior de la curva, mirando en el sentido de la marcha. */
export type LadoInterior = 'derecha' | 'izquierda';

/** Los datos de una sección tal como los reciben las reglas de cálculo. */
export interface EntradaCalculo {
  tipoVia: string;
  /** km/h. */
  velocidad: number;
  /** m, siempre positivo; `Infinity` en una recta. */
  radioHorizontal: number;
  /** El lado del interior de la curva; null en una recta, que no tiene. */
  interior: LadoInterior | null;
  /** mm, positivo si el carril exterior está elevado. */
  peralte: number;
  /** mm. */
  insuficienciaPeralte: number;
  /** m, siempre positivo; `Infinity` si es infinito. */
  radioVertical: number;
}

/**
 * Los datos de una sección para el cálculo: el signo del radio horizontal pasa a ser el lado del interior (positivo, a la derecha;
 * negativo, a la izquierda) y los dos radios, a valor absoluto, con `Infinity` donde no hay radio.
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
