// Catálogo de los parámetros de vía (SPEC.md, sección 6). Los parámetros son fijos: el cálculo los
// necesita todos, así que una colección guarda los valores de cada uno pero no puede añadir, quitar ni
// renombrar parámetros. Aquí solo está su identidad, cómo se escribe su símbolo y su unidad; las
// descripciones son textos de la interfaz y van en los ficheros de traducción. Ningún valor normativo vive aquí.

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
