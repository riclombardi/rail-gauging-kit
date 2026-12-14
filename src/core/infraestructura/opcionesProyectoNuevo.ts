// The options a new infrastructure project starts with (SPEC.md, section 6): what the person decides in the application settings, so as not to have
// to change it in every project. They are data of the person and not of a project: they do not go in its files. Reading is tolerant: a value that is
// missing or not valid keeps the starting one, and the rest is not rejected; keys that no longer exist (the track parameter group and the track gauge
// widening, which now come from the method and the library) are ignored. Pure functions.
import { COMBINACIONES, EXPRESIONES_OSCILACION, METODOS, type Combinacion, type ExpresionOscilacion, type Metodo } from './modelo';

export interface OpcionesProyectoNuevo {
  readonly metodo: Metodo;
  readonly combinacion_efectos: Combinacion;
  readonly expresion_oscilaciones: ExpresionOscilacion;
  readonly obstaculos_solidarios: boolean;
}

export const OPCIONES_PROYECTO_NUEVO: OpcionesProyectoNuevo = {
  metodo: 'limite',
  combinacion_efectos: 'sin_combinacion',
  expresion_oscilaciones: 'peralte',
  obstaculos_solidarios: false,
};

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Reads the options stored as JSON text (or null if there are none): each one, if valid; otherwise, the starting one. */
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
    metodo: METODOS.find((m): m is Metodo => m === o.metodo) ?? por.metodo,
    combinacion_efectos: COMBINACIONES.find((c): c is Combinacion => c === o.combinacion_efectos) ?? por.combinacion_efectos,
    expresion_oscilaciones: EXPRESIONES_OSCILACION.find((x): x is ExpresionOscilacion => x === o.expresion_oscilaciones) ?? por.expresion_oscilaciones,
    obstaculos_solidarios: typeof o.obstaculos_solidarios === 'boolean' ? o.obstaculos_solidarios : por.obstaculos_solidarios,
  };
}

export function serializarOpcionesProyectoNuevo(o: OpcionesProyectoNuevo): string {
  return JSON.stringify(o);
}
