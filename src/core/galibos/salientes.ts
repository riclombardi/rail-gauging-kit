// La tabla de salientes laterales de un gálibo (SPEC.md, sección 6): las variables que admiten sus fórmulas, su tabla
// inicial y si alguna lleva k_h. Funciones puras; el cálculo está en `cinematica.ts`.
import { compilarFormula, type Valor } from '../formula';
import { VARIABLE_KH } from './datosBasicos';
import { CURVAS, type ReferenciaSalientes, type TablaSalientes } from './modelo';

/** La variable radio de las fórmulas de los salientes: R. */
export const VARIABLE_RADIO = 'R';

/** Las únicas variables que admiten las fórmulas de los salientes: el radio y k_h. */
export const VARIABLES_SALIENTES: readonly string[] = [VARIABLE_RADIO, VARIABLE_KH];

/** ¿Es «mismos salientes que otro gálibo» y no una tabla propia? */
export function esReferenciaSalientes(salientes: TablaSalientes | ReferenciaSalientes): salientes is ReferenciaSalientes {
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

/** ¿Lleva kh alguna fórmula de la tabla? Entonces el gálibo necesita su tabla de k_h. */
export function usaKhEnSalientes(tabla: TablaSalientes): boolean {
  return tabla.filas.some((fila) => CURVAS.some((curva) => usaKhEnSaliente(fila[curva])));
}
