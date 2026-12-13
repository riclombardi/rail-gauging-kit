// Ediciones de un proyecto de infraestructura (SPEC.md, sección 6). Cada una devuelve un proyecto nuevo sin tocar el anterior y falla
// con un código de `ErrorEdicionInfraestructura`, que traduce la interfaz. Las que cambian los gálibos los dejan coherentes
// (`corregirGalibos`): el de partes bajas siempre es compatible con el de partes altas.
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

/** Una sección con todo a su valor de partida: la primera vía, sin velocidad ni peralte, recta y con radio vertical infinito. */
export function seccionNueva(nombre: string): SeccionInfraestructura {
  return { nombre, tipo_via: TIPOS_VIA[0]!, velocidad: 0, radio_horizontal: null, peralte: 0, insuficiencia_peralte: 0, radio_vertical: null };
}

/**
 * Un proyecto nuevo con una sección: el método nominal, el primer gálibo de partes altas, el primero de partes bajas compatible con él
 * y el primer grupo de parámetros de vía (o ninguno, `''`, si no hay), que es el de la colección de parámetros por defecto. El sobreancho
 * es el de partida del método (`sobreanchoPorDefecto`).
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
 * El sobreancho de vía (mm) con el que empieza un método: el máximo del gálibo de partes altas (l_max − l_nom) en el nominal y en el límite, que
 * cuentan con el ancho de vía más desfavorable, y 0 en la verificación, que se hace con el ancho medido. Se acota después al máximo del gálibo (`sobreanchoDe`).
 */
export function sobreanchoPorDefecto(metodo: Metodo): number {
  return metodo === 'verificacion' ? 0 : Number.POSITIVE_INFINITY;
}

/** El sobreancho (mm) sin pasar del máximo del gálibo de partes altas del proyecto; 0 si no hay gálibo. */
function sobreanchoDe(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], deseado: number): number {
  const galibo = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas);
  return galibo ? Math.min(deseado, sobreanchoMaximo(galibo)) : 0;
}

// --- Lo que comparten todas las secciones ---

export function cambiarMetodo(p: ProyectoInfraestructura, metodo: Metodo): ProyectoInfraestructura {
  if (!METODOS.includes(metodo)) throw new ErrorEdicionInfraestructura('metodo_desconocido', metodo);
  return { ...p, metodo };
}

/** Elige el método y pone el sobreancho de partida de ese método (`sobreanchoPorDefecto`), acotado al máximo del gálibo de partes altas; lo escrito antes se sustituye. */
export function cambiarMetodoConSobreancho(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], metodo: Metodo): ProyectoInfraestructura {
  const nuevo = cambiarMetodo(p, metodo);
  return { ...nuevo, sobreancho: sobreanchoDe(nuevo, galibos, sobreanchoPorDefecto(metodo)) };
}

/** Elige si se calcula también el gálibo del pantógrafo. */
export function cambiarPantografo(p: ProyectoInfraestructura, pantografo: boolean): ProyectoInfraestructura {
  if (typeof pantografo !== 'boolean') throw new ErrorEdicionInfraestructura('valor_no_valido');
  return { ...p, pantografo };
}

/** Elige cómo se da T_osc: como insuficiencia de peralte o como ángulo. */
export function cambiarExpresionOscilaciones(p: ProyectoInfraestructura, expresion: ExpresionOscilacion): ProyectoInfraestructura {
  if (!EXPRESIONES_OSCILACION.includes(expresion)) throw new ErrorEdicionInfraestructura('expresion_desconocida', expresion);
  return { ...p, expresion_oscilaciones: expresion };
}

/** Sustituye T_voie (mm) en todas las secciones por un valor del proyecto, o deja de sustituirlo (`null`). El valor es un número no negativo. */
export function cambiarDesplazamientoVia(p: ProyectoInfraestructura, milimetros: number | null): ProyectoInfraestructura {
  if (milimetros !== null && (typeof milimetros !== 'number' || !Number.isFinite(milimetros))) throw new ErrorEdicionInfraestructura('valor_no_valido');
  if (milimetros !== null && milimetros < 0) throw new ErrorEdicionInfraestructura('desplazamiento_negativo');
  return { ...p, desplazamiento_via_manual: milimetros };
}

/** Elige si los obstáculos de las partes bajas son solidarios a la vía. */
export function cambiarObstaculosSolidarios(p: ProyectoInfraestructura, solidarios: boolean): ProyectoInfraestructura {
  if (typeof solidarios !== 'boolean') throw new ErrorEdicionInfraestructura('valor_no_valido');
  return { ...p, obstaculos_solidarios: solidarios };
}

