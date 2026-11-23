// Las opciones con las que empieza un proyecto de infraestructura nuevo (SPEC.md, sección 6): lo que la persona decide en la configuración de la
// aplicación, para no tener que cambiarlo en cada proyecto. Son datos de la persona y no de un proyecto: no van en sus ficheros. La lectura es
// tolerante: un valor que falta o no es válido se queda con el de partida, y no se rechaza lo demás. Funciones puras.
import { COMBINACIONES, EXPRESIONES_OSCILACION, type Combinacion, type ExpresionOscilacion } from './modelo';

export interface OpcionesProyectoNuevo {
  /** Nombre del grupo de parámetros de vía; null, el primero de la biblioteca (también si el grupo ya no existe). */
  readonly grupo_parametros_via: string | null;
  /** Sobreancho de vía en mm; null, el máximo del gálibo de partes altas (l_max − l_nom), y sin pasar nunca de él. */
  readonly sobreancho: number | null;
  readonly combinacion_efectos: Combinacion;
  readonly expresion_oscilaciones: ExpresionOscilacion;
  readonly obstaculos_solidarios: boolean;
}

export const OPCIONES_PROYECTO_NUEVO: OpcionesProyectoNuevo = {
  grupo_parametros_via: null,
  sobreancho: null,
  combinacion_efectos: 'sin_combinacion',
  expresion_oscilaciones: 'peralte',
  obstaculos_solidarios: false,
};

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Lee las opciones guardadas como texto JSON (o null si no hay): cada una, si es válida; si no, la de partida. */
export function leerOpcionesProyectoNuevo(texto: string | null): OpcionesProyectoNuevo {
  let bruto: unknown = null;
  try {
    bruto = texto === null ? null : JSON.parse(texto);
  } catch {
    bruto = null;
  }
  const o = esObjeto(bruto) ? bruto : {};
  const por = OPCIONES_PROYECTO_NUEVO;
  return {
    grupo_parametros_via: typeof o.grupo_parametros_via === 'string' && o.grupo_parametros_via !== '' ? o.grupo_parametros_via : por.grupo_parametros_via,
    sobreancho: typeof o.sobreancho === 'number' && Number.isFinite(o.sobreancho) && o.sobreancho >= 0 ? o.sobreancho : por.sobreancho,
    combinacion_efectos: COMBINACIONES.find((c): c is Combinacion => c === o.combinacion_efectos) ?? por.combinacion_efectos,
    expresion_oscilaciones: EXPRESIONES_OSCILACION.find((x): x is ExpresionOscilacion => x === o.expresion_oscilaciones) ?? por.expresion_oscilaciones,
    obstaculos_solidarios: typeof o.obstaculos_solidarios === 'boolean' ? o.obstaculos_solidarios : por.obstaculos_solidarios,
  };
}

export function serializarOpcionesProyectoNuevo(o: OpcionesProyectoNuevo): string {
  return JSON.stringify(o);
}
