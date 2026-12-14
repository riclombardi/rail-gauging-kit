// Problems of an infrastructure project. They are codes with their location, and the interface translates them. A project with problems is not
// calculated. The gauges (already resolved) and the track parameter groups are checked against what is passed in.
import type { GaliboResuelto } from '../galibos/resuelto';
import { buscarGalibo, sonCompatibles } from './galibos';
import { sobreanchoMaximo } from './implantacion';
import { COMBINACIONES, EXPRESIONES_OSCILACION, METODOS, TIPOS_VIA, type CampoSeccion, type ProyectoInfraestructura } from './modelo';

export type CodigoProblemaInfraestructura =
  | 'metodo_desconocido'
  | 'combinacion_desconocida'
  | 'expresion_desconocida'
  | 'galibo_altas_inexistente'
  | 'galibo_bajas_inexistente'
  | 'sin_galibo_altas'
  | 'sin_galibo_bajas_compatible'
  | 'galibos_no_compatibles'
  | 'grupo_via_inexistente'
  | 'sin_secciones'
  | 'seccion_sin_nombre'
  | 'seccion_repetida'
  | 'tipo_via_desconocido'
  | 'valor_no_valido'
  | 'valor_negativo'
  | 'radio_nulo'
  | 'sobreancho_fuera_de_rango';

export interface UbicacionInfraestructura {
  /** Position of the section; missing if the problem is of the project. */
  seccion?: number;
  campo?: CampoSeccion | 'sobreancho' | 'pantografo' | 'desplazamiento_via' | 'obstaculos_solidarios';
}

export interface ProblemaInfraestructura {
  codigo: CodigoProblemaInfraestructura;
  donde: UbicacionInfraestructura;
  /** The name or value concerned, if any. */
  detalle?: string;
}

function problemasDelProyecto(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], gruposVia: readonly string[]): ProblemaInfraestructura[] {
  const problemas: ProblemaInfraestructura[] = [];
  if (!METODOS.includes(p.metodo)) problemas.push({ codigo: 'metodo_desconocido', donde: {}, detalle: p.metodo });
  if (!COMBINACIONES.includes(p.combinacion_efectos)) problemas.push({ codigo: 'combinacion_desconocida', donde: {}, detalle: String(p.combinacion_efectos) });
  if (typeof p.pantografo !== 'boolean') problemas.push({ codigo: 'valor_no_valido', donde: { campo: 'pantografo' } });
  if (!EXPRESIONES_OSCILACION.includes(p.expresion_oscilaciones)) problemas.push({ codigo: 'expresion_desconocida', donde: {}, detalle: String(p.expresion_oscilaciones) });
  if (p.desplazamiento_via_manual !== null) {
    if (typeof p.desplazamiento_via_manual !== 'number' || !Number.isFinite(p.desplazamiento_via_manual)) problemas.push({ codigo: 'valor_no_valido', donde: { campo: 'desplazamiento_via' } });
    else if (p.desplazamiento_via_manual < 0) problemas.push({ codigo: 'valor_negativo', donde: { campo: 'desplazamiento_via' } });
  }
  if (typeof p.obstaculos_solidarios !== 'boolean') problemas.push({ codigo: 'valor_no_valido', donde: { campo: 'obstaculos_solidarios' } });
  const altas = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas) !== undefined;
  const bajas = buscarGalibo(galibos, 'partes_bajas', p.galibo_partes_bajas) !== undefined;
  // without a name means there was none to correct (`corregirGalibos`): there are no upper-parts gauges, or no compatible lower-parts one
  if (!altas) problemas.push(p.galibo_partes_altas === '' ? { codigo: 'sin_galibo_altas', donde: {} } : { codigo: 'galibo_altas_inexistente', donde: {}, detalle: p.galibo_partes_altas });
  if (!bajas) problemas.push(p.galibo_partes_bajas === '' ? { codigo: 'sin_galibo_bajas_compatible', donde: {}, detalle: p.galibo_partes_altas } : { codigo: 'galibo_bajas_inexistente', donde: {}, detalle: p.galibo_partes_bajas });
  if (altas && bajas && !sonCompatibles(galibos, p.galibo_partes_altas, p.galibo_partes_bajas)) {
    problemas.push({ codigo: 'galibos_no_compatibles', donde: {}, detalle: `${p.galibo_partes_altas}/${p.galibo_partes_bajas}` });
  }
  if (!gruposVia.includes(p.grupo_parametros_via)) problemas.push({ codigo: 'grupo_via_inexistente', donde: {}, detalle: p.grupo_parametros_via });
  const galiboAltas = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas);
  if (!Number.isFinite(p.sobreancho)) problemas.push({ codigo: 'valor_no_valido', donde: { campo: 'sobreancho' } });
  else if (galiboAltas && (p.sobreancho < 0 || p.sobreancho > sobreanchoMaximo(galiboAltas))) problemas.push({ codigo: 'sobreancho_fuera_de_rango', donde: {}, detalle: String(sobreanchoMaximo(galiboAltas)) });
  if (p.secciones.length === 0) problemas.push({ codigo: 'sin_secciones', donde: {} });
  return problemas;
}

