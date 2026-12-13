// Rangos de las coordenadas de un gálibo (SPEC.md, sección 6). Son fijos y dependen del tipo: las alturas de los
// gálibos de partes altas van de 0,1 a 5 m (BE1 baja hasta 0,1 m y se solapa con los de partes bajas), las de partes bajas de 0 a 0,4 m, y las del pantógrafo son mayores que
// 4 m y menores que 6,5 m; las anchuras de todos van de 0 a 2 m. Los extremos de los rangos cerrados valen.
import type { Coordenada, TipoGalibo } from './modelo';

export interface Rango {
  min: number;
  max: number;
  minIncluido: boolean;
  maxIncluido: boolean;
}

const cerrado = (min: number, max: number): Rango => ({ min, max, minIncluido: true, maxIncluido: true });

/** La altura que separa las partes bajas (por debajo) de las altas (por encima), en metros. */
export const ALTURA_DE_SEPARACION = 0.4;

/** La anchura `b` de cualquier gálibo, en metros. */
export const RANGO_B: Rango = cerrado(0, 2);

/** La altura `h` de cada tipo de gálibo, en metros. */
export const RANGOS_H: Readonly<Record<TipoGalibo, Rango>> = {
  partes_altas: cerrado(0.1, 5),
  partes_bajas: cerrado(0, ALTURA_DE_SEPARACION),
  pantografo: { min: 4, max: 6.5, minIncluido: false, maxIncluido: false },
};

/** El rango de una coordenada de un gálibo del tipo dado. */
export function rangoDe(tipo: TipoGalibo, coordenada: Coordenada): Rango {
  return coordenada === 'b' ? RANGO_B : RANGOS_H[tipo];
}

/** ¿Está el valor dentro del rango? Un valor que no es un número no está en ninguno. */
export function enRango(valor: number, rango: Rango): boolean {
  if (!Number.isFinite(valor)) return false;
  const porEncima = rango.minIncluido ? valor >= rango.min : valor > rango.min;
  const porDebajo = rango.maxIncluido ? valor <= rango.max : valor < rango.max;
  return porEncima && porDebajo;
}
