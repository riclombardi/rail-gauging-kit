// Modelo del ambiente de infraestructura (SPEC.md, sección 6): un proyecto de gálibos de implantación. Un proyecto tiene un
// método de cálculo, un gálibo de partes altas, uno de partes bajas y un grupo de parámetros de vía, comunes a todas sus
// secciones, y una lista de secciones (puede haber un centenar), cada una con sus datos de vía y de dinámica. Solo datos del
// usuario: nunca resultados calculados.
import { EXPRESIONES_OSCILACION, type ExpresionOscilacion } from '../fenomenosAleatorios/modelo';
import { criterioDe } from '../parametrosVia/catalogo';

export { EXPRESIONES_OSCILACION, type ExpresionOscilacion };

export const VERSION_ESQUEMA = 1;

/** Método de cálculo: el gálibo de implantación nominal, el límite (que lleva los factores de seguridad K) o la verificación. */
export const METODOS = ['nominal', 'limite', 'verificacion'] as const;
export type Metodo = (typeof METODOS)[number];

/** Combinación de los efectos cuasiestáticos y aleatorios: ninguna, la de EN 15273-3:2025 o la de EN 15273-3:2014. */
export const COMBINACIONES = ['sin_combinacion', 'en_15273_3_2025', 'en_15273_3_2014'] as const;
export type Combinacion = (typeof COMBINACIONES)[number];

/** Los tipos de vía, los del criterio `tipo_via` de los parámetros de vía. */
export const TIPOS_VIA: readonly string[] = (criterioDe('tipo_via') as { valores: readonly string[] }).valores;

/**
 * Una sección del proyecto. Los radios van con signo tal como los da la persona o una importación de geometría: el radio
 * horizontal positivo es una curva a la derecha (el interior queda a la derecha) y negativo, a la izquierda; `null` es una recta
 * (radio infinito). El radio vertical es siempre un valor absoluto, y `null` es infinito. El peralte es positivo si el carril
 * exterior de la curva está elevado.
 */
export interface SeccionInfraestructura {
  nombre: string;
  tipo_via: string;
  /** km/h. */
  velocidad: number;
  /** m, con signo; null si es una recta. */
  radio_horizontal: number | null;
  /** mm. */
  peralte: number;
  /** mm. */
  insuficiencia_peralte: number;
  /** m, sin signo; null si es infinito. */
  radio_vertical: number | null;
}

export interface ProyectoInfraestructura {
  version_esquema: typeof VERSION_ESQUEMA;
  metodo: Metodo;
  /** Nombre del gálibo de partes altas, de la colección de gálibos. */
  galibo_partes_altas: string;
  /** Nombre del gálibo de partes bajas: tiene el mismo ancho de vía nominal (`lnom`) que el de partes altas. */
  galibo_partes_bajas: string;
  /** Nombre del grupo de la biblioteca de parámetros de vía. */
  grupo_parametros_via: string;
  /** Sobreancho de vía (mm), común a todas las secciones: de 0 a l_max − l_nom del gálibo. */
  sobreancho: number;
  /** Si se calcula también el gálibo del pantógrafo. Solo hay uno, y sus reglas asociadas dependen del gálibo de partes altas. */
  pantografo: boolean;
  /** Cómo se da T_osc en los parámetros de vía: como insuficiencia de peralte (T_osc) o como ángulo de giro de la caja (T_osc_alfa). */
  expresion_oscilaciones: ExpresionOscilacion;
  /**
   * Valor de T_voie (mm) que sustituye al de los parámetros de vía en todas las secciones, sea cual sea su tipo de vía, o `null` si no se sustituye.
   * Es para estudios de situaciones específicas; un 0 equivale a no tener en cuenta el desplazamiento lateral de la vía.
   */
  desplazamiento_via_manual: number | null;
  /** Si los obstáculos de las partes bajas son solidarios a la vía (T_N,u(a)) o no (T_N,u(na)). En las partes altas no los hay. */
  obstaculos_solidarios: boolean;
  /** Cómo se combinan los efectos cuasiestáticos y los aleatorios. */
  combinacion_efectos: Combinacion;
  secciones: SeccionInfraestructura[];
}

/** Los radios con los que empieza una sección nueva: un radio horizontal de 200 m (curva a la derecha) y uno vertical de 2000 m. */
export const RADIO_HORIZONTAL_INICIAL = 200;
export const RADIO_VERTICAL_INICIAL = 2000;

/** Los campos de una sección que son un número. */
export const CAMPOS_NUMERICOS = ['velocidad', 'peralte', 'insuficiencia_peralte'] as const;
export type CampoNumerico = (typeof CAMPOS_NUMERICOS)[number];

/** Los radios, que pueden ser infinitos (null). */
export const CAMPOS_RADIO = ['radio_horizontal', 'radio_vertical'] as const;
export type CampoRadio = (typeof CAMPOS_RADIO)[number];

export type CampoSeccion = 'nombre' | 'tipo_via' | CampoNumerico | CampoRadio;
