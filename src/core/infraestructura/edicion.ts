// Edits of an infrastructure project (SPEC.md, section 6). Each one returns a new project without touching the old one and fails with a code from
// `ErrorEdicionInfraestructura`, which the interface translates. Those that change the gauges leave them consistent (`corregirGalibos`): the
// lower-parts one is always compatible with the upper-parts one.
import type { GaliboResuelto } from '../galibos/resuelto';
import { buscarGalibo, corregirGalibos, galibosDePartesBajasCompatibles, galibosDePartesAltas } from './galibos';
import { sobreanchoMaximo } from './implantacion';
import { OPCIONES_PROYECTO_NUEVO, type OpcionesProyectoNuevo } from './opcionesProyectoNuevo';
import {
  CAMPOS_NUMERICOS,
  CAMPOS_RADIO,
  COMBINACIONES,
  EXPRESIONES_OSCILACION,
  METODOS,
  TIPOS_VIA,
  VERSION_ESQUEMA,
  type CampoNumerico,
  type CampoRadio,
  type Combinacion,
  type ExpresionOscilacion,
  type Metodo,
  type ProyectoInfraestructura,
  type SeccionInfraestructura,
} from './modelo';

export type CodigoEdicionInfraestructura =
  | 'metodo_desconocido'
  | 'combinacion_desconocida'
  | 'expresion_desconocida'
  | 'desplazamiento_negativo'
  | 'galibo_inexistente'
  | 'galibo_no_compatible'
  | 'seccion_inexistente'
  | 'seccion_sin_nombre'
  | 'seccion_repetida'
  | 'ultima_seccion'
  | 'tipo_via_desconocido'
  | 'campo_desconocido'
  | 'valor_no_valido'
  | 'sobreancho_fuera_de_rango';

export class ErrorEdicionInfraestructura extends Error {
  constructor(
    readonly codigo: CodigoEdicionInfraestructura,
    readonly detalle?: string,
  ) {
    super(detalle === undefined ? codigo : `${codigo}: ${detalle}`);
  }
}

/** A section with everything at its starting value: the first track, with no speed or cant, straight and with an infinite vertical radius. */
export function seccionNueva(nombre: string): SeccionInfraestructura {
  return { nombre, tipo_via: TIPOS_VIA[0]!, velocidad: 0, radio_horizontal: null, peralte: 0, insuficiencia_peralte: 0, radio_vertical: null };
}

/**
 * A new project with one section: the nominal method, the first upper-parts gauge, the first lower-parts one compatible with it and the first track
 * parameter group (or none, `''`, if there is none), which is that of the default parameter collection. The track gauge widening is the starting one
 * of the method (`sobreanchoPorDefecto`).
 */
export function proyectoNuevo(galibos: readonly GaliboResuelto[], gruposVia: readonly string[], nombreSeccion: string, opciones: OpcionesProyectoNuevo = OPCIONES_PROYECTO_NUEVO): ProyectoInfraestructura {
  const grupo = gruposVia[0] ?? '';
  const p = corregirGalibos(
    {
      version_esquema: VERSION_ESQUEMA, metodo: opciones.metodo, galibo_partes_altas: '', galibo_partes_bajas: '', grupo_parametros_via: grupo, sobreancho: 0, pantografo: false,
      expresion_oscilaciones: opciones.expresion_oscilaciones, desplazamiento_via_manual: null, obstaculos_solidarios: opciones.obstaculos_solidarios,
      combinacion_efectos: opciones.combinacion_efectos, secciones: [seccionNueva(nombreSeccion)],
    },
    galibos,
  );
  return { ...p, sobreancho: sobreanchoDe(p, galibos, sobreanchoPorDefecto(p.metodo)) };
}

/**
 * The track gauge widening (mm) a method starts with: the maximum of the upper-parts gauge (l_max − l_nom) in the nominal and limit methods, which
 * count on the most unfavourable track gauge, and 0 in verification, which is done with the measured gauge. It is then bounded to the maximum of the
 * gauge (`sobreanchoDe`).
 */
export function sobreanchoPorDefecto(metodo: Metodo): number {
  return metodo === 'verificacion' ? 0 : Number.POSITIVE_INFINITY;
}

/** The track gauge widening (mm) without exceeding the maximum of the project's upper-parts gauge; 0 if there is no gauge. */
function sobreanchoDe(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], deseado: number): number {
  const galibo = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas);
  return galibo ? Math.min(deseado, sobreanchoMaximo(galibo)) : 0;
}

// --- What all the sections share ---

