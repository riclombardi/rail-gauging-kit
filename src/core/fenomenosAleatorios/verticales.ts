// Fenómenos aleatorios verticales (EN 15273-3, 5.2.3.3): los desplazamientos de la vía (T_N), que afectan a los puntos expuestos hacia arriba
// o hacia abajo, y los efectos del balanceo, que solo cuentan en el punto PT.
import { oscilacionDelLado } from './horizontales';
import { enRadianes, factorDeFlexibilidad, type DatosCaja, type ExpresionOscilacion, type Lado, type Termino, type ValorOscilacion } from './modelo';

/** Δh₁, oscilaciones del vehículo (fórmula 8) en el punto PT, de coordenada lateral b_PT: b_PT · (s₀ / L) · T_osc, o b_PT · (s₀ / 0,4) · tan(T_osc_alfa) si T_osc es el ángulo de giro de la caja. */
export function oscilacionVertical(bPT: number, caja: DatosCaja, expresion: ExpresionOscilacion, valor: number): number {
  return expresion === 'peralte' ? bPT * (caja.s0 / caja.L) * valor : bPT * factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(valor));
}

/**
 * El efecto geométrico de la desviación del peralte en el punto PT (fórmulas 9 a 12). El centro de giro está en el carril bajo. Con peralte
 * positivo, el exterior de la curva tiene (b_PT + L/2)·T_D/L (9) y el interior (b_PT − L/2)·T_D/L (10); con peralte negativo, se cambian
 * (11 y 12). En una recta se toma el mayor de (9) y (10). Un efecto negativo se desprecia, se limita a 0.
 * El signo del peralte solo elige las fórmulas: el lado lo da el signo del radio.
 */
export function peralteGeometricoVertical(bPT: number, L: number, TD: number, lado: Lado | null, peralteNegativo: boolean): number {
  const hacia = (bPT + L / 2) * (TD / L); // (9) y (11)
  const desde = (bPT - L / 2) * (TD / L); // (10) y (12)
  if (lado === null) return Math.max(hacia, desde, 0);
  const conSuma = peralteNegativo ? lado === 'interior' : lado === 'exterior';
  return conSuma ? hacia : Math.max(desde, 0);
}

/** Δh₂, efecto de la suspensión de la desviación del peralte (fórmula 13): s₀ · b_PT · T_D / L. */
export function peralteSuspensionVertical(bPT: number, caja: DatosCaja, TD: number): number {
  return caja.s0 * bPT * (TD / caja.L);
}

/** Los dos efectos de T_D en el PT, siempre presentes a la vez y no independientes, como un solo término: el geométrico, limitado a 0, más el de la suspensión. */
export function desviacionPeralteVertical(bPT: number, caja: DatosCaja, TD: number, lado: Lado | null, peralteNegativo: boolean): number {
  return peralteGeometricoVertical(bPT, caja.L, TD, lado, peralteNegativo) + peralteSuspensionVertical(bPT, caja, TD);
}

/**
 * Δh₃ o Δh₄, disimetría del vehículo en el PT (fórmulas 14 y 15): b_PT · tan(T), con T en grados (T_charge, el reparto de cargas, o T_susp, el reglaje de las
 * suspensiones). Como los demás ángulos de giro de la caja, están dados para s₀ = 0,4 y se escalan por s₀ / 0,4.
 */
export function disimetriaVertical(bPT: number, caja: DatosCaja, grados: number): number {
  return bPT * factorDeFlexibilidad(caja.s0) * Math.tan(enRadianes(grados));
}

/** Lo que necesita el cálculo vertical en un punto. */
export interface EntradaVertical {
  readonly caja: DatosCaja;
  /** El lado de la curva en que está el punto; null en una recta. */
  readonly lado: Lado | null;
  readonly expuestoArriba: boolean;
  readonly expuestoAbajo: boolean;
  /** Si el punto es el PT (también si es P y PT a la vez). Los efectos del balanceo solo cuentan en él. */
  readonly esPT: boolean;
  /** La coordenada lateral b del punto, en valor absoluto: b_PT si es el PT. */
  readonly b: number;
  /** Si el peralte es negativo: la caja está inclinada hacia el exterior de la curva. */
  readonly peralteNegativo: boolean;
  readonly expresionOscilacion: ExpresionOscilacion;
  readonly oscilacion: ValorOscilacion;
  readonly TD: number;
  /** En grados. */
  readonly Tcharge: number;
  /** En grados. */
  readonly Tsusp: number;
  /** T_N,o, el movimiento hacia arriba por el mantenimiento de la vía. */
  readonly TNo: number;
  /** T_N,u, el movimiento hacia abajo, con el valor que corresponda al obstáculo (solidario a la vía o no). */
  readonly TNu: number;
}

/** Los incrementos verticales de un punto, en el sentido en que desplazan: hacia arriba, si está expuesto hacia arriba, y hacia abajo, si lo está hacia abajo. */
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
