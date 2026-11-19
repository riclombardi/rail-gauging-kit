// Catálogo de los parámetros de vía y de los criterios de los que dependen (SPEC.md, sección 6). Ambos son
// fijos: el cálculo necesita todos los parámetros, y los valores solo se distinguen por el tipo de vía, el
// lado y la velocidad, así que una colección guarda los valores de cada parámetro pero no puede añadir,
// quitar ni renombrar parámetros ni criterios. Aquí solo está su identidad, cómo se escribe el símbolo de cada
// parámetro y su unidad; los nombres son textos de la interfaz y van en los ficheros de traducción. Ningún
// valor normativo vive aquí.
import type { Criterio } from './modelo';

/**
 * Los criterios, en el orden en que aparecen en la tabla y en los árboles (tipo de vía, lado y, por debajo,
 * velocidad). Los valores de lista se escriben de izquierda a derecha como se ven en las cabeceras.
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

/** Posición de un criterio en el catálogo, que es el orden en que aparecen en un árbol. */
export function ordenDeCriterio(id: string): number {
  const i = CRITERIOS.findIndex((c) => c.id === id);
  return i === -1 ? Infinity : i;
}

/** Cómo se escribe un símbolo en notación matemática: base y subíndice. */
export interface Simbolo {
  base: string;
  subindice: string;
}

/** Unidad de los valores del parámetro: metros o grados sexagesimales. */
export type Unidad = 'm' | 'deg';

/**
 * Grupo de descripción: varios parámetros seguidos del catálogo que comparten una descripción común (en
 * el editor, una celda que los abarca) y tienen cada uno la suya al lado. Es una clave de traducción
 * (`parametrosVia.grupos.<grupo>`).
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

/** Posición de un parámetro en el catálogo, para mostrarlos siempre en el mismo orden. */
export function ordenEnCatalogo(id: string): number {
  const i = CATALOGO_PARAMETROS_VIA.findIndex((d) => d.id === id);
  return i === -1 ? Infinity : i;
}
