// Fenómenos aleatorios de EN 15273-3 (SPEC.md, sección 6): los incrementos laterales (Δb) y verticales (Δh) que producen en un punto de
// un contorno de referencia las oscilaciones del vehículo, los movimientos de la vía y las asimetrías. Son leyes físicas o aproximaciones
// consensuadas: las fórmulas están en el programa y no las edita el usuario. Este módulo solo tiene las fórmulas, sobre números, y no sabe
// de gálibos, secciones ni métodos de cálculo; cómo se combinan los incrementos (suma aritmética, suma cuadrática con K...) es cosa de quien
// los usa. Funciones puras.

/** Lado de la curva en que está un punto: el interior o el exterior. En una recta no hay, y los datos que llevan un lado se toman del exterior (`a`). */
export type Lado = 'interior' | 'exterior';

/** Los datos del gálibo que usan las fórmulas, a la altura del punto: L, s₀ (que puede depender de k_h) y la altura del centro de balanceo h_c0. Todo en metros. */
export interface DatosCaja {
  readonly L: number;
  readonly s0: number;
  readonly hc0: number;
}

/** Cómo se da T_osc: como insuficiencia de peralte (T_osc, en metros) o como ángulo de giro de la caja (T_osc_alfa, en grados). */
export const EXPRESIONES_OSCILACION = ['peralte', 'angulo'] as const;
export type ExpresionOscilacion = (typeof EXPRESIONES_OSCILACION)[number];

/** El valor de T_osc (o de T_osc_alfa) en el lado exterior (`a`) y en el interior (`i`) de la curva. */
export interface ValorOscilacion {
  readonly a: number;
  readonly i: number;
}

/** Los fenómenos que aportan un término. */
export type Fenomeno = 'T_osc' | 'T_voie' | 'T_D' | 'T_charge' | 'T_susp' | 'T_No' | 'T_Nu';

/**
 * Un incremento (m, no negativo) de un fenómeno en un punto. `deVia` dice si es un desplazamiento de la vía (T_voie, T_N, T_D), que el
 * método de verificación no tiene en cuenta.
 */
export interface Termino {
  readonly fenomeno: Fenomeno;
  readonly valor: number;
  readonly deVia: boolean;
}

/**
 * El valor de s₀ para el que están dados los ángulos de giro de la caja (T_osc_alfa, T_charge y T_susp). Con otro s₀, un gálibo más o menos flexible,
 * el efecto de esos ángulos es proporcional: se multiplica por s₀ / 0,4.
 */
export const S0_DE_REFERENCIA = 0.4;

/** El factor por el que se escala el efecto de un ángulo de giro de la caja en un gálibo de flexibilidad s₀: s₀ / 0,4. */
export const factorDeFlexibilidad = (s0: number): number => s0 / S0_DE_REFERENCIA;

/** La parte positiva, `( )>0` de la norma. */
export const parteSuperior = (x: number): number => Math.max(x, 0);

export const enRadianes = (grados: number): number => (grados * Math.PI) / 180;
