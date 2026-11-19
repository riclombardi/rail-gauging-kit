// Reglas que dan nombre a los puntos de un gálibo. El nombre no lo escribe nadie ni se guarda: la aplicación lo
// determina cada vez que cambia el gálibo, con estas reglas.
//
// - P es el punto más alto de los que tienen la mayor anchura (b máxima). Es el que se usa, por lo general, para
//   calcular el entreeje.
// - PT es el punto que delimita la cara superior del gálibo: de todos los puntos con la mayor altura (h máxima),
//   el más exterior (el de mayor b).
//
// Con puntos iguales manda el primero de la lista. Los puntos con una coordenada que no es un número se ignoran.
// Un mismo punto puede ser P y PT a la vez (un gálibo rectangular). Solo las partes altas tienen estos puntos.
import type { PuntoGalibo, TipoGalibo } from './modelo';

export const NOMBRES_PUNTO = ['P', 'PT'] as const;
export type NombrePunto = (typeof NOMBRES_PUNTO)[number];

const esFinito = (p: PuntoGalibo) => Number.isFinite(p.b) && Number.isFinite(p.h);

/** Posición del primer punto que maximiza `principal` y, entre los empatados, `secundaria`; null si no hay puntos válidos. */
function mejorPunto(puntos: readonly PuntoGalibo[], principal: 'b' | 'h', secundaria: 'b' | 'h'): number | null {
  let mejor: number | null = null;
  puntos.forEach((p, k) => {
    if (!esFinito(p)) return;
    const actual = mejor === null ? undefined : puntos[mejor];
    if (!actual || p[principal] > actual[principal] || (p[principal] === actual[principal] && p[secundaria] > actual[secundaria])) mejor = k;
  });
  return mejor;
}

/** Posición del punto P: el más alto entre los de mayor b. */
export function posicionP(puntos: readonly PuntoGalibo[]): number | null {
  return mejorPunto(puntos, 'b', 'h');
}

/** Posición del punto PT: el más exterior entre los de mayor h. */
export function posicionPT(puntos: readonly PuntoGalibo[]): number | null {
  return mejorPunto(puntos, 'h', 'b');
}

/** ¿Tiene el tipo de gálibo puntos P y PT? Solo las partes altas: en las partes bajas y en el pantógrafo no existen. */
export function tienePuntosPPT(tipo: TipoGalibo): boolean {
  return tipo === 'partes_altas';
}

/** Los nombres de cada punto, en el orden de la lista: vacío si no tiene (casi todos), `P`, `PT` o los dos; y vacío en todos si el tipo no tiene P ni PT. */
export function nombresDePuntos(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): NombrePunto[][] {
  const p = tienePuntosPPT(tipo) ? posicionP(puntos) : null;
  const pt = tienePuntosPPT(tipo) ? posicionPT(puntos) : null;
  return puntos.map((_, k): NombrePunto[] => [...(k === p ? (['P'] as const) : []), ...(k === pt ? (['PT'] as const) : [])]);
}

/**
 * El punto del eje de vía, que cierra el contorno: de b = 0 y a la altura del punto PT, la máxima del gálibo. No lo
 * escribe nadie ni se guarda: se deduce de los demás puntos. null si no hay ninguno válido o si el tipo no tiene
 * PT (partes bajas y pantógrafo), en cuyo caso el último punto se une con su simétrico.
 */
export function puntoDelEje(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): PuntoGalibo | null {
  const pt = tienePuntosPPT(tipo) ? posicionPT(puntos) : null;
  const punto = pt === null ? undefined : puntos[pt];
  return punto ? { b: 0, h: punto.h } : null;
}

/** Los puntos del gálibo, los guardados y, al final, el del eje deducido (que es el último de la tabla y del contorno). */
export function puntosCompletos(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): PuntoGalibo[] {
  const eje = puntoDelEje(puntos, tipo);
  return eje ? [...puntos, eje] : [...puntos];
}
