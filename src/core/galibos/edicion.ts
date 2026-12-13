// Ediciones de una colección de gálibos (SPEC.md, sección 6). Cada una devuelve una colección nueva sin tocar
// la anterior, así el historial de deshacer solo guarda colecciones. Los errores son códigos, que traduce la
// interfaz. Los valores pueden quedar a medio hacer (puntos repetidos...): los señala `validacion.ts`.
import { datosNulos, esReferencia } from './datosBasicos';
import { esReferenciaSalientes, salientesIniciales } from './salientes';
import { esReferenciaVerticales, verticalesIniciales } from './salientesVerticales';
import { respetaOrden } from './orden';
import { enRango, rangoDe } from './rangos';
import { COORDENADAS, type ColeccionGalibos, type Coordenada, type Galibo, type PuntoGalibo, type TipoGalibo } from './modelo';

export type CodigoEdicion =
  | 'galibo_inexistente'
  | 'galibo_sin_nombre'
  | 'galibo_repetido'
  | 'ultimo_galibo'
  | 'punto_inexistente'
  | 'puntos_minimos'
  | 'valor_no_valido'
  | 'fuera_de_rango'
  | 'orden_h'
  | 'orden_b'
  | 'datos_no_propios'
  | 'salientes_no_propios'
  | 'verticales_no_propios'
  | 'saliente_vertical_no_aplicable'
  | 'dato_desconocido'
  | 'dato_obligatorio'
  | 'dato_no_positivo'
  | 'formula_no_valida'
  | 'referencia_no_valida'
  | 'sin_kh'
  | 'horquilla_inexistente'
  | 'kh_limite_fuera_de_orden'
  | 'kh_limites_minimos'
  | 'kh_no_aplicable'
  | 'kh_limite_fuera_de_rango'
  | 'saliente_limite_fuera_de_rango'
  | 'saliente_limite_fuera_de_orden'
  | 'saliente_filas_minimas'
  | 'salientes_banda_no_valida'
  | 'salientes_sin_alturas'
  | 'tipo_no_valido';

export class ErrorEdicionGalibos extends Error {
  constructor(
    readonly codigo: CodigoEdicion,
    readonly detalle?: string,
  ) {
    super(detalle === undefined ? codigo : `${codigo}: ${detalle}`);
  }
}

/** Un gálibo necesita al menos dos puntos para dibujar un tramo. */
export const PUNTOS_MINIMOS = 2;

function galiboEn(c: ColeccionGalibos, i: number): Galibo {
  const g = c.galibos[i];
  if (!g) throw new ErrorEdicionGalibos('galibo_inexistente', String(i));
  return g;
}

/** Aplica una edición al gálibo `i`. */
export function cambiarGalibo(c: ColeccionGalibos, i: number, cambio: (g: Galibo) => Galibo): ColeccionGalibos {
  const nuevo = cambio(galiboEn(c, i));
  return { ...c, galibos: c.galibos.map((g, k) => (k === i ? nuevo : g)) };
}

// --- Gálibos ---

/** ¿Hay otro gálibo del mismo tipo con ese nombre? Los nombres son únicos dentro de cada tipo: puede haber un `GEE10` de partes altas y otro de partes bajas. */
const ocupado = (c: ColeccionGalibos, nombre: string, tipo: TipoGalibo, salvo: number) => c.galibos.some((g, k) => k !== salvo && g.tipo === tipo && g.nombre.trim() === nombre);

/** Renombra un gálibo; las referencias «mismos datos que» y «mismos salientes que» a él, de los gálibos de su tipo, pasan a llamarlo por el nombre nuevo. */
export function renombrarGalibo(c: ColeccionGalibos, i: number, nombre: string): ColeccionGalibos {
  const limpio = nombre.trim();
  if (limpio === '') throw new ErrorEdicionGalibos('galibo_sin_nombre');
  const { tipo } = galiboEn(c, i);
  if (ocupado(c, limpio, tipo, i)) throw new ErrorEdicionGalibos('galibo_repetido', limpio);
  const antiguo = galiboEn(c, i).nombre;
  const conReferencia = (g: Galibo): Galibo => {
    if (g.tipo !== tipo) return g;
    const { datos, salientes, salientes_verticales: verticales } = g.reglas;
    return {
      ...g,
      reglas: {
        ...g.reglas,
        datos: esReferencia(datos) && datos.mismos_datos_que === antiguo ? { mismos_datos_que: limpio } : datos,
        salientes: esReferenciaSalientes(salientes) && salientes.mismos_salientes_que === antiguo ? { mismos_salientes_que: limpio } : salientes,
        ...(verticales ? { salientes_verticales: esReferenciaVerticales(verticales) && verticales.mismos_salientes_verticales_que === antiguo ? { mismos_salientes_verticales_que: limpio } : verticales } : {}),
      },
    };
  };
  return { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, nombre: limpio } : conReferencia(g))) };
}

