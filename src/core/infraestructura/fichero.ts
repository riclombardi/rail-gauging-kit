// Fichero de un proyecto de infraestructura: JSON con `version_esquema` y los datos del proyecto, solo del usuario. Como los de las
// bibliotecas, la lectura comprueba la forma (tipos y claves), rechaza las claves desconocidas y da cada error con su ruta; los
// problemas de contenido los da aparte `validacion.ts`, para poder abrir un proyecto a medio hacer.
import { conExtension, Lector, type ErrorFichero } from '../ficheroJson';
import { COMBINACIONES, EXPRESIONES_OSCILACION, METODOS, VERSION_ESQUEMA, type Combinacion, type ExpresionOscilacion, type Metodo, type ProyectoInfraestructura, type SeccionInfraestructura } from './modelo';

export type LecturaProyecto = { ok: true; proyecto: ProyectoInfraestructura } | { ok: false; errores: ErrorFichero[] };

/** Un número, o null (un radio infinito, un valor que no se sustituye): undefined si no es ninguno de los dos. */
function leerNumeroONulo(l: Lector, x: unknown, ruta: string): number | null | undefined {
  if (x === null) return null;
  const numero = l.numero(x, ruta);
  return numero === null ? undefined : numero;
}

function leerSeccion(l: Lector, x: unknown, ruta: string): SeccionInfraestructura | null {
  const o = l.objeto(x, ruta, ['nombre', 'tipo_via', 'velocidad', 'radio_horizontal', 'peralte', 'insuficiencia_peralte', 'radio_vertical']);
  if (!o) return null;
  const nombre = l.texto(o.nombre, `${ruta}.nombre`);
  const tipoVia = l.texto(o.tipo_via, `${ruta}.tipo_via`);
  const velocidad = l.numero(o.velocidad, `${ruta}.velocidad`);
  const horizontal = leerNumeroONulo(l, o.radio_horizontal, `${ruta}.radio_horizontal`);
  const peralte = l.numero(o.peralte, `${ruta}.peralte`);
  const insuficiencia = l.numero(o.insuficiencia_peralte, `${ruta}.insuficiencia_peralte`);
  const vertical = leerNumeroONulo(l, o.radio_vertical, `${ruta}.radio_vertical`);
  if (nombre === null || tipoVia === null || velocidad === null || horizontal === undefined || peralte === null || insuficiencia === null || vertical === undefined) return null;
  return { nombre, tipo_via: tipoVia, velocidad, radio_horizontal: horizontal, peralte, insuficiencia_peralte: insuficiencia, radio_vertical: vertical };
}

export function leerProyecto(texto: string): LecturaProyecto {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return { ok: false, errores: [{ codigo: 'json_no_valido' }] };
  }
  const version = typeof bruto === 'object' && bruto !== null ? (bruto as Record<string, unknown>).version_esquema : undefined;
  if (version !== VERSION_ESQUEMA) return { ok: false, errores: [{ codigo: 'version_no_admitida', detalle: String(version) }] };
  const l = new Lector();
  const o = l.objeto(bruto, '$', ['version_esquema', 'metodo', 'galibo_partes_altas', 'galibo_partes_bajas', 'grupo_parametros_via', 'sobreancho', 'pantografo', 'expresion_oscilaciones', 'desplazamiento_via_manual', 'obstaculos_solidarios', 'combinacion_efectos', 'secciones']);
  if (!o) return { ok: false, errores: l.errores };
  const metodo = METODOS.find((m): m is Metodo => m === o.metodo) ?? (l.forma('$.metodo', METODOS.map((m) => `"${m}"`).join(', ')) as null);
  const altas = l.texto(o.galibo_partes_altas, '$.galibo_partes_altas');
  const bajas = l.texto(o.galibo_partes_bajas, '$.galibo_partes_bajas');
  const grupo = l.texto(o.grupo_parametros_via, '$.grupo_parametros_via');
  const sobreancho = l.numero(o.sobreancho, '$.sobreancho');
  const pantografo = l.logico(o.pantografo, '$.pantografo');
  const expresion = EXPRESIONES_OSCILACION.find((x): x is ExpresionOscilacion => x === o.expresion_oscilaciones) ?? (l.forma('$.expresion_oscilaciones', EXPRESIONES_OSCILACION.map((x) => `"${x}"`).join(', ')) as null);
  const desplazamientoVia = leerNumeroONulo(l, o.desplazamiento_via_manual, '$.desplazamiento_via_manual');
  const solidarios = l.logico(o.obstaculos_solidarios, '$.obstaculos_solidarios');
  const combinacion = COMBINACIONES.find((c): c is Combinacion => c === o.combinacion_efectos) ?? (l.forma('$.combinacion_efectos', COMBINACIONES.map((c) => `"${c}"`).join(', ')) as null);
  const secciones = l.lista(o.secciones, '$.secciones', (e, r) => leerSeccion(l, e, r));
  if (l.errores.length > 0 || !metodo || altas === null || bajas === null || grupo === null || sobreancho === null || pantografo === null || !expresion || desplazamientoVia === undefined || solidarios === null || !combinacion || !secciones) return { ok: false, errores: l.errores };
  return { ok: true, proyecto: { version_esquema: VERSION_ESQUEMA, metodo, galibo_partes_altas: altas, galibo_partes_bajas: bajas, grupo_parametros_via: grupo, sobreancho, pantografo, expresion_oscilaciones: expresion, desplazamiento_via_manual: desplazamientoVia, obstaculos_solidarios: solidarios, combinacion_efectos: combinacion, secciones } };
}

/** El fichero de un proyecto: JSON legible, con dos espacios de sangría. */
export function serializarProyecto(p: ProyectoInfraestructura): string {
  return JSON.stringify(p, null, 2) + '\n';
}

/** Doble extensión de los ficheros de proyectos de infraestructura. */
export const EXTENSION_INFRAESTRUCTURA = 'infra.json';

/** Ruta de guardado con la doble extensión `.infra.json` (ver `conExtension`). */
export function conExtensionInfraestructura(ruta: string): string {
  return conExtension(ruta, EXTENSION_INFRAESTRUCTURA);
}
