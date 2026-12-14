// Catalogue of the track parameters and of the criteria they depend on (SPEC.md, section 6). Both are fixed: the calculation needs all the
// parameters, and the values are only distinguished by track type, side and speed, so a collection stores the values of each parameter but cannot
// add, remove or rename parameters or criteria. Only their identity is here, how the symbol of each parameter is written and its unit; the names are
// interface texts and live in the translation files. No normative value lives here.
import type { Criterio } from './modelo';

/**
 * The criteria, in the order in which they appear in the table and in the trees (track type, side and, below, speed). List values are written from
 * left to right as seen in the headers.
 */
export const CRITERIOS: readonly Criterio[] = [
  { id: 'tipo_via', tipo: 'lista', valores: ['balasto_mal', 'balasto_bueno', 'sin_balasto'] },
  { id: 'lado', tipo: 'lista', valores: ['interior', 'exterior'] },
  { id: 'V', tipo: 'intervalos', unidad: 'km/h', minimo: 0 },
];

const CRITERIO_POR_ID = new Map(CRITERIOS.map((c) => [c.id, c]));

export function criterioDe(id: string): Criterio | undefined {
  return CRITERIO_POR_ID.get(id);
}

/** Position of a criterion in the catalogue, which is the order in which they appear in a tree. */
export function ordenDeCriterio(id: string): number {
  const i = CRITERIOS.findIndex((c) => c.id === id);
  return i === -1 ? Infinity : i;
}

/** How a symbol is written in mathematical notation: base and subscript. */
export interface Simbolo {
  base: string;
  subindice: string;
}

/** Unit of the values of the parameter: metres or sexagesimal degrees. */
export type Unidad = 'm' | 'deg';

/**
 * Description group: several consecutive parameters of the catalogue that share a common description (in the editor, a cell spanning them) and each
 * have their own next to it. It is a translation key (`parametrosVia.grupos.<group>`).
 */
export type GrupoDescripcion = 'desplazamientoVertical' | 'oscilaciones';

export interface DefinicionParametro {
  id: string;
  simbolo: Simbolo;
  unidad: Unidad;
  grupo?: GrupoDescripcion;
}

export const CATALOGO_PARAMETROS_VIA: readonly DefinicionParametro[] = [
  { id: 'T_voie', simbolo: { base: 'T', subindice: 'voie' }, unidad: 'm' },
  { id: 'T_No', simbolo: { base: 'T', subindice: 'N,o' }, unidad: 'm', grupo: 'desplazamientoVertical' },
  { id: 'T_Nu_a', simbolo: { base: 'T', subindice: 'N,u(a)' }, unidad: 'm', grupo: 'desplazamientoVertical' },
  { id: 'T_Nu_na', simbolo: { base: 'T', subindice: 'N,u(na)' }, unidad: 'm', grupo: 'desplazamientoVertical' },
  { id: 'T_D', simbolo: { base: 'T', subindice: 'D' }, unidad: 'm' },
  { id: 'T_osc', simbolo: { base: 'T', subindice: 'osc' }, unidad: 'm', grupo: 'oscilaciones' },
  { id: 'T_osc_alfa', simbolo: { base: 'T', subindice: 'osc(α)' }, unidad: 'deg', grupo: 'oscilaciones' },
  { id: 'T_charge', simbolo: { base: 'T', subindice: 'charge' }, unidad: 'deg' },
  { id: 'T_susp', simbolo: { base: 'T', subindice: 'susp' }, unidad: 'deg' },
];

const POR_ID = new Map(CATALOGO_PARAMETROS_VIA.map((d) => [d.id, d]));

export function definicionDe(id: string): DefinicionParametro | undefined {
  return POR_ID.get(id);
}

/** Position of a parameter in the catalogue, to always show them in the same order. */
export function ordenEnCatalogo(id: string): number {
  const i = CATALOGO_PARAMETROS_VIA.findIndex((d) => d.id === id);
  return i === -1 ? Infinity : i;
}
