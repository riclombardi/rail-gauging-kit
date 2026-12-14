// Rules that give names to the points of a gauge. Nobody writes the name and it is not stored: the application determines it every time the gauge
// changes, with these rules.
//
// - P is the highest of the points that have the greatest width (maximum b). It is generally the one used to calculate the track spacing.
// - PT is the point that delimits the top face of the gauge: of all the points with the greatest height (maximum h), the outermost one (the one with
// the greatest b).
//
// With equal points the first in the list wins. Points with a coordinate that is not a number are ignored. The same point can be P and PT at once (a
// rectangular gauge). Only the upper parts have these points.
import type { PuntoGalibo, TipoGalibo } from './modelo';

export const NOMBRES_PUNTO = ['P', 'PT'] as const;
export type NombrePunto = (typeof NOMBRES_PUNTO)[number];

const esFinito = (p: PuntoGalibo) => Number.isFinite(p.b) && Number.isFinite(p.h);

/** Position of the first point that maximises `principal` and, among ties, `secundaria`; null if there are no valid points. */
function mejorPunto(puntos: readonly PuntoGalibo[], principal: 'b' | 'h', secundaria: 'b' | 'h'): number | null {
  let mejor: number | null = null;
  puntos.forEach((p, k) => {
    if (!esFinito(p)) return;
    const actual = mejor === null ? undefined : puntos[mejor];
    if (!actual || p[principal] > actual[principal] || (p[principal] === actual[principal] && p[secundaria] > actual[secundaria])) mejor = k;
  });
  return mejor;
}

/** Position of point P: the highest among those with the greatest b. */
export function posicionP(puntos: readonly PuntoGalibo[]): number | null {
  return mejorPunto(puntos, 'b', 'h');
}

/** Position of point PT: the outermost among those with the greatest h. */
export function posicionPT(puntos: readonly PuntoGalibo[]): number | null {
  return mejorPunto(puntos, 'h', 'b');
}

/** Does the gauge type have P and PT points? Only the upper parts: in the lower parts and the pantograph they do not exist. */
export function tienePuntosPPT(tipo: TipoGalibo): boolean {
  return tipo === 'partes_altas';
}

/** The names of each point, in list order: empty if it has none (almost all), `P`, `PT` or both; and empty for all if the type has neither P nor PT. */
export function nombresDePuntos(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): NombrePunto[][] {
  const p = tienePuntosPPT(tipo) ? posicionP(puntos) : null;
  const pt = tienePuntosPPT(tipo) ? posicionPT(puntos) : null;
  return puntos.map((_, k): NombrePunto[] => [...(k === p ? (['P'] as const) : []), ...(k === pt ? (['PT'] as const) : [])]);
}

/**
 * The track axis point, which closes the contour: at b = 0 and at the height of the PT point, the maximum of the gauge. Nobody writes it and it is
 * not stored: it is deduced from the other points. null if there is no valid one or if the type has no PT (lower parts and pantograph), in which case
 * the last point is joined to its mirror image.
 */
export function puntoDelEje(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): PuntoGalibo | null {
  const pt = tienePuntosPPT(tipo) ? posicionPT(puntos) : null;
  const punto = pt === null ? undefined : puntos[pt];
  return punto ? { b: 0, h: punto.h } : null;
}

/** The points of the gauge, the stored ones and, at the end, the deduced axis point (which is the last one of the table and of the contour). */
export function puntosCompletos(puntos: readonly PuntoGalibo[], tipo: TipoGalibo): PuntoGalibo[] {
  const eje = puntoDelEje(puntos, tipo);
  return eje ? [...puntos, eje] : [...puntos];
}
