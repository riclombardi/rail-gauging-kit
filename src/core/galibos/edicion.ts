// Ediciones de una colección de gálibos (SPEC.md, sección 6). Cada una devuelve una colección nueva sin tocar
// la anterior, así el historial de deshacer solo guarda colecciones. Los errores son códigos, que traduce la
// interfaz. Los valores pueden quedar a medio hacer (puntos repetidos...): los señala `validacion.ts`.
import { enRango, rangoDe } from './rangos';
import { COORDENADAS, TIPOS_GALIBO, type ColeccionGalibos, type Coordenada, type Galibo, type TipoGalibo } from './modelo';

export type CodigoEdicion =
  | 'galibo_inexistente'
  | 'galibo_sin_nombre'
  | 'galibo_repetido'
  | 'ultimo_galibo'
  | 'punto_inexistente'
  | 'puntos_minimos'
  | 'valor_no_valido'
  | 'fuera_de_rango'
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

export function renombrarGalibo(c: ColeccionGalibos, i: number, nombre: string): ColeccionGalibos {
  const limpio = nombre.trim();
  if (limpio === '') throw new ErrorEdicionGalibos('galibo_sin_nombre');
  if (ocupado(c, limpio, i)) throw new ErrorEdicionGalibos('galibo_repetido', limpio);
  return cambiarGalibo(c, i, (g) => ({ ...g, nombre: limpio }));
}

/** Cambia el tipo del gálibo `i`. */
export function cambiarTipo(c: ColeccionGalibos, i: number, tipo: TipoGalibo): ColeccionGalibos {
  if (!TIPOS_GALIBO.includes(tipo)) throw new ErrorEdicionGalibos('tipo_no_valido', String(tipo));
  return cambiarGalibo(c, i, (g) => ({ ...g, tipo }));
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
  return { nombre, tipo: 'partes_altas', puntos: [{ b: 0, h: 0 }, { b: 0, h: 0 }] };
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

/** Una coordenada es un número dentro del rango que le corresponde al tipo del gálibo (`rangos.ts`). */
function exigirCoordenada(tipo: TipoGalibo, coordenada: Coordenada, valor: number): void {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  if (!enRango(valor, rangoDe(tipo, coordenada))) throw new ErrorEdicionGalibos('fuera_de_rango', coordenada);
}

/** Escribe una coordenada (`b` o `h`) del punto `k` del gálibo `i`, que debe estar en el rango de su tipo. */
export function escribirCoordenada(c: ColeccionGalibos, i: number, k: number, coordenada: Coordenada, valor: number): ColeccionGalibos {
  if (!COORDENADAS.includes(coordenada)) throw new ErrorEdicionGalibos('valor_no_valido', coordenada);
  return cambiarGalibo(c, i, (g) => {
    puntoEn(g, k);
    exigirCoordenada(g.tipo, coordenada, valor);
    return { ...g, puntos: g.puntos.map((p, j) => (j === k ? { ...p, [coordenada]: valor } : p)) };
  });
}

/** Inserta, justo después del punto `k`, otro con sus mismas coordenadas. */
export function insertarPuntoDespues(c: ColeccionGalibos, i: number, k: number): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    puntoEn(g, k);
    const p = g.puntos[k]!;
    return { ...g, puntos: [...g.puntos.slice(0, k + 1), { b: p.b, h: p.h }, ...g.puntos.slice(k + 1)] };
  });
}

/** Quita el punto `k`; un gálibo conserva al menos dos. */
export function quitarPunto(c: ColeccionGalibos, i: number, k: number): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    puntoEn(g, k);
    if (g.puntos.length <= PUNTOS_MINIMOS) throw new ErrorEdicionGalibos('puntos_minimos');
    return { ...g, puntos: g.puntos.filter((_, j) => j !== k) };
  });
}

/** Sube (`-1`) o baja (`1`) el punto `k` una posición en la lista, que es el orden en que se unen para dibujar. */
export function moverPunto(c: ColeccionGalibos, i: number, k: number, sentido: -1 | 1): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    puntoEn(g, k);
    const destino = k + sentido;
    if (!g.puntos[destino]) throw new ErrorEdicionGalibos('punto_inexistente', String(destino));
    const puntos = [...g.puntos];
    [puntos[k], puntos[destino]] = [puntos[destino]!, puntos[k]!];
    return { ...g, puntos };
  });
}
