// Ediciones de una colección de gálibos (SPEC.md, sección 6). Cada una devuelve una colección nueva sin tocar
// la anterior, así el historial de deshacer solo guarda colecciones. Los errores son códigos, que traduce la
// interfaz. Los valores pueden quedar a medio hacer (puntos repetidos...): los señala `validacion.ts`.
import { esReferencia } from './datosBasicos';
import { respetaOrden } from './orden';
import { enRango, rangoDe } from './rangos';
import { COORDENADAS, TIPOS_GALIBO, type ColeccionGalibos, type Coordenada, type Galibo, type PuntoGalibo, type TipoGalibo } from './modelo';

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
  | 'sin_reglas'
  | 'datos_no_propios'
  | 'dato_desconocido'
  | 'dato_no_positivo'
  | 'formula_no_valida'
  | 'referencia_no_valida'
  | 'sin_kh'
  | 'horquilla_inexistente'
  | 'kh_limite_fuera_de_orden'
  | 'kh_limites_minimos'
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

const ocupado = (c: ColeccionGalibos, nombre: string, salvo: number) => c.galibos.some((g, k) => k !== salvo && g.nombre.trim() === nombre);

/** Renombra un gálibo; las referencias «mismos datos que» a él pasan a llamarlo por el nombre nuevo. */
export function renombrarGalibo(c: ColeccionGalibos, i: number, nombre: string): ColeccionGalibos {
  const limpio = nombre.trim();
  if (limpio === '') throw new ErrorEdicionGalibos('galibo_sin_nombre');
  if (ocupado(c, limpio, i)) throw new ErrorEdicionGalibos('galibo_repetido', limpio);
  const antiguo = galiboEn(c, i).nombre;
  const conReferencia = (g: Galibo): Galibo =>
    g.reglas && esReferencia(g.reglas.datos) && g.reglas.datos.mismos_datos_que === antiguo ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: limpio } } } : g;
  return { ...c, galibos: c.galibos.map((g, k) => (k === i ? { ...g, nombre: limpio } : conReferencia(g))) };
}

/** Los dos puntos con los que empieza un gálibo, a 0: la persona los escribe, y `validacion.ts` los señala hasta entonces. */
function puntosIniciales(): PuntoGalibo[] {
  return [{ b: 0, h: 0 }, { b: 0, h: 0 }];
}

/** ¿Tiene el gálibo puntos escritos, es decir, algo más que los dos puntos a 0 con los que empieza? */
export function tienePuntosEscritos(g: Galibo): boolean {
  return g.puntos.length !== PUNTOS_MINIMOS || g.puntos.some((p) => p.b !== 0 || p.h !== 0);
}

/**
 * Cambia el tipo del gálibo `i` y **borra sus puntos**, que no valdrían para el tipo nuevo (cada tipo tiene sus
 * rangos y su orden): el gálibo vuelve a empezar con los dos puntos a 0. Con el mismo tipo no hace nada.
 */
export function cambiarTipo(c: ColeccionGalibos, i: number, tipo: TipoGalibo): ColeccionGalibos {
  if (!TIPOS_GALIBO.includes(tipo)) throw new ErrorEdicionGalibos('tipo_no_valido', String(tipo));
  return c.galibos[i]?.tipo === tipo ? c : cambiarGalibo(c, i, (g) => ({ ...g, tipo, puntos: puntosIniciales() }));
}

/** `base` si ningún gálibo se llama así; si no, `base 2`, `base 3`... */
export function nombreLibre(c: ColeccionGalibos, base: string): string {
  if (!ocupado(c, base, -1)) return base;
  let n = 2;
  while (ocupado(c, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Gálibo nuevo, de partes altas, con dos puntos a 0 que la persona escribe (y que `validacion.ts` señala hasta entonces). */
export function galiboNuevo(nombre: string): Galibo {
  return { nombre, tipo: 'partes_altas', puntos: puntosIniciales() };
}

/** Añade al final de la colección un gálibo nuevo. */
export function anadirGalibo(c: ColeccionGalibos, nombre: string): ColeccionGalibos {
  return { ...c, galibos: [...c.galibos, galiboNuevo(nombreLibre(c, nombre))] };
}

/** Añade, justo después del gálibo `i`, una copia suya con otro nombre. */
export function duplicarGalibo(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const original = galiboEn(c, i);
  const copia: Galibo = { ...structuredClone(original), nombre: nombreLibre(c, original.nombre.trim()) };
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
