// The matrix of rules per point of a gauge (SPEC.md, section 6): for each point of the reference contour, the associated rules already resolved at
// its height (`reglasEnCota`) and what is only known by looking at the point inside the contour, which is not a property of the whole gauge. Today
// that is whether the point is the **PT** and its **exposure**: whether the point is exposed upwards or downwards, that is, whether moving from it in
// that direction leaves the reference contour. Whoever needs to know whether a point is exposed asks here; the exposure rule does not leave this
// module. Pure functions.
import type { PuntoGalibo, TipoGalibo } from './modelo';
import { nombresDePuntos, puntosCompletos } from './reglas';
import { reglasEnCota, type ReglasEnCota } from './reglasEnCota';
import type { GaliboResuelto } from './resuelto';

/** The rules of a gauge at one of its points: those of its height, and the information of the point in the contour. */
export interface ReglasEnPunto extends ReglasEnCota {
  /** The lateral coordinate b of the point in the stored half of the contour; 0 at the axis point. The mirror point inherits everything else. */
  readonly b: number;
  /** Whether the point is the PT (also if it is P and PT at once): the roll effects only count there. */
  readonly esPT: boolean;
  /** Whether moving upwards from the point leaves the reference contour. */
  readonly expuestoArriba: boolean;
  /** Whether moving downwards from the point leaves the reference contour. */
  readonly expuestoAbajo: boolean;
}

interface Exposicion {
  arriba: boolean;
  abajo: boolean;
}

/**
 * Is the point (with coordinate `b`) exposed towards the side of `vecino`, the next point in that direction? If b decreases towards that side, yes;
 * if it increases, no; if it stays constant, only if towards the opposite side (`contrario`) it increases. Without a neighbour, it cannot be said:
 * no.
 */
function expuestoHacia(b: number, vecino: PuntoGalibo | undefined, contrario: PuntoGalibo | undefined): boolean {
  if (!vecino) return false;
  if (vecino.b < b) return true;
  if (vecino.b > b) return false;
  return contrario !== undefined && contrario.b > b;
}

/**
 * Upper parts: the points go from bottom to top (the previous one is the lower one and the next one the upper one). The first is always considered
 * exposed downwards and the last (the axis one) upwards; the others, by the behaviour of b towards their neighbours.
 */
function exposicionDePartesAltas(puntos: readonly PuntoGalibo[]): Exposicion[] {
  const ultimo = puntos.length - 1;
  return puntos.map((p, k) => {
    const abajo = puntos[k - 1];
    const arriba = puntos[k + 1];
    return { arriba: k === ultimo || expuestoHacia(p.b, arriba, abajo), abajo: k === 0 || expuestoHacia(p.b, abajo, arriba) };
  });
}

/** Lower parts: the contour faces downwards, and all its points are considered exposed downwards and none upwards. */
const exposicionDePartesBajas = (puntos: readonly PuntoGalibo[]): Exposicion[] => puntos.map(() => ({ arriba: false, abajo: true }));

/** The pantograph has no vertical projections, for the moment: no point is exposed. */
const exposicionDelPantografo = (puntos: readonly PuntoGalibo[]): Exposicion[] => puntos.map(() => ({ arriba: false, abajo: false }));

const EXPOSICION: Readonly<Record<TipoGalibo, (puntos: readonly PuntoGalibo[]) => Exposicion[]>> = {
  partes_altas: exposicionDePartesAltas,
  partes_bajas: exposicionDePartesBajas,
  pantografo: exposicionDelPantografo,
};

/**
 * The rules of the gauge at each point of the stored half of the contour, in table order and, at the end, the axis point if there is one
 * (`puntosCompletos`). A point exposed on both sides is still a single entry, with both fields active.
 */
export function reglasEnPuntos(galibo: GaliboResuelto): ReglasEnPunto[] {
  const puntos = puntosCompletos(galibo.puntos, galibo.tipo);
  const exposicion = EXPOSICION[galibo.tipo](puntos);
  const nombres = nombresDePuntos(galibo.puntos, galibo.tipo); // the axis point, if there is one, has no name
  const porAltura = new Map<number, ReglasEnCota>();
  const reglasEn = (h: number): ReglasEnCota => {
    let r = porAltura.get(h);
    if (!r) porAltura.set(h, (r = reglasEnCota(galibo, h)));
    return r;
  };
  return puntos.map((p, k) => ({ ...reglasEn(p.h), b: p.b, esPT: nombres[k]?.includes('PT') ?? false, expuestoArriba: exposicion[k]!.arriba, expuestoAbajo: exposicion[k]!.abajo }));
}
