// Efectos cuasiestáticos de EN 15273-3 (SPEC.md, sección 6): lo que se desplaza un punto del contorno de referencia por la inclinación de la caja del
// vehículo en curva, en las dos situaciones que siempre hay que estudiar. A la máxima velocidad hay **insuficiencia de peralte** (I) y la caja se
// inclina hacia el exterior de la curva; con el vehículo parado hay **exceso de peralte** (D), que coincide con el valor absoluto del peralte, y la
// caja se inclina hacia el lado del carril más bajo. Son leyes físicas: las fórmulas están en el programa y el usuario no las edita. Este módulo
// solo tiene las fórmulas, sobre números, y no sabe de gálibos, secciones ni métodos. Funciones puras.
import { parteSuperior } from '../fenomenosAleatorios/modelo';

/** Un lado del eje de vía, mirando en el sentido de la marcha. */
export type LadoCaja = 'derecha' | 'izquierda';

/** Los datos del gálibo que usan las fórmulas, a la altura del punto, en metros: L, s₀, h_c0 y los valores de referencia D₀ e I₀. */
export interface DatosCajaCuasiestatica {
  readonly L: number;
  readonly s0: number;
  readonly hc0: number;
  readonly D0: number;
  readonly I0: number;
}

/** Los lados hacia los que se inclina la caja en cada situación; null si en esa situación no hay inclinación (o no se sabe hacia dónde). */
export interface Inclinaciones {
  /** Con el vehículo parado (exceso de peralte): hacia el lado del carril más bajo. */
  readonly exceso: LadoCaja | null;
  /** A la máxima velocidad (insuficiencia de peralte): hacia el exterior de la curva. */
  readonly insuficiencia: LadoCaja | null;
}

const opuesto = (lado: LadoCaja): LadoCaja => (lado === 'derecha' ? 'izquierda' : 'derecha');

/**
 * Hacia qué lado se inclina la caja. En una curva, con la insuficiencia, hacia el exterior; con el exceso, hacia el interior si el peralte es
 * positivo (el carril exterior está elevado) y hacia el exterior si es negativo: el signo del peralte solo da su orientación respecto del interior y
 * del exterior de la curva, y en las fórmulas va su valor absoluto. En una recta no hay exterior; con peralte, el carril bajo es el de la derecha si es
 * positivo y el de la izquierda si es negativo, como si fuera una curva a la derecha.
 */
export function inclinaciones(interior: LadoCaja | null, peralte: number): Inclinaciones {
  if (interior === null) return { exceso: peralte === 0 ? null : peralte > 0 ? 'derecha' : 'izquierda', insuficiencia: null };
  return { exceso: peralte < 0 ? opuesto(interior) : interior, insuficiencia: opuesto(interior) };
}

/** Efecto lateral qs de una causa, fórmulas (17) y (18): (s₀ / L) · (D − D₀)>0 · (h − h_c0)>0, con `valor` y `referencia` el exceso D y D₀, o la insuficiencia I e I₀. */
export function lateralDeUnaCausa(h: number, caja: DatosCajaCuasiestatica, valor: number, referencia: number): number {
  return (caja.s0 / caja.L) * parteSuperior(valor - referencia) * parteSuperior(h - caja.hc0);
}

/** Efecto vertical Δh_PT de una causa en el PT, de coordenada b_PT, fórmulas (35) a (38): b_PT · (s₀ / L) · (I − I₀)>0, o con D y D₀. */
export function verticalDeUnaCausa(bPT: number, caja: DatosCajaCuasiestatica, valor: number, referencia: number): number {
  return bPT * (caja.s0 / caja.L) * parteSuperior(valor - referencia);
}

/** Lo que necesita el cálculo en un punto. */
export interface EntradaCuasiestatica {
  readonly caja: DatosCajaCuasiestatica;
  readonly inclinaciones: Inclinaciones;
  /** El lado del eje de vía en que está el punto. */
  readonly lado: LadoCaja;
  /** Exceso de peralte D, en metros: el valor absoluto del peralte. */
  readonly D: number;
  /** Insuficiencia de peralte I, en metros. */
  readonly I: number;
}

/**
 * El efecto lateral en un punto de altura h, hacia fuera. Cada causa actúa en el lado hacia el que se inclina la caja: la insuficiencia en el exterior
 * (fórmula 18) y el exceso en el lado del carril bajo (fórmula 17). Si las dos caen en el mismo lado (peralte negativo) son dos situaciones
 * alternativas, el vehículo a su máxima velocidad o parado, y cuenta la mayor.
 */
export function efectoLateral(e: EntradaCuasiestatica, h: number): number {
  const exceso = e.inclinaciones.exceso === e.lado ? lateralDeUnaCausa(h, e.caja, e.D, e.caja.D0) : 0;
  const insuficiencia = e.inclinaciones.insuficiencia === e.lado ? lateralDeUnaCausa(h, e.caja, e.I, e.caja.I0) : 0;
  return Math.max(exceso, insuficiencia);
}

/**
 * El efecto vertical en el PT, hacia arriba. La inclinación eleva el PT del lado contrario al de la inclinación: con insuficiencia (la caja se inclina
 * hacia el exterior), el interior (fórmulas 35 y 36); con exceso, el lado contrario al del carril bajo (fórmulas 37 y 38). Si caen las dos en el mismo
 * lado, cuenta la mayor.
 */
export function efectoVertical(e: EntradaCuasiestatica, bPT: number): number {
  const elevaPorExceso = e.inclinaciones.exceso !== null && opuesto(e.inclinaciones.exceso) === e.lado;
  const elevaPorInsuficiencia = e.inclinaciones.insuficiencia !== null && opuesto(e.inclinaciones.insuficiencia) === e.lado;
  const exceso = elevaPorExceso ? verticalDeUnaCausa(bPT, e.caja, e.D, e.caja.D0) : 0;
  const insuficiencia = elevaPorInsuficiencia ? verticalDeUnaCausa(bPT, e.caja, e.I, e.caja.I0) : 0;
  return Math.max(exceso, insuficiencia);
}