/** Los dos puntos con los que empieza un gálibo, a 0: la persona los escribe, y `validacion.ts` los señala hasta entonces. */
function puntosIniciales(): PuntoGalibo[] {
  return [{ b: 0, h: 0 }, { b: 0, h: 0 }];
}

/** `base` si ningún gálibo de ese tipo se llama así; si no, `base 2`, `base 3`... */
export function nombreLibre(c: ColeccionGalibos, base: string, tipo: TipoGalibo): string {
  if (!ocupado(c, base, tipo, -1)) return base;
  let n = 2;
  while (ocupado(c, `${base} ${n}`, tipo, -1)) n++;
  return `${base} ${n}`;
}

/**
 * Gálibo nuevo del tipo dado, con dos puntos a 0 y datos básicos propios a 0, que la persona escribe (y que
 * `validacion.ts` señala hasta entonces).
 * El tipo no se cambia después: un gálibo es de partes altas, de partes bajas o del pantógrafo desde que se crea.
 */
export function galiboNuevo(nombre: string, tipo: TipoGalibo): Galibo {
  return { nombre, tipo, puntos: puntosIniciales(), reglas: { datos: datosNulos(tipo), salientes: salientesIniciales(), ...verticalesIniciales(tipo) } };
}

/** Añade al final de la colección un gálibo nuevo del tipo dado. */
export function anadirGalibo(c: ColeccionGalibos, nombre: string, tipo: TipoGalibo): ColeccionGalibos {
  return { ...c, galibos: [...c.galibos, galiboNuevo(nombreLibre(c, nombre, tipo), tipo)] };
}

/** Añade, justo después del gálibo `i`, una copia suya con otro nombre. */
export function duplicarGalibo(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const original = galiboEn(c, i);
  const copia: Galibo = { ...structuredClone(original), nombre: nombreLibre(c, original.nombre.trim(), original.tipo) };
  return { ...c, galibos: [...c.galibos.slice(0, i + 1), copia, ...c.galibos.slice(i + 1)] };
}

/** Quita el gálibo `i`. Una colección conserva siempre al menos un gálibo. */
export function quitarGalibo(c: ColeccionGalibos, i: number): ColeccionGalibos {
  galiboEn(c, i);
  if (c.galibos.length === 1) throw new ErrorEdicionGalibos('ultimo_galibo');
  return { ...c, galibos: c.galibos.filter((_, k) => k !== i) };
}

// --- Puntos ---

function puntoEn(g: Galibo, k: number): void {
  if (!g.puntos[k]) throw new ErrorEdicionGalibos('punto_inexistente', String(k));
}

/**
 * Una coordenada es un número dentro del rango que le corresponde al tipo del gálibo (`rangos.ts`) y respeta el orden
 * de los puntos de ese tipo con sus vecinos (`orden.ts`).
 */
function exigirCoordenada(g: Galibo, k: number, coordenada: Coordenada, valor: number): void {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  if (!enRango(valor, rangoDe(g.tipo, coordenada))) throw new ErrorEdicionGalibos('fuera_de_rango', coordenada);
  if (!respetaOrden(g.tipo, g.puntos, k, coordenada, valor)) throw new ErrorEdicionGalibos(coordenada === 'b' ? 'orden_b' : 'orden_h');
}

/** Escribe una coordenada (`b` o `h`) del punto `k` del gálibo `i`, que debe estar en el rango de su tipo y respetar su orden. */
export function escribirCoordenada(c: ColeccionGalibos, i: number, k: number, coordenada: Coordenada, valor: number): ColeccionGalibos {
  if (!COORDENADAS.includes(coordenada)) throw new ErrorEdicionGalibos('valor_no_valido', coordenada);
  return cambiarGalibo(c, i, (g) => {
    puntoEn(g, k);
    exigirCoordenada(g, k, coordenada, valor);
    return { ...g, puntos: g.puntos.map((p, j) => (j === k ? { ...p, [coordenada]: valor } : p)) };
  });
}

/** Añade al final un punto con las coordenadas del último, que la persona escribe después. */
export function anadirPunto(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    const ultimo = g.puntos.at(-1);
    return { ...g, puntos: [...g.puntos, { b: ultimo?.b ?? 0, h: ultimo?.h ?? 0 }] };
  });
}

/** Quita el último punto; un gálibo conserva al menos dos. */
export function quitarUltimoPunto(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    if (g.puntos.length <= PUNTOS_MINIMOS) throw new ErrorEdicionGalibos('puntos_minimos');
    return { ...g, puntos: g.puntos.slice(0, -1) };
  });
}