export function cambiarMetodo(p: ProyectoInfraestructura, metodo: Metodo): ProyectoInfraestructura {
  if (!METODOS.includes(metodo)) throw new ErrorEdicionInfraestructura('metodo_desconocido', metodo);
  return { ...p, metodo };
}

/**
 * Chooses the method and sets the starting track gauge widening of that method (`sobreanchoPorDefecto`), bounded to the maximum of the upper-parts
 * gauge; whatever was written before is replaced.
 */
export function cambiarMetodoConSobreancho(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], metodo: Metodo): ProyectoInfraestructura {
  const nuevo = cambiarMetodo(p, metodo);
  return { ...nuevo, sobreancho: sobreanchoDe(nuevo, galibos, sobreanchoPorDefecto(metodo)) };
}

/** Chooses whether the pantograph gauge is also calculated. */
export function cambiarPantografo(p: ProyectoInfraestructura, pantografo: boolean): ProyectoInfraestructura {
  if (typeof pantografo !== 'boolean') throw new ErrorEdicionInfraestructura('valor_no_valido');
  return { ...p, pantografo };
}

/** Chooses how T_osc is given: as cant deficiency or as an angle. */
export function cambiarExpresionOscilaciones(p: ProyectoInfraestructura, expresion: ExpresionOscilacion): ProyectoInfraestructura {
  if (!EXPRESIONES_OSCILACION.includes(expresion)) throw new ErrorEdicionInfraestructura('expresion_desconocida', expresion);
  return { ...p, expresion_oscilaciones: expresion };
}

/** Overrides T_voie (mm) in all sections with a project value, or stops overriding it (`null`). The value is a non-negative number. */
export function cambiarDesplazamientoVia(p: ProyectoInfraestructura, milimetros: number | null): ProyectoInfraestructura {
  if (milimetros !== null && (typeof milimetros !== 'number' || !Number.isFinite(milimetros))) throw new ErrorEdicionInfraestructura('valor_no_valido');
  if (milimetros !== null && milimetros < 0) throw new ErrorEdicionInfraestructura('desplazamiento_negativo');
  return { ...p, desplazamiento_via_manual: milimetros };
}

/** Chooses whether the lower-parts obstacles are attached to the track. */
export function cambiarObstaculosSolidarios(p: ProyectoInfraestructura, solidarios: boolean): ProyectoInfraestructura {
  if (typeof solidarios !== 'boolean') throw new ErrorEdicionInfraestructura('valor_no_valido');
  return { ...p, obstaculos_solidarios: solidarios };
}

export function cambiarCombinacion(p: ProyectoInfraestructura, combinacion: Combinacion): ProyectoInfraestructura {
  if (!COMBINACIONES.includes(combinacion)) throw new ErrorEdicionInfraestructura('combinacion_desconocida', combinacion);
  return { ...p, combinacion_efectos: combinacion };
}

/**
 * Chooses the upper-parts gauge; if the lower-parts one is no longer compatible, it moves to the first one that is, and if the track gauge widening
 * no longer fits in the maximum of the new gauge, it moves to that maximum.
 */
export function elegirGaliboDePartesAltas(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], nombre: string): ProyectoInfraestructura {
  if (!galibosDePartesAltas(galibos).includes(nombre)) throw new ErrorEdicionInfraestructura('galibo_inexistente', nombre);
  const corregido = corregirGalibos({ ...p, galibo_partes_altas: nombre }, galibos);
  return { ...corregido, sobreancho: sobreanchoDe(corregido, galibos, p.sobreancho) };
}

/** Chooses the lower-parts gauge, among those compatible with the upper-parts one. */
export function elegirGaliboDePartesBajas(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], nombre: string): ProyectoInfraestructura {
  if (!galibosDePartesBajasCompatibles(galibos, p.galibo_partes_altas).includes(nombre)) throw new ErrorEdicionInfraestructura('galibo_no_compatible', nombre);
  return { ...p, galibo_partes_bajas: nombre };
}

export function cambiarGrupoViaDelProyecto(p: ProyectoInfraestructura, grupo: string): ProyectoInfraestructura {
  return { ...p, grupo_parametros_via: grupo };
}

/** Writes the track gauge widening (mm): a number from 0 to l_max − l_nom of the upper-parts gauge. */
export function cambiarSobreancho(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], valor: number): ProyectoInfraestructura {
  if (!Number.isFinite(valor)) throw new ErrorEdicionInfraestructura('valor_no_valido');
  const galibo = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas);
  const maximo = galibo ? sobreanchoMaximo(galibo) : 0;
  if (valor < 0 || valor > maximo) throw new ErrorEdicionInfraestructura('sobreancho_fuera_de_rango', String(maximo));
  return { ...p, sobreancho: valor };
}

