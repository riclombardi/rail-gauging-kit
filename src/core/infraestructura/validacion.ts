// Problemas de un proyecto de infraestructura. Son códigos con su ubicación, y los traduce la interfaz. Un proyecto con problemas no se
// calcula. Los gálibos y los grupos de parámetros de vía se comprueban contra las colecciones, que se pasan.
import type { ColeccionGalibos } from '../galibos/modelo';
import { galibosDePartesAltas, sonCompatibles } from './galibos';
import { METODOS, TIPOS_VIA, type CampoSeccion, type ProyectoInfraestructura } from './modelo';

export type CodigoProblemaInfraestructura =
  | 'metodo_desconocido'
  | 'galibo_altas_inexistente'
  | 'galibo_bajas_inexistente'
  | 'galibos_no_compatibles'
  | 'grupo_via_inexistente'
  | 'sin_secciones'
  | 'seccion_sin_nombre'
  | 'seccion_repetida'
  | 'tipo_via_desconocido'
  | 'valor_no_valido'
  | 'valor_negativo'
  | 'radio_nulo';

export interface UbicacionInfraestructura {
  /** Posición de la sección; falta si el problema es del proyecto. */
  seccion?: number;
  campo?: CampoSeccion;
}

export interface ProblemaInfraestructura {
  codigo: CodigoProblemaInfraestructura;
  donde: UbicacionInfraestructura;
  /** El nombre o valor del que se trata, si lo hay. */
  detalle?: string;
}

function problemasDelProyecto(p: ProyectoInfraestructura, galibos: ColeccionGalibos, gruposVia: readonly string[]): ProblemaInfraestructura[] {
  const problemas: ProblemaInfraestructura[] = [];
  if (!METODOS.includes(p.metodo)) problemas.push({ codigo: 'metodo_desconocido', donde: {}, detalle: p.metodo });
  const altas = galibosDePartesAltas(galibos).includes(p.galibo_partes_altas);
  const bajas = galibos.galibos.some((g) => g.tipo === 'partes_bajas' && g.nombre === p.galibo_partes_bajas);
  if (!altas) problemas.push({ codigo: 'galibo_altas_inexistente', donde: {}, detalle: p.galibo_partes_altas });
  if (!bajas) problemas.push({ codigo: 'galibo_bajas_inexistente', donde: {}, detalle: p.galibo_partes_bajas });
  if (altas && bajas && !sonCompatibles(galibos, p.galibo_partes_altas, p.galibo_partes_bajas)) {
    problemas.push({ codigo: 'galibos_no_compatibles', donde: {}, detalle: `${p.galibo_partes_altas}/${p.galibo_partes_bajas}` });
  }
  if (!gruposVia.includes(p.grupo_parametros_via)) problemas.push({ codigo: 'grupo_via_inexistente', donde: {}, detalle: p.grupo_parametros_via });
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
    for (const campo of ['velocidad', 'peralte', 'insuficiencia_peralte'] as const) {
      const valor = s[campo];
      if (!Number.isFinite(valor)) problemas.push({ codigo: 'valor_no_valido', donde: { seccion, campo } });
      else if (valor < 0) problemas.push({ codigo: 'valor_negativo', donde: { seccion, campo } });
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

/** Los problemas del proyecto (método, gálibos, grupo de parámetros de vía) y los de cada una de sus secciones. */
export function problemasProyecto(p: ProyectoInfraestructura, galibos: ColeccionGalibos, gruposVia: readonly string[]): ProblemaInfraestructura[] {
  return [...problemasDelProyecto(p, galibos, gruposVia), ...problemasDeSecciones(p)];
}
