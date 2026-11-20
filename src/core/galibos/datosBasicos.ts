// Catálogo de los datos básicos de las reglas de un gálibo (SPEC.md, sección 6), fijos como los parámetros de vía:
// su símbolo y su unidad. Los nombres de las unidades son textos de la interfaz. Ningún valor vive aquí: los
// valores salen de la colección.
import { compilarFormula, type Valor } from '../formula';
import type { IdDato, ReferenciaDatos, DatosBasicos, TipoGalibo } from './modelo';

/** Unidad de un dato: metros, grados o ninguna. */
export type UnidadDato = 'm' | 'deg' | null;

export interface DefinicionDato {
  id: IdDato;
  /** Cómo se escribe el símbolo: base y subíndice (sin él, solo la base). */
  simbolo: { base: string; subindice: string };
  unidad: UnidadDato;
}

/** Los datos básicos en el orden de la tabla. */
export const CATALOGO_DATOS: readonly DefinicionDato[] = [
  { id: 'L', simbolo: { base: 'L', subindice: '' }, unidad: 'm' },
  { id: 'D0', simbolo: { base: 'D', subindice: '0' }, unidad: 'm' },
  { id: 'I0', simbolo: { base: 'I', subindice: '0' }, unidad: 'm' },
  { id: 'hc0', simbolo: { base: 'h', subindice: 'c0' }, unidad: 'm' },
  { id: 's0', simbolo: { base: 's', subindice: '0' }, unidad: null },
  { id: 'eta0r', simbolo: { base: 'η', subindice: '0,r' }, unidad: 'deg' },
  { id: 'Dmax', simbolo: { base: 'D', subindice: 'max' }, unidad: 'm' },
  { id: 'Imax', simbolo: { base: 'I', subindice: 'max' }, unidad: 'm' },
  { id: 'Ic', simbolo: { base: 'I', subindice: 'c' }, unidad: 'm' },
  { id: 'lnom', simbolo: { base: 'l', subindice: 'nom' }, unidad: 'm' },
  { id: 'lmax', simbolo: { base: 'l', subindice: 'max' }, unidad: 'm' },
  { id: 'Rmin', simbolo: { base: 'R', subindice: 'min' }, unidad: 'm' },
  { id: 'Rvmin', simbolo: { base: 'R', subindice: 'v min' }, unidad: 'm' },
];

/** Los datos que un tipo de gálibo puede no tener: en las partes bajas, `Ic` (la norma lo da en GEI1 y no en GI1). En los demás tipos todos son obligatorios. */
const DATOS_OPCIONALES: Record<TipoGalibo, readonly IdDato[]> = { partes_altas: [], partes_bajas: ['Ic'], pantografo: [] };

/** ¿Puede faltar el dato en un gálibo de este tipo? */
export function esDatoOpcional(tipo: TipoGalibo, id: IdDato): boolean {
  return DATOS_OPCIONALES[tipo].includes(id);
}

/** ¿Tiene tabla de k_h este tipo de gálibo? Las partes altas y bajas, no el pantógrafo. */
const TIPOS_CON_KH: Record<TipoGalibo, boolean> = { partes_altas: true, partes_bajas: true, pantografo: false };
export function tieneKh(tipo: TipoGalibo): boolean {
  return TIPOS_CON_KH[tipo];
}

/** La variable que puede llevar la fórmula de `s0`: k_h, que se escribe `kh`. */
export const VARIABLE_KH = 'kh';

/** La variable que puede llevar la fórmula de cada horquilla de la tabla de k_h: la altura h_CR, que se escribe `hCR`. */
export const VARIABLE_ALTURA = 'hCR';

/** ¿Son datos «mismos datos que otro gálibo» y no datos propios? */
export function esReferencia(datos: DatosBasicos | ReferenciaDatos): datos is ReferenciaDatos {
  return 'mismos_datos_que' in datos;
}

/** Datos básicos a 0, como los de unas reglas nuevas de un gálibo del tipo dado: la persona los escribe, y la validación los señala hasta entonces. Los opcionales empiezan sin darse. */
export function datosNulos(tipo: TipoGalibo): DatosBasicos {
  const { Ic, ...sinIc } = { L: 0, D0: 0, I0: 0, hc0: 0, s0: 0, eta0r: 0, Dmax: 0, Imax: 0, Ic: 0, lnom: 0, lmax: 0, Rmin: 0, Rvmin: 0 };
  return esDatoOpcional(tipo, 'Ic') ? sinIc : { ...sinIc, Ic };
}

/** ¿Lleva el valor (el `s0`) el término kh? Solo una fórmula que se lee, con kh, lo lleva. */
export function usaKh(valor: Valor): boolean {
  if (typeof valor !== 'string') return false;
  const compilada = compilarFormula(valor, [VARIABLE_KH]);
  return compilada.ok && compilada.variables.includes(VARIABLE_KH);
}