// --- Sections ---

function seccionEn(p: ProyectoInfraestructura, i: number): SeccionInfraestructura {
  const s = p.secciones[i];
  if (!s) throw new ErrorEdicionInfraestructura('seccion_inexistente', String(i));
  return s;
}

function conSeccion(p: ProyectoInfraestructura, i: number, cambio: (s: SeccionInfraestructura) => SeccionInfraestructura): ProyectoInfraestructura {
  const nueva = cambio(seccionEn(p, i));
  return { ...p, secciones: p.secciones.map((s, k) => (k === i ? nueva : s)) };
}

const ocupado = (p: ProyectoInfraestructura, nombre: string, salvo: number) => p.secciones.some((s, k) => k !== salvo && s.nombre.trim() === nombre);

/** `base` if no section has that name; otherwise `base 2`, `base 3`... */
export function nombreLibreDeSeccion(p: ProyectoInfraestructura, base: string): string {
  if (!ocupado(p, base, -1)) return base;
  let n = 2;
  while (ocupado(p, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Adds a section with the starting values at the end. */
export function anadirSeccion(p: ProyectoInfraestructura, nombre: string): ProyectoInfraestructura {
  return { ...p, secciones: [...p.secciones, seccionNueva(nombreLibreDeSeccion(p, nombre))] };
}

/** Adds, right after section `i`, a copy of it with another name. */
export function duplicarSeccion(p: ProyectoInfraestructura, i: number): ProyectoInfraestructura {
  const original = seccionEn(p, i);
  const copia = { ...original, nombre: nombreLibreDeSeccion(p, original.nombre.trim()) };
  return { ...p, secciones: [...p.secciones.slice(0, i + 1), copia, ...p.secciones.slice(i + 1)] };
}

/** Removes section `i`. A project always keeps at least one. */
export function quitarSeccion(p: ProyectoInfraestructura, i: number): ProyectoInfraestructura {
  seccionEn(p, i);
  if (p.secciones.length === 1) throw new ErrorEdicionInfraestructura('ultima_seccion');
  return { ...p, secciones: p.secciones.filter((_, k) => k !== i) };
}

export function renombrarSeccion(p: ProyectoInfraestructura, i: number, nombre: string): ProyectoInfraestructura {
  const limpio = nombre.trim();
  seccionEn(p, i);
  if (limpio === '') throw new ErrorEdicionInfraestructura('seccion_sin_nombre');
  if (ocupado(p, limpio, i)) throw new ErrorEdicionInfraestructura('seccion_repetida', limpio);
  return conSeccion(p, i, (s) => ({ ...s, nombre: limpio }));
}

export function escribirTipoVia(p: ProyectoInfraestructura, i: number, tipo: string): ProyectoInfraestructura {
  if (!TIPOS_VIA.includes(tipo)) throw new ErrorEdicionInfraestructura('tipo_via_desconocido', tipo);
  return conSeccion(p, i, (s) => ({ ...s, tipo_via: tipo }));
}

/**
 * Writes the speed, the cant or the cant deficiency: a number (the validation flags those that make no sense, such as a negative speed; the cant can
 * indeed be negative).
 */
export function escribirNumero(p: ProyectoInfraestructura, i: number, campo: CampoNumerico, valor: number): ProyectoInfraestructura {
  if (!CAMPOS_NUMERICOS.includes(campo)) throw new ErrorEdicionInfraestructura('campo_desconocido', campo);
  if (!Number.isFinite(valor)) throw new ErrorEdicionInfraestructura('valor_no_valido');
  return conSeccion(p, i, (s) => ({ ...s, [campo]: valor }));
}

/** Writes a radius: a number (signed for the horizontal one) or `null` for infinity. A radius of 0 becomes infinity. */
export function escribirRadio(p: ProyectoInfraestructura, i: number, campo: CampoRadio, valor: number | null): ProyectoInfraestructura {
  if (!CAMPOS_RADIO.includes(campo)) throw new ErrorEdicionInfraestructura('campo_desconocido', campo);
  if (valor !== null && !Number.isFinite(valor)) throw new ErrorEdicionInfraestructura('valor_no_valido');
  return conSeccion(p, i, (s) => ({ ...s, [campo]: valor === 0 ? null : valor }));
}
