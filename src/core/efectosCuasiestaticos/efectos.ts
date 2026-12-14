// Quasi-static effects of EN 15273-3 (SPEC.md, section 6): how far a point of the reference contour moves because of the tilt of the vehicle body in
// a curve, in the two situations that must always be studied. At maximum speed there is **cant deficiency** (I) and the body tilts towards the
// outside of the curve; with the vehicle stopped there is **cant excess** (D), which equals the absolute value of the cant, and the body tilts
// towards the side of the lower rail. These are physical laws: the formulas live in the program and the user does not edit them. This module only has
// the formulas, over numbers, and knows nothing about gauges, sections or methods. Pure functions.
import { parteSuperior } from '../fenomenosAleatorios/modelo';

/** One side of the track axis, looking in the direction of travel. */
export type LadoCaja = 'derecha' | 'izquierda';

/** The gauge data used by the formulas, at the height of the point, in metres: L, s₀, h_c0 and the reference values D₀ and I₀. */
export interface DatosCajaCuasiestatica {
  readonly L: number;
  readonly s0: number;
  readonly hc0: number;
  readonly D0: number;
  readonly I0: number;
}

/** The sides towards which the body tilts in each situation; null if there is no tilt in that situation (or the direction is unknown). */
export interface Inclinaciones {
  /** With the vehicle stopped (cant excess): towards the side of the lower rail. */
  readonly exceso: LadoCaja | null;
  /** At maximum speed (cant deficiency): towards the outside of the curve. */
  readonly insuficiencia: LadoCaja | null;
}

const opuesto = (lado: LadoCaja): LadoCaja => (lado === 'derecha' ? 'izquierda' : 'derecha');

/**
 * Which side the body tilts towards. In a curve, with the deficiency, towards the outside; with the excess, towards the inside if the cant is
 * positive (the outer rail is raised) and towards the outside if it is negative: the sign of the cant only gives its orientation with respect to the
 * inside and the outside of the curve, and the formulas use its absolute value. On a straight there is no outside; with cant, the lower rail is the
 * right one if it is positive and the left one if it is negative, as if it were a curve to the right.
 */
export function inclinaciones(interior: LadoCaja | null, peralte: number): Inclinaciones {
  if (interior === null) return { exceso: peralte === 0 ? null : peralte > 0 ? 'derecha' : 'izquierda', insuficiencia: null };
  return { exceso: peralte < 0 ? opuesto(interior) : interior, insuficiencia: opuesto(interior) };
}

/**
 * Lateral qs effect of one cause, formulas (17) and (18): (s₀ / L) · (D − D₀)>0 · (h − h_c0)>0, with `valor` and `referencia` the excess D and D₀, or
 * the deficiency I and I₀.
 */
export function lateralDeUnaCausa(h: number, caja: DatosCajaCuasiestatica, valor: number, referencia: number): number {
  return (caja.s0 / caja.L) * parteSuperior(valor - referencia) * parteSuperior(h - caja.hc0);
}

/** Vertical Δh_PT effect of one cause at the PT, with coordinate b_PT, formulas (35) to (38): b_PT · (s₀ / L) · (I − I₀)>0, or with D and D₀. */
export function verticalDeUnaCausa(bPT: number, caja: DatosCajaCuasiestatica, valor: number, referencia: number): number {
  return bPT * (caja.s0 / caja.L) * parteSuperior(valor - referencia);
}

/** What the calculation needs at a point. */
export interface EntradaCuasiestatica {
  readonly caja: DatosCajaCuasiestatica;
  readonly inclinaciones: Inclinaciones;
  /** The side of the track axis on which the point lies. */
  readonly lado: LadoCaja;
  /** Cant excess D, in metres: the absolute value of the cant. */
  readonly D: number;
  /** Cant deficiency I, in metres. */
  readonly I: number;
}

/**
 * The lateral effect at a point of height h, outwards. Each cause acts on the side towards which the body tilts: the deficiency on the outside
 * (formula 18) and the excess on the side of the lower rail (formula 17). If both fall on the same side (negative cant) they are two alternative
 * situations, the vehicle at its maximum speed or stopped, and the larger one counts.
 */
export function efectoLateral(e: EntradaCuasiestatica, h: number): number {
  const exceso = e.inclinaciones.exceso === e.lado ? lateralDeUnaCausa(h, e.caja, e.D, e.caja.D0) : 0;
  const insuficiencia = e.inclinaciones.insuficiencia === e.lado ? lateralDeUnaCausa(h, e.caja, e.I, e.caja.I0) : 0;
  return Math.max(exceso, insuficiencia);
}

/**
 * The vertical effect at the PT, upwards. The tilt raises the PT on the side opposite to the tilt: with deficiency (the body tilts towards the
 * outside), the inside (formulas 35 and 36); with excess, the side opposite to the lower rail (formulas 37 and 38). If both fall on the same side,
 * the larger one counts.
 */
export function efectoVertical(e: EntradaCuasiestatica, bPT: number): number {
  const elevaPorExceso = e.inclinaciones.exceso !== null && opuesto(e.inclinaciones.exceso) === e.lado;
  const elevaPorInsuficiencia = e.inclinaciones.insuficiencia !== null && opuesto(e.inclinaciones.insuficiencia) === e.lado;
  const exceso = elevaPorExceso ? verticalDeUnaCausa(bPT, e.caja, e.D, e.caja.D0) : 0;
  const insuficiencia = elevaPorInsuficiencia ? verticalDeUnaCausa(bPT, e.caja, e.I, e.caja.I0) : 0;
  return Math.max(exceso, insuficiencia);
}
