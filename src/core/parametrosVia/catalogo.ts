// Catálogo de los parámetros de vía (SPEC.md, sección 6). Los parámetros son fijos: el cálculo los
// necesita todos, así que una colección guarda los valores de cada uno pero no puede añadir, quitar ni
// renombrar parámetros. Aquí solo está su identidad y cómo se escribe su símbolo; las descripciones son
// textos de la interfaz y van en los ficheros de traducción. Ningún valor normativo vive aquí.

/**
 * Cómo se escribe un símbolo en notación matemática: base, subíndice, un añadido detrás (como «(α)») y,
 * debajo, una nota que distingue dos parámetros con el mismo símbolo. La nota es una clave de traducción
 * (`parametrosVia.notas.<nota>`), porque es texto de la interfaz.
 */
export interface Simbolo {
  base: string;
  subindice: string;
  sufijo?: string;
  nota?: 'solidario' | 'no_solidario';
}

export interface DefinicionParametro {
  id: string;
  simbolo: Simbolo;
}

export const CATALOGO_PARAMETROS_VIA: readonly DefinicionParametro[] = [
  { id: 'T_voie', simbolo: { base: 'T', subindice: 'voie' } },
  { id: 'T_No', simbolo: { base: 'T', subindice: 'N,o' } },
  { id: 'T_Nu_a', simbolo: { base: 'T', subindice: 'N,u', nota: 'solidario' } },
  { id: 'T_Nu_na', simbolo: { base: 'T', subindice: 'N,u', nota: 'no_solidario' } },
  { id: 'T_D', simbolo: { base: 'T', subindice: 'D' } },
  { id: 'T_osc', simbolo: { base: 'T', subindice: 'osc' } },
  { id: 'T_osc_alfa', simbolo: { base: 'T', subindice: 'osc', sufijo: '(α)' } },
  { id: 'T_charge', simbolo: { base: 'T', subindice: 'charge' } },
  { id: 'T_susp', simbolo: { base: 'T', subindice: 'susp' } },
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