function problemasDeSecciones(p: ProyectoInfraestructura): ProblemaInfraestructura[] {
  const nombres = p.secciones.map((s) => s.nombre.trim());
  return p.secciones.flatMap((s, seccion): ProblemaInfraestructura[] => {
    const problemas: ProblemaInfraestructura[] = [];
    if (nombres[seccion] === '') problemas.push({ codigo: 'seccion_sin_nombre', donde: { seccion, campo: 'nombre' } });
    else if (nombres.indexOf(nombres[seccion]!) !== seccion) problemas.push({ codigo: 'seccion_repetida', donde: { seccion, campo: 'nombre' }, detalle: nombres[seccion]! });
    if (!TIPOS_VIA.includes(s.tipo_via)) problemas.push({ codigo: 'tipo_via_desconocido', donde: { seccion, campo: 'tipo_via' }, detalle: s.tipo_via });
    // the cant can be negative (the body tilted towards the outside); the speed and the cant deficiency, no
    for (const campo of ['velocidad', 'peralte', 'insuficiencia_peralte'] as const) {
      const valor = s[campo];
      if (!Number.isFinite(valor)) problemas.push({ codigo: 'valor_no_valido', donde: { seccion, campo } });
      else if (valor < 0 && campo !== 'peralte') problemas.push({ codigo: 'valor_negativo', donde: { seccion, campo } });
    }
    for (const campo of ['radio_horizontal', 'radio_vertical'] as const) {
      const valor = s[campo];
      if (valor === null) continue;
      if (!Number.isFinite(valor)) problemas.push({ codigo: 'valor_no_valido', donde: { seccion, campo } });
      else if (valor === 0) problemas.push({ codigo: 'radio_nulo', donde: { seccion, campo } });
    }
    return problemas;
  });
}

/** The problems of the project (method, gauges, track parameter group) and those of each of its sections. */
export function problemasProyecto(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], gruposVia: readonly string[]): ProblemaInfraestructura[] {
  return [...problemasDelProyecto(p, galibos, gruposVia), ...problemasDeSecciones(p)];
}

/** Warnings that do not prevent calculating, unlike problems: what the calculation accepts but is unusual. */
export type CodigoAvisoInfraestructura = 'recta_sin_equilibrio';

export interface AvisoInfraestructura {
  codigo: CodigoAvisoInfraestructura;
  donde: UbicacionInfraestructura;
  /** The I + D value of the section, in mm. */
  detalle?: string;
}

/**
 * The warnings of the project, which do not prevent calculating it. On a straight (infinite horizontal radius), the equilibrium of a vehicle requires
 * the cant deficiency I and the cant D to add up to zero (I + D = 0): if not, a warning is given. The calculation goes on, and since on a straight
 * there is no outside towards which the body tilts, the deficiency has no effect (`inclinacionesDeLaCaja`).
 */
export function avisosProyecto(p: ProyectoInfraestructura): AvisoInfraestructura[] {
  return p.secciones.flatMap((s, seccion): AvisoInfraestructura[] => {
    if (s.radio_horizontal !== null || !Number.isFinite(s.insuficiencia_peralte) || !Number.isFinite(s.peralte)) return [];
    const suma = s.insuficiencia_peralte + s.peralte;
    return Math.abs(suma) > 1e-9 ? [{ codigo: 'recta_sin_equilibrio', donde: { seccion, campo: 'insuficiencia_peralte' }, detalle: String(suma) }] : [];
  });
}