export function cambiarCombinacion(p: ProyectoInfraestructura, combinacion: Combinacion): ProyectoInfraestructura {
  if (!COMBINACIONES.includes(combinacion)) throw new ErrorEdicionInfraestructura('combinacion_desconocida', combinacion);
  return { ...p, combinacion_efectos: combinacion };
}

/** Elige el gálibo de partes altas; si el de partes bajas ya no es compatible, pasa al primero que lo es, y si el sobreancho ya no cabe en el máximo del gálibo nuevo, pasa a ese máximo. */
export function elegirGaliboDePartesAltas(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], nombre: string): ProyectoInfraestructura {
  if (!galibosDePartesAltas(galibos).includes(nombre)) throw new ErrorEdicionInfraestructura('galibo_inexistente', nombre);
  const corregido = corregirGalibos({ ...p, galibo_partes_altas: nombre }, galibos);
  return { ...corregido, sobreancho: sobreanchoDe(corregido, galibos, p.sobreancho) };
}

/** Elige el gálibo de partes bajas, entre los compatibles con el de partes altas. */
export function elegirGaliboDePartesBajas(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], nombre: string): ProyectoInfraestructura {
  if (!galibosDePartesBajasCompatibles(galibos, p.galibo_partes_altas).includes(nombre)) throw new ErrorEdicionInfraestructura('galibo_no_compatible', nombre);
  return { ...p, galibo_partes_bajas: nombre };
}

export function cambiarGrupoViaDelProyecto(p: ProyectoInfraestructura, grupo: string): ProyectoInfraestructura {
  return { ...p, grupo_parametros_via: grupo };
}

/** Escribe el sobreancho de vía (mm): un número de 0 a l_max − l_nom del gálibo de partes altas. */
export function cambiarSobreancho(p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[], valor: number): ProyectoInfraestructura {
  if (!Number.isFinite(valor)) throw new ErrorEdicionInfraestructura('valor_no_valido');
  const galibo = buscarGalibo(galibos, 'partes_altas', p.galibo_partes_altas);
  const maximo = galibo ? sobreanchoMaximo(galibo) : 0;
  if (valor < 0 || valor > maximo) throw new ErrorEdicionInfraestructura('sobreancho_fuera_de_rango', String(maximo));
  return { ...p, sobreancho: valor };
}

// --- Secciones ---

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

/** `base` si ninguna sección se llama así; si no, `base 2`, `base 3`... */
export function nombreLibreDeSeccion(p: ProyectoInfraestructura, base: string): string {
  if (!ocupado(p, base, -1)) return base;
  let n = 2;
  while (ocupado(p, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Añade al final una sección con los valores de partida. */
export function anadirSeccion(p: ProyectoInfraestructura, nombre: string): ProyectoInfraestructura {
  return { ...p, secciones: [...p.secciones, seccionNueva(nombreLibreDeSeccion(p, nombre))] };
}

/** Añade, justo después de la sección `i`, una copia suya con otro nombre. */
export function duplicarSeccion(p: ProyectoInfraestructura, i: number): ProyectoInfraestructura {
  const original = seccionEn(p, i);
  const copia = { ...original, nombre: nombreLibreDeSeccion(p, original.nombre.trim()) };
  return { ...p, secciones: [...p.secciones.slice(0, i + 1), copia, ...p.secciones.slice(i + 1)] };
}

/** Quita la sección `i`. Un proyecto conserva siempre al menos una. */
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

/** Escribe la velocidad, el peralte o la insuficiencia de peralte: un número (la validación señala los que no tienen sentido, como una velocidad negativa; el peralte sí puede ser negativo). */
export function escribirNumero(p: ProyectoInfraestructura, i: number, campo: CampoNumerico, valor: number): ProyectoInfraestructura {
  if (!CAMPOS_NUMERICOS.includes(campo)) throw new ErrorEdicionInfraestructura('campo_desconocido', campo);
  if (!Number.isFinite(valor)) throw new ErrorEdicionInfraestructura('valor_no_valido');
  return conSeccion(p, i, (s) => ({ ...s, [campo]: valor }));
}

/** Escribe un radio: un número (con signo el horizontal) o `null` para infinito. Un radio 0 se convierte en infinito. */
export function escribirRadio(p: ProyectoInfraestructura, i: number, campo: CampoRadio, valor: number | null): ProyectoInfraestructura {
  if (!CAMPOS_RADIO.includes(campo)) throw new ErrorEdicionInfraestructura('campo_desconocido', campo);
  if (valor !== null && !Number.isFinite(valor)) throw new ErrorEdicionInfraestructura('valor_no_valido');
  return conSeccion(p, i, (s) => ({ ...s, [campo]: valor === 0 ? null : valor }));
}
