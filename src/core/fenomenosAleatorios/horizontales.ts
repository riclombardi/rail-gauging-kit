// Fenómenos aleatorios laterales (EN 15273-3, 5.2.2.3): los incrementos Δb que ensanchan el contorno de referencia en un punto de altura h.
import { enRadianes, factorDeFlexibilidad, parteSuperior, type DatosCaja, type ExpresionOscilacion, type Lado, type Termino, type ValorOscilacion } from './modelo';

/**
 * El valor de T_osc que actúa en un lado. En lateral, el lado exterior de la curva usa T_osc,a y el interior T_osc,i; en vertical es al
 * revés, porque la rotación de la caja desplaza el contorno lateralmente hacia el exterior y lo eleva por el interior. En una recta se
 * toma T_osc,a, también en vertical.
 */
export function oscilacionDelLado(valor: ValorOscilacion, direccion: 'lateral' | 'vertical', lado: Lado | null): number {
  if (lado === null) return valor.a;
  return (direccion === 'lateral') === (lado === 'exterior') ? valor.a : valor.i;
}

/**
 * Δb₁, oscilaciones del vehículo por irregularidades de la vía (fórmula 1): (s₀ / L) · T_osc · (h − h_c0)>0 si T_osc es una insuficiencia de
 * peralte, y (s₀ / 0,4) · tan(T_osc_alfa) · (h − h_c0)>0 si es el ángulo de giro de la caja, como las disimetrías (ver `factorDeFlexibilidad`).
 */
export function oscilacionLateral(h: number, caja: DatosCaja, expresion: ExpresionOscilacion, valor: number): number {
  const altura = parteSuperior(h - caja.hc0);
  return expresion === 'peralte' ? (caja.s0 / caja.L) * valor * altura : factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(valor)) * altura;
}

/** Δb₂, efecto geométrico de la desviación del peralte (fórmula 2): (T_D / L) · h. */
export function peralteGeometricoLateral(h: number, caja: DatosCaja, TD: number): number {
  return (TD / caja.L) * h;
}

/** Δb₃, efecto de la suspensión de la desviación del peralte (fórmula 3): (s₀ / L) · T_D · (h − h_c0)>0. */
export function peralteSuspensionLateral(h: number, caja: DatosCaja, TD: number): number {
  return (caja.s0 / caja.L) * TD * parteSuperior(h - caja.hc0);
}

/** Los dos efectos de T_D, que están siempre presentes a la vez y no son independientes, como un solo término: Δb₂ + Δb₃. */
export function desviacionPeralteLateral(h: number, caja: DatosCaja, TD: number): number {
  return peralteGeometricoLateral(h, caja, TD) + peralteSuspensionLateral(h, caja, TD);
}

/**
 * Δb₄ o Δb₅, disimetría (fórmulas 5 y 6): tan(T) · (h − h_c0)>0, con T en grados (T_charge, el reparto de cargas, o T_susp, el reglaje de las suspensiones),
 * dados para s₀ = 0,4 y escalados por s₀ / 0,4 en un gálibo más o menos flexible.
 */
export function disimetriaLateral(h: number, caja: DatosCaja, grados: number): number {
  return factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(grados)) * parteSuperior(h - caja.hc0);
}

/** Lo que necesita el cálculo lateral en un punto. */
export interface EntradaLateral {
  /** La altura h_CR del punto. */
  readonly h: number;
  readonly caja: DatosCaja;
  /** El lado de la curva en que está el punto; null en una recta. */
  readonly lado: Lado | null;
  readonly expresionOscilacion: ExpresionOscilacion;
  /** T_osc o T_osc_alfa, según la expresión, en el exterior y en el interior. */
  readonly oscilacion: ValorOscilacion;
  readonly Tvoie: number;
  readonly TD: number;
  /** En grados. */
  readonly Tcharge: number;
  /** En grados. */
  readonly Tsusp: number;
}

/** Los incrementos laterales del punto, uno por fenómeno. T_D va como un solo término (sus dos efectos no son independientes); las dos disimetrías, como dos. */
export function fenomenosLaterales(e: EntradaLateral): Termino[] {
  return [
    { fenomeno: 'T_osc', valor: oscilacionLateral(e.h, e.caja, e.expresionOscilacion, oscilacionDelLado(e.oscilacion, 'lateral', e.lado)), deVia: false },
    { fenomeno: 'T_voie', valor: e.Tvoie, deVia: true },
    { fenomeno: 'T_D', valor: desviacionPeralteLateral(e.h, e.caja, e.TD), deVia: true },
    { fenomeno: 'T_charge', valor: disimetriaLateral(e.h, e.caja, e.Tcharge), deVia: false },
    { fenomeno: 'T_susp', valor: disimetriaLateral(e.h, e.caja, e.Tsusp), deVia: false },
  ];
}
