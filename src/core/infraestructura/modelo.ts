// Model of the infrastructure environment (SPEC.md, section 6): a project of installation gauges. A project has a calculation method, an upper-parts
// gauge, a lower-parts one and a track parameter group, common to all its sections, and a list of sections (there can be a hundred), each with its
// track and dynamics data. User data only: never calculated results.
import { EXPRESIONES_OSCILACION, type ExpresionOscilacion } from '../fenomenosAleatorios/modelo';
import { criterioDe } from '../parametrosVia/catalogo';

export { EXPRESIONES_OSCILACION, type ExpresionOscilacion };

export const VERSION_ESQUEMA = 1;

/** Calculation method: the nominal installation gauge, the limit one (which carries the safety factors K) or verification. */
export const METODOS = ['nominal', 'limite', 'verificacion'] as const;
export type Metodo = (typeof METODOS)[number];

/** Combination of the quasi-static and random effects: none, that of EN 15273-3:2025 or that of EN 15273-3:2014. */
export const COMBINACIONES = ['sin_combinacion', 'en_15273_3_2025', 'en_15273_3_2014'] as const;
export type Combinacion = (typeof COMBINACIONES)[number];

/** The track types, those of the `tipo_via` criterion of the track parameters. */
export const TIPOS_VIA: readonly string[] = (criterioDe('tipo_via') as { valores: readonly string[] }).valores;

/**
 * A section of the project. The radii are signed as given by the person or a geometry import: a positive horizontal radius is a curve to the right
 * (the inside is on the right) and a negative one, to the left; `null` is a straight (infinite radius). The vertical radius is always an absolute
 * value, and `null` is infinity. The cant is positive if the outer rail of the curve is raised.
 */
export interface SeccionInfraestructura {
  nombre: string;
  tipo_via: string;
  /** km/h. */
  velocidad: number;
  /** m, signed; null if it is a straight. */
  radio_horizontal: number | null;
  /** mm. */
  peralte: number;
  /** mm. */
  insuficiencia_peralte: number;
  /** m, unsigned; null if it is infinite. */
  radio_vertical: number | null;
}

export interface ProyectoInfraestructura {
  version_esquema: typeof VERSION_ESQUEMA;
  metodo: Metodo;
  /** Name of the upper-parts gauge, from the gauge collection. */
  galibo_partes_altas: string;
  /** Name of the lower-parts gauge: it has the same nominal track gauge (`lnom`) as the upper-parts one. */
  galibo_partes_bajas: string;
  /** Name of the group of the track parameter library. */
  grupo_parametros_via: string;
  /** Track gauge widening (mm), common to all sections: from 0 to l_max − l_nom of the gauge. */
  sobreancho: number;
  /** Whether the pantograph gauge is also calculated. There is only one, and its associated rules depend on the upper-parts gauge. */
  pantografo: boolean;
  /** How T_osc is given in the track parameters: as cant deficiency (T_osc) or as the rotation angle of the body (T_osc_alfa). */
  expresion_oscilaciones: ExpresionOscilacion;
  /**
   * Value of T_voie (mm) that overrides that of the track parameters in all sections, whatever their track type, or `null` if it is not overridden.
   * It is for studies of specific situations; a 0 is equivalent to not taking the lateral track displacement into account.
   */
  desplazamiento_via_manual: number | null;
  /** Whether the lower-parts obstacles are attached to the track (T_N,u(a)) or not (T_N,u(na)). The upper parts have none. */
  obstaculos_solidarios: boolean;
  /** How the quasi-static and random effects are combined. */
  combinacion_efectos: Combinacion;
  secciones: SeccionInfraestructura[];
}

/** The fields of a section that are a number. */
export const CAMPOS_NUMERICOS = ['velocidad', 'peralte', 'insuficiencia_peralte'] as const;
export type CampoNumerico = (typeof CAMPOS_NUMERICOS)[number];

/** The radii, which can be infinite (null). */
export const CAMPOS_RADIO = ['radio_horizontal', 'radio_vertical'] as const;
export type CampoRadio = (typeof CAMPOS_RADIO)[number];

export type CampoSeccion = 'nombre' | 'tipo_via' | CampoNumerico | CampoRadio;
