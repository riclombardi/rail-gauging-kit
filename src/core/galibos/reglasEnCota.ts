// The rules of a gauge at a height (SPEC.md, section 6). The kinematic calculation looks at each point at its height h_CR, and at each height the
// rules simplify: k_h and s0 are a number, and the formulas of the projections, which depended on k_h and h_CR, become a function of a single
// parameter, the radius (R for the lateral ones and Rv for the vertical ones). Here k_h and h_CR are substituted into the formulas once per height,
// and whoever calculates thousands of sections does not repeat it. The heights are not fixed per gauge: the caller supplies them (the vertices of a
// reference gauge, the points of a vehicle...). It receives a resolved gauge, not the collection. Pure functions.
import type { Valor } from '../formula';
import { especializarFormula, evaluarValor } from '../formula';
import { horquillaDe, valorKh, valorS0 } from './cinematica';
import { VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import { type Curva, type SalienteVertical, type SalientesPropios, type TablaSalientes, type TablaVerticales } from './modelo';
import type { GaliboResuelto } from './resuelto';
import { tablaDeRadiosEn, VARIABLE_RADIO, VARIABLES_SALIENTES } from './salientes';
import { VARIABLE_RADIO_VERTICAL, VARIABLES_VERTICALES } from './salientesVerticales';

export interface ReglasEnCota {
  /** The height h_CR at which they are resolved, in metres. */
  readonly cota: number;
  /** k_h at that height; null if the gauge has no k_h table. */
  readonly kh: number | null;
  /** s0 at that height: the written number or, if it is a formula in kh, with the k_h of that height (NaN if it is needed and there is no table). */
  readonly s0: number;
  /** The radius table of the lateral projections at that height, with k_h already substituted: its formulas only carry `R`. */
  readonly salientes: TablaSalientes;
  /** The formulas of the vertical projections with h_CR already substituted: they only carry `Rv`. They are missing if the gauge has no vertical projections. */
  readonly salientes_verticales?: TablaVerticales;
  /** The lateral projection by the curve (inside or outside) at a horizontal radius R, in absolute value. */
  lateral(curva: Curva, radio: number): number;
  /** The vertical projection at a vertical radius Rv, in absolute value; NaN if the gauge does not have that projection. */
  vertical(cual: SalienteVertical, radioVertical: number): number;
}

/**
 * The radius table that applies at that height (the height bracket of the height, if the projections have them), with k_h replaced by its value (if
 * the gauge has no k_h table, the formulas are left as they are). Without a table for that height, an empty one: all NaN.
 */
function lateralesEnCota(salientes: SalientesPropios, cota: number, kh: number | null): TablaSalientes {
  const tabla = tablaDeRadiosEn(salientes, cota) ?? { limites: [], filas: [] };
  if (kh === null) return tabla;
  const en = (valor: Valor): Valor => especializarFormula(valor, VARIABLES_SALIENTES, { [VARIABLE_KH]: kh });
  return { limites: tabla.limites, filas: tabla.filas.map((fila) => ({ interior: en(fila.interior), exterior: en(fila.exterior) })) };
}

/** The vertical formulas with h_CR replaced by the height. */
function verticalesEnCota(tabla: TablaVerticales, cota: number): TablaVerticales {
  const resultado: TablaVerticales = {};
  for (const cual of ['inferior', 'superior'] as const) {
    const valor = tabla[cual];
    if (valor !== undefined) resultado[cual] = especializarFormula(valor, VARIABLES_VERTICALES, { [VARIABLE_ALTURA]: cota });
  }
  return resultado;
}

/** The rules of the gauge at a height. */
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

/** The rules of the gauge at each of the heights, in the same order. */
export function reglasEnCotas(galibo: GaliboResuelto, cotas: readonly number[]): ReglasEnCota[] {
  return cotas.map((cota) => reglasEnCota(galibo, cota));
}

