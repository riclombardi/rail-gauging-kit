// La tabla de salientes laterales de un gálibo (SPEC.md, sección 6): las variables que admiten sus fórmulas, su tabla
// inicial y si alguna lleva k_h. Funciones puras; el cálculo está en `cinematica.ts`.
import { compilarFormula, type Valor } from '../formula';
import { VARIABLE_KH } from './datosBasicos';
import { CURVAS, type ReferenciaSalientes, type SalientesPropios, type TablaSalientes, type TablaSalientesPorAltura } from './modelo';

/** La variable radio de las fórmulas de los salientes: R. */
export const VARIABLE_RADIO = 'R';

/** Las únicas variables que admiten las fórmulas de los salientes: el radio y k_h. */
export const VARIABLES_SALIENTES: readonly string[] = [VARIABLE_RADIO, VARIABLE_KH];

/** ¿Es «mismos salientes que otro gálibo» y no una tabla propia? */
export function esReferenciaSalientes(salientes: SalientesPropios | ReferenciaSalientes): salientes is ReferenciaSalientes {
  return 'mismos_salientes_que' in salientes;
}

/** La tabla de un gálibo nuevo: dos horquillas con todo a 0. El límite, en 0, se señala hasta que se escribe. */
export function salientesIniciales(): TablaSalientes {
  return { limites: [0], filas: [{ interior: 0, exterior: 0 }, { interior: 0, exterior: 0 }] };
}

/** ¿Lleva el valor el término kh? Solo una fórmula que se lee, con kh, lo lleva. */
export function usaKhEnSaliente(valor: Valor): boolean {
  if (typeof valor !== 'string') return false;
  const compilada = compilarFormula(valor, VARIABLES_SALIENTES);
  return compilada.ok && compilada.variables.includes(VARIABLE_KH);
}

/** ¿Tiene la tabla horquillas de altura (h_CR)? */
export function tieneHorquillasAltura(salientes: SalientesPropios): salientes is TablaSalientesPorAltura {
  return 'limites_hcr' in salientes;
}

/** Las tablas de radios de unos salientes: una sola, o una por horquilla de altura, de la de menor altura a la de mayor. */
export function tablasDeRadios(salientes: SalientesPropios): TablaSalientes[] {
  return tieneHorquillasAltura(salientes) ? salientes.tablas : [salientes];
}

/** Índice de la horquilla de altura a la que pertenece h_CR: cada límite pertenece a la horquilla de abajo (`h_CR ≤ límite`). */
export function horquillaDeAltura(limites: readonly number[], hCR: number): number {
  return limites.filter((limite) => hCR > limite).length;
}

/** La tabla de radios que rige a la altura h_CR: la única, o la de su horquilla de altura. Puede no existir si la tabla está mal formada. */
export function tablaDeRadiosEn(salientes: SalientesPropios, hCR: number): TablaSalientes | undefined {
  return tieneHorquillasAltura(salientes) ? salientes.tablas[horquillaDeAltura(salientes.limites_hcr, hCR)] : salientes;
}

/** ¿Lleva kh alguna fórmula de la tabla? Entonces el gálibo necesita su tabla de k_h. */
export function usaKhEnSalientes(salientes: SalientesPropios): boolean {
  return tablasDeRadios(salientes).some((tabla) => tabla.filas.some((fila) => CURVAS.some((curva) => usaKhEnSaliente(fila[curva]))));
}
