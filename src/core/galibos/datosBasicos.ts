// Catalogue of the basic data of the rules of a gauge (SPEC.md, section 6), fixed like the track parameters: their symbol and their unit. The names
// of the units are interface texts. No value lives here: the values come from the collection.
import { compilarFormula, type Valor } from '../formula';
import type { IdDato, ReferenciaDatos, DatosBasicos, TipoGalibo } from './modelo';

/** Unit of a datum: metres, degrees or none. */
export type UnidadDato = 'm' | 'deg' | null;

export interface DefinicionDato {
  id: IdDato;
  /** How the symbol is written: base and subscript (without it, only the base). */
  simbolo: { base: string; subindice: string };
  unidad: UnidadDato;
}

/** The basic data in the order of the table. */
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

/** The data that a type of gauge may not have: in the lower parts, `Ic` (the standard gives it for GEI1 and not for GI1). In the other types all are mandatory. */
const DATOS_OPCIONALES: Record<TipoGalibo, readonly IdDato[]> = { partes_altas: [], partes_bajas: ['Ic'], pantografo: [] };

/** May the datum be missing in a gauge of this type? */
export function esDatoOpcional(tipo: TipoGalibo, id: IdDato): boolean {
  return DATOS_OPCIONALES[tipo].includes(id);
}

/** Does this type of gauge have a k_h table? The upper and lower parts, not the pantograph. */
const TIPOS_CON_KH: Record<TipoGalibo, boolean> = { partes_altas: true, partes_bajas: true, pantografo: false };
export function tieneKh(tipo: TipoGalibo): boolean {
  return TIPOS_CON_KH[tipo];
}

/** The variable that the formula of `s0` may carry: k_h, written `kh`. */
export const VARIABLE_KH = 'kh';

/** The variable that the formula of each bracket of the k_h table may carry: the height h_CR, written `hCR`. */
export const VARIABLE_ALTURA = 'hCR';

/** Are the data «same data as another gauge» and not own data? */
export function esReferencia(datos: DatosBasicos | ReferenciaDatos): datos is ReferenciaDatos {
  return 'mismos_datos_que' in datos;
}

/**
 * Basic data at 0, like those of new rules of a gauge of the given type: the person writes them, and the validation flags them until then. The
 * optional ones start not given.
 */
export function datosNulos(tipo: TipoGalibo): DatosBasicos {
  const { Ic, ...sinIc } = { L: 0, D0: 0, I0: 0, hc0: 0, s0: 0, eta0r: 0, Dmax: 0, Imax: 0, Ic: 0, lnom: 0, lmax: 0, Rmin: 0, Rvmin: 0 };
  return esDatoOpcional(tipo, 'Ic') ? sinIc : { ...sinIc, Ic };
}

/** Does the value (the `s0`) carry the term kh? Only a formula that can be read, with kh, carries it. */
export function usaKh(valor: Valor): boolean {
  if (typeof valor !== 'string') return false;
  const compilada = compilarFormula(valor, [VARIABLE_KH]);
  return compilada.ok && compilada.variables.includes(VARIABLE_KH);
}
