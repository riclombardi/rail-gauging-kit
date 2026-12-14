// Ranges of the coordinates of a gauge (SPEC.md, section 6). They are fixed and depend on the type: the heights of the upper-parts gauges go from 0,1
// to 5 m (BE1 goes down to 0,1 m and overlaps with the lower-parts ones), those of the lower parts from 0 to 0,4 m, and those of the pantograph are
// greater than 4 m and smaller than 6,5 m; the widths of all go from 0 to 2 m. The ends of closed ranges are valid.
import type { Coordenada, TipoGalibo } from './modelo';

export interface Rango {
  min: number;
  max: number;
  minIncluido: boolean;
  maxIncluido: boolean;
}

const cerrado = (min: number, max: number): Rango => ({ min, max, minIncluido: true, maxIncluido: true });

/** The height that separates the lower parts (below) from the upper ones (above), in metres. */
export const ALTURA_DE_SEPARACION = 0.4;

/** The width `b` of any gauge, in metres. */
export const RANGO_B: Rango = cerrado(0, 2);

/** The height `h` of each type of gauge, in metres. */
export const RANGOS_H: Readonly<Record<TipoGalibo, Rango>> = {
  partes_altas: cerrado(0.1, 5),
  partes_bajas: cerrado(0, ALTURA_DE_SEPARACION),
  pantografo: { min: 4, max: 6.5, minIncluido: false, maxIncluido: false },
};

/** The range of a coordinate of a gauge of the given type. */
export function rangoDe(tipo: TipoGalibo, coordenada: Coordenada): Rango {
  return coordenada === 'b' ? RANGO_B : RANGOS_H[tipo];
}

/** Is the value inside the range? A value that is not a number is in none. */
export function enRango(valor: number, rango: Rango): boolean {
  if (!Number.isFinite(valor)) return false;
  const porEncima = rango.minIncluido ? valor >= rango.min : valor > rango.min;
  const porDebajo = rango.maxIncluido ? valor <= rango.max : valor < rango.max;
  return porEncima && porDebajo;
}
