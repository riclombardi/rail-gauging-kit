// Las reglas de un gálibo en una cota (SPEC.md, sección 6). El cálculo cinemático mira cada punto a su altura h_CR, y en cada altura
// las reglas se simplifican: k_h y s0 son un número, y las fórmulas de los salientes, que dependían de k_h y de h_CR, quedan en función de
// un solo parámetro, el radio (R en los laterales y Rv en los verticales). Aquí se sustituyen k_h y h_CR en las fórmulas una sola vez por
// cota, y quien calcula miles de secciones no lo repite. Las cotas no se fijan por gálibo: las pone quien llama (los vértices de un
// gálibo de referencia, los puntos de un vehículo...). Recibe un gálibo resuelto, no la colección. Funciones puras.
import type { Valor } from '../formula';
import { especializarFormula, evaluarValor } from '../formula';
import { horquillaDe, valorKh, valorS0 } from './cinematica';
import { VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import { type Curva, type SalienteVertical, type SalientesPropios, type TablaSalientes, type TablaVerticales } from './modelo';
import type { GaliboResuelto } from './resuelto';
import { tablaDeRadiosEn, VARIABLE_RADIO, VARIABLES_SALIENTES } from './salientes';
import { VARIABLE_RADIO_VERTICAL, VARIABLES_VERTICALES } from './salientesVerticales';

export interface ReglasEnCota {
  /** La altura h_CR a la que están resueltas, en metros. */
  readonly cota: number;
  /** k_h a esa altura; null si el gálibo no tiene tabla de k_h. */
  readonly kh: number | null;
  /** s0 a esa altura: el número escrito o, si es una fórmula en kh, con el k_h de esa altura (NaN si hace falta y no hay tabla). */
  readonly s0: number;
  /** La tabla de radios de los salientes laterales a esa altura, con k_h ya sustituido: sus fórmulas solo llevan `R`. */
  readonly salientes: TablaSalientes;
  /** Las fórmulas de los salientes verticales con h_CR ya sustituida: solo llevan `Rv`. Faltan si el gálibo no tiene salientes verticales. */
  readonly salientes_verticales?: TablaVerticales;
  /** El saliente lateral por la curva (interior o exterior) a un radio horizontal R, en valor absoluto. */
  lateral(curva: Curva, radio: number): number;
  /** El saliente vertical a un radio vertical Rv, en valor absoluto; NaN si el gálibo no tiene ese saliente. */
  vertical(cual: SalienteVertical, radioVertical: number): number;
}

/**
 * La tabla de radios que rige a esa altura (la horquilla de altura de la cota, si los salientes las tienen), con k_h sustituido por
 * su valor (si el gálibo no tiene tabla de k_h, se dejan las fórmulas como están). Sin tabla para esa altura, una vacía: todo NaN.
 */
function lateralesEnCota(salientes: SalientesPropios, cota: number, kh: number | null): TablaSalientes {
  const tabla = tablaDeRadiosEn(salientes, cota) ?? { limites: [], filas: [] };
  if (kh === null) return tabla;
  const en = (valor: Valor): Valor => especializarFormula(valor, VARIABLES_SALIENTES, { [VARIABLE_KH]: kh });
  return { limites: tabla.limites, filas: tabla.filas.map((fila) => ({ interior: en(fila.interior), exterior: en(fila.exterior) })) };
}

/** Las fórmulas verticales con h_CR sustituida por la cota. */
function verticalesEnCota(tabla: TablaVerticales, cota: number): TablaVerticales {
  const resultado: TablaVerticales = {};
  for (const cual of ['inferior', 'superior'] as const) {
    const valor = tabla[cual];
    if (valor !== undefined) resultado[cual] = especializarFormula(valor, VARIABLES_VERTICALES, { [VARIABLE_ALTURA]: cota });
  }
  return resultado;
}

/** Las reglas del gálibo en una cota. */
export function reglasEnCota(galibo: GaliboResuelto, cota: number): ReglasEnCota {
  const kh = galibo.kh ? valorKh(galibo.kh, cota) : null;
  const laterales = lateralesEnCota(galibo.salientes, cota, kh);
  const verticales = galibo.salientes_verticales ? verticalesEnCota(galibo.salientes_verticales, cota) : undefined;
  return {
    cota,
    kh,
    s0: valorS0(galibo.datos, galibo.kh, cota),
    salientes: laterales,
    ...(verticales ? { salientes_verticales: verticales } : {}),
    lateral: (curva, radio) => {
      const fila = laterales.filas[horquillaDe(laterales.limites, radio)];
      return fila ? evaluarValor(fila[curva], { [VARIABLE_RADIO]: radio }) : Number.NaN;
    },
    vertical: (cual, radioVertical) => {
      const valor = verticales?.[cual];
      return valor === undefined ? Number.NaN : evaluarValor(valor, { [VARIABLE_RADIO_VERTICAL]: radioVertical });
    },
  };
}

/** Las reglas del gálibo en cada una de las cotas, en el mismo orden. */
export function reglasEnCotas(galibo: GaliboResuelto, cotas: readonly number[]): ReglasEnCota[] {
  return cotas.map((cota) => reglasEnCota(galibo, cota));
}

