// The lateral projections table of a gauge (SPEC.md, section 6): the variables its formulas accept, its initial table and whether any carries k_h.
// Pure functions; the calculation is in `cinematica.ts`.
import { compilarFormula, type Valor } from '../formula';
import { VARIABLE_KH } from './datosBasicos';
import { CURVAS, type ReferenciaSalientes, type SalientesPropios, type TablaSalientes, type TablaSalientesPorAltura } from './modelo';

/** The radius variable of the projection formulas: R. */
export const VARIABLE_RADIO = 'R';

/** The only variables accepted by the projection formulas: the radius and k_h. */
export const VARIABLES_SALIENTES: readonly string[] = [VARIABLE_RADIO, VARIABLE_KH];

/** Is it «same projections as another gauge» and not an own table? */
export function esReferenciaSalientes(salientes: SalientesPropios | ReferenciaSalientes): salientes is ReferenciaSalientes {
  return 'mismos_salientes_que' in salientes;
}

/** The table of a new gauge: two brackets with everything at 0. The limit, at 0, is flagged until it is written. */
export function salientesIniciales(): TablaSalientes {
  return { limites: [0], filas: [{ interior: 0, exterior: 0 }, { interior: 0, exterior: 0 }] };
}

/** Does the value carry the term kh? Only a formula that can be read, with kh, carries it. */
export function usaKhEnSaliente(valor: Valor): boolean {
  if (typeof valor !== 'string') return false;
  const compilada = compilarFormula(valor, VARIABLES_SALIENTES);
  return compilada.ok && compilada.variables.includes(VARIABLE_KH);
}

/** Does the table have height brackets (h_CR)? */
export function tieneHorquillasAltura(salientes: SalientesPropios): salientes is TablaSalientesPorAltura {
  return 'limites_hcr' in salientes;
}

/** The radius tables of some projections: a single one, or one per height bracket, from the lowest height to the highest. */
export function tablasDeRadios(salientes: SalientesPropios): TablaSalientes[] {
  return tieneHorquillasAltura(salientes) ? salientes.tablas : [salientes];
}

/** Index of the height bracket to which h_CR belongs: each limit belongs to the lower bracket (`h_CR ≤ limit`). */
export function horquillaDeAltura(limites: readonly number[], hCR: number): number {
  return limites.filter((limite) => hCR > limite).length;
}

/** The radius table that applies at height h_CR: the only one, or that of its height bracket. It may not exist if the table is malformed. */
export function tablaDeRadiosEn(salientes: SalientesPropios, hCR: number): TablaSalientes | undefined {
  return tieneHorquillasAltura(salientes) ? salientes.tablas[horquillaDeAltura(salientes.limites_hcr, hCR)] : salientes;
}

/** Does any formula of the table carry kh? Then the gauge needs its k_h table. */
export function usaKhEnSalientes(salientes: SalientesPropios): boolean {
  return tablasDeRadios(salientes).some((tabla) => tabla.filas.some((fila) => CURVAS.some((curva) => usaKhEnSaliente(fila[curva]))));
}
