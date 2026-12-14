// Vertical random phenomena (EN 15273-3, 5.2.3.3): the track displacements (T_N), which affect the points exposed upwards or downwards, and the roll
// effects, which only count at the PT point.
import { oscilacionDelLado } from './horizontales';
import { enRadianes, factorDeFlexibilidad, type DatosCaja, type ExpresionOscilacion, type Lado, type Termino, type ValorOscilacion } from './modelo';

/**
 * Δh₁, vehicle oscillations (formula 8) at the PT point, with lateral coordinate b_PT: b_PT · (s₀ / L) · T_osc, or b_PT · (s₀ / 0,4) ·
 * tan(T_osc_alfa) if T_osc is the rotation angle of the body.
 */
export function oscilacionVertical(bPT: number, caja: DatosCaja, expresion: ExpresionOscilacion, valor: number): number {
  return expresion === 'peralte' ? bPT * (caja.s0 / caja.L) * valor : bPT * factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(valor));
}

/**
 * The geometric effect of the cant deviation at the PT point (formulas 9 to 12). The centre of rotation is on the lower rail. With positive cant, the
 * outside of the curve has (b_PT + L/2)·T_D/L (9) and the inside (b_PT − L/2)·T_D/L (10); with negative cant, they are swapped (11 and 12). On a
 * straight the larger of (9) and (10) is taken. A negative effect is neglected and limited to 0. The sign of the cant only chooses the formulas: the
 * side is given by the sign of the radius.
 */
export function peralteGeometricoVertical(bPT: number, L: number, TD: number, lado: Lado | null, peralteNegativo: boolean): number {
  const hacia = (bPT + L / 2) * (TD / L); // (9) and (11)
  const desde = (bPT - L / 2) * (TD / L); // (10) and (12)
  if (lado === null) return Math.max(hacia, desde, 0);
  const conSuma = peralteNegativo ? lado === 'interior' : lado === 'exterior';
  return conSuma ? hacia : Math.max(desde, 0);
}

/** Δh₂, suspension effect of the cant deviation (formula 13): s₀ · b_PT · T_D / L. */
export function peralteSuspensionVertical(bPT: number, caja: DatosCaja, TD: number): number {
  return caja.s0 * bPT * (TD / caja.L);
}

/** The two effects of T_D at the PT, always present together and not independent, as a single term: the geometric one, limited to 0, plus the suspension one. */
export function desviacionPeralteVertical(bPT: number, caja: DatosCaja, TD: number, lado: Lado | null, peralteNegativo: boolean): number {
  return peralteGeometricoVertical(bPT, caja.L, TD, lado, peralteNegativo) + peralteSuspensionVertical(bPT, caja, TD);
}

/**
 * Δh₃ or Δh₄, vehicle dissymmetry at the PT (formulas 14 and 15): b_PT · tan(T), with T in degrees (T_charge, the load distribution, or T_susp, the
 * suspension adjustment). Like the other body rotation angles, they are given for s₀ = 0,4 and scaled by s₀ / 0,4.
 */
export function disimetriaVertical(bPT: number, caja: DatosCaja, grados: number): number {
  return bPT * factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(grados));
}

/** What the vertical calculation needs at a point. */
export interface EntradaVertical {
  readonly caja: DatosCaja;
  /** The side of the curve on which the point lies; null on a straight. */
  readonly lado: Lado | null;
  readonly expuestoArriba: boolean;
  readonly expuestoAbajo: boolean;
  /** Whether the point is the PT (also if it is P and PT at once). The roll effects only count there. */
  readonly esPT: boolean;
  /** The lateral coordinate b of the point, in absolute value: b_PT if it is the PT. */
  readonly b: number;
  /** Whether the cant is negative: the body is tilted towards the outside of the curve. */
  readonly peralteNegativo: boolean;
  readonly expresionOscilacion: ExpresionOscilacion;
  readonly oscilacion: ValorOscilacion;
  readonly TD: number;
  /** In degrees. */
  readonly Tcharge: number;
  /** In degrees. */
  readonly Tsusp: number;
  /** T_N,o, the upward movement due to track maintenance. */
  readonly TNo: number;
  /** T_N,u, the downward movement, with the value that corresponds to the obstacle (attached to the track or not). */
  readonly TNu: number;
}

/** The vertical increments of a point, in the direction in which they move it: upwards if it is exposed upwards, and downwards if it is exposed downwards. */
export interface IncrementosVerticales {
  readonly arriba: Termino[];
  readonly abajo: Termino[];
}

export function fenomenosVerticales(e: EntradaVertical): IncrementosVerticales {
  const arriba: Termino[] = [];
  if (e.expuestoArriba) {
    arriba.push({ fenomeno: 'T_No', valor: e.TNo, deVia: true });
    if (e.esPT) {
      arriba.push({ fenomeno: 'T_osc', valor: oscilacionVertical(e.b, e.caja, e.expresionOscilacion, oscilacionDelLado(e.oscilacion, 'vertical', e.lado)), deVia: false });
      arriba.push({ fenomeno: 'T_D', valor: desviacionPeralteVertical(e.b, e.caja, e.TD, e.lado, e.peralteNegativo), deVia: true });
      arriba.push({ fenomeno: 'T_charge', valor: disimetriaVertical(e.b, e.caja, e.Tcharge), deVia: false });
      arriba.push({ fenomeno: 'T_susp', valor: disimetriaVertical(e.b, e.caja, e.Tsusp), deVia: false });
    }
  }
  const abajo: Termino[] = e.expuestoAbajo ? [{ fenomeno: 'T_Nu', valor: e.TNu, deVia: true }] : [];
  return { arriba, abajo };
}
