// Las reglas de un gálibo en unas cotas (SPEC.md, sección 6). El cálculo cinemático mira cada punto a su altura h_CR, y en cada altura
// las reglas se simplifican: k_h y s0 son un número, y los salientes, que dependían de k_h y de h_CR, quedan en función de un solo
// parámetro, el radio (horizontal o vertical). Aquí se resuelve esa parte una sola vez por cota, para que quien calcula miles de secciones
// no la repita, y no dependa de las cotas que haya: las pone quien llama (los vértices de un gálibo de referencia, los puntos de un
// vehículo...). Recibe un gálibo resuelto, no la colección. Funciones puras.
import { valorKh, valorS0, valorSalienteConKh, valorSalienteVertical } from './cinematica';
import type { Curva, SalienteVertical } from './modelo';
import type { GaliboResuelto } from './resuelto';

export interface ReglasEnCota {
  /** La altura h_CR a la que están resueltas, en metros. */
  readonly cota: number;
  /** k_h a esa altura; null si el gálibo no tiene tabla de k_h. */
  readonly kh: number | null;
  /** s0 a esa altura: el número escrito o, si es una fórmula en kh, con el k_h de esa altura (NaN si hace falta y no hay tabla). */
  readonly s0: number;
  /** El saliente lateral por la curva (interior o exterior) a un radio horizontal R, en valor absoluto. */
  lateral(curva: Curva, radio: number): number;
  /** El saliente vertical a un radio vertical Rv, en valor absoluto; NaN si el gálibo no tiene ese saliente. */
  vertical(cual: SalienteVertical, radioVertical: number): number;
}

/** Las reglas del gálibo en una cota. */
export function reglasEnCota(galibo: GaliboResuelto, cota: number): ReglasEnCota {
  const kh = galibo.kh ? valorKh(galibo.kh, cota) : null;
  const valorDeKh = kh ?? Number.NaN;
  const verticales = galibo.salientes_verticales;
  return {
    cota,
    kh,
    s0: valorS0(galibo.datos, galibo.kh, cota),
    lateral: (curva, radio) => valorSalienteConKh(galibo.salientes, valorDeKh, curva, radio),
    vertical: (cual, radioVertical) => (verticales ? valorSalienteVertical(verticales, cual, radioVertical, cota) : Number.NaN),
  };
}

/** Las reglas del gálibo en cada una de las cotas, en el mismo orden. */
export function reglasEnCotas(galibo: GaliboResuelto, cotas: readonly number[]): ReglasEnCota[] {
  return cotas.map((cota) => reglasEnCota(galibo, cota));
}
