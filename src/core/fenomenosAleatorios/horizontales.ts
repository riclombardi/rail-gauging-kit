// Lateral random phenomena (EN 15273-3, 5.2.2.3): the Δb increments that widen the reference contour at a point of height h.
import { enRadianes, factorDeFlexibilidad, parteSuperior, type DatosCaja, type ExpresionOscilacion, type Lado, type Termino, type ValorOscilacion } from './modelo';

/**
 * The T_osc value that acts on one side. Laterally, the outside of the curve uses T_osc,a and the inside T_osc,i; vertically it is the other way
 * round, because the rotation of the body moves the contour sideways towards the outside and raises it on the inside. On a straight, T_osc,a is used,
 * also vertically.
 */
export function oscilacionDelLado(valor: ValorOscilacion, direccion: 'lateral' | 'vertical', lado: Lado | null): number {
  if (lado === null) return valor.a;
  return (direccion === 'lateral') === (lado === 'exterior') ? valor.a : valor.i;
}

/**
 * Δb₁, vehicle oscillations due to track irregularities (formula 1): (s₀ / L) · T_osc · (h − h_c0)>0 if T_osc is a cant deficiency, and (s₀ / 0,4) ·
 * tan(T_osc_alfa) · (h − h_c0)>0 if it is the rotation angle of the body, like the dissymmetries (see `factorDeFlexibilidad`).
 */
export function oscilacionLateral(h: number, caja: DatosCaja, expresion: ExpresionOscilacion, valor: number): number {
  const altura = parteSuperior(h - caja.hc0);
  return expresion === 'peralte' ? (caja.s0 / caja.L) * valor * altura : factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(valor)) * altura;
}

/** Δb₂, geometric effect of the cant deviation (formula 2): (T_D / L) · h. */
export function peralteGeometricoLateral(h: number, caja: DatosCaja, TD: number): number {
  return (TD / caja.L) * h;
}

/** Δb₃, suspension effect of the cant deviation (formula 3): (s₀ / L) · T_D · (h − h_c0)>0. */
export function peralteSuspensionLateral(h: number, caja: DatosCaja, TD: number): number {
  return (caja.s0 / caja.L) * TD * parteSuperior(h - caja.hc0);
}

/** The two effects of T_D, which are always present together and are not independent, as a single term: Δb₂ + Δb₃. */
export function desviacionPeralteLateral(h: number, caja: DatosCaja, TD: number): number {
  return peralteGeometricoLateral(h, caja, TD) + peralteSuspensionLateral(h, caja, TD);
}

/**
 * Δb₄ or Δb₅, dissymmetry (formulas 5 and 6): tan(T) · (h − h_c0)>0, with T in degrees (T_charge, the load distribution, or T_susp, the suspension
 * adjustment), given for s₀ = 0,4 and scaled by s₀ / 0,4 for a more or less flexible gauge.
 */
export function disimetriaLateral(h: number, caja: DatosCaja, grados: number): number {
  return factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(grados)) * parteSuperior(h - caja.hc0);
}

/** What the lateral calculation needs at a point. */
export interface EntradaLateral {
  /** The height h_CR of the point. */
  readonly h: number;
  readonly caja: DatosCaja;
  /** The side of the curve on which the point lies; null on a straight. */
  readonly lado: Lado | null;
  readonly expresionOscilacion: ExpresionOscilacion;
  /** T_osc or T_osc_alfa, depending on the expression, on the outside and on the inside. */
  readonly oscilacion: ValorOscilacion;
  readonly Tvoie: number;
  readonly TD: number;
  /** In degrees. */
  readonly Tcharge: number;
  /** In degrees. */
  readonly Tsusp: number;
}

/** The lateral increments of the point, one per phenomenon. T_D goes as a single term (its two effects are not independent); the two dissymmetries, as two. */
export function fenomenosLaterales(e: EntradaLateral): Termino[] {
  return [
    { fenomeno: 'T_osc', valor: oscilacionLateral(e.h, e.caja, e.expresionOscilacion, oscilacionDelLado(e.oscilacion, 'lateral', e.lado)), deVia: false },
    { fenomeno: 'T_voie', valor: e.Tvoie, deVia: true },
    { fenomeno: 'T_D', valor: desviacionPeralteLateral(e.h, e.caja, e.TD), deVia: true },
    { fenomeno: 'T_charge', valor: disimetriaLateral(e.h, e.caja, e.Tcharge), deVia: false },
    { fenomeno: 'T_susp', valor: disimetriaLateral(e.h, e.caja, e.Tsusp), deVia: false },
  ];
}
