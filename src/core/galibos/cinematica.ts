// Lo que se calcula con las reglas de un gálibo (SPEC.md, sección 6): a qué datos básicos remite una referencia, el valor
// de k_h a una altura y el de s0. Funciones puras.
import { evaluarValor } from '../formula';
import { esReferencia, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import type { ColeccionGalibos, DatosBasicos, Galibo, TablaKh } from './modelo';
import { ALTURA_DE_SEPARACION } from './rangos';
import { puntoDelEje, tienePuntosPPT } from './reglas';

/** Por qué no se pueden resolver unos datos que son una referencia. */
export type ErrorReferencia = 'inexistente' | 'ciclica' | 'sin_reglas';

export type DatosResueltos = { ok: true; datos: DatosBasicos } | { ok: false; error: ErrorReferencia; galibo: string };

/**
 * Los datos básicos del gálibo `i`, siguiendo las referencias («mismos datos que...») hasta unos datos propios. Una
 * cadena de referencias vale; un ciclo, una referencia a un gálibo que no existe o que no tiene reglas, no. `null`
 * si el gálibo no tiene reglas.
 */
export function resolverDatos(c: ColeccionGalibos, i: number): DatosResueltos | null {
  const visitados = new Set<number>();
  let actual = i;
  for (;;) {
    const g = c.galibos[actual];
    if (!g?.reglas) return actual === i ? null : { ok: false, error: 'sin_reglas', galibo: g?.nombre ?? '' };
    const datos = g.reglas.datos;
    if (!esReferencia(datos)) return { ok: true, datos };
    visitados.add(actual);
    const destino = c.galibos.findIndex((x) => x.nombre === datos.mismos_datos_que);
    if (destino === -1) return { ok: false, error: 'inexistente', galibo: datos.mismos_datos_que };
    if (visitados.has(destino)) return { ok: false, error: 'ciclica', galibo: datos.mismos_datos_que };
    actual = destino;
  }
}

/** El dominio de una tabla de k_h: las alturas h_CR que abarca. */
export interface DominioKh {
  min: number;
  max: number;
}

/**
 * El dominio de la tabla de k_h de un gálibo, fijo y que el usuario no cambia: de 0,4 m (la altura que separa las
 * partes bajas de las altas) a la cota del PT, la altura máxima del gálibo. Solo los gálibos de partes altas tienen
 * tabla de k_h; null si el tipo no la tiene o el gálibo no tiene PT.
 */
export function dominioKh(g: Galibo): DominioKh | null {
  if (!tienePuntosPPT(g.tipo)) return null;
  const eje = puntoDelEje(g.puntos, g.tipo);
  return eje ? { min: ALTURA_DE_SEPARACION, max: eje.h } : null;
}

/** Índice de la horquilla de la tabla a la que pertenece una altura: cada límite pertenece a la horquilla de arriba. */
export function horquillaDe(limites: readonly number[], hCR: number): number {
  return limites.filter((limite) => hCR >= limite).length;
}

/** k_h a la altura h_CR, según la tabla. NaN si la fórmula de la horquilla no es válida. */
export function valorKh(kh: TablaKh, hCR: number): number {
  const valor = kh.valores[horquillaDe(kh.limites, hCR)];
  return valor === undefined ? Number.NaN : evaluarValor(valor, { [VARIABLE_ALTURA]: hCR });
}

/**
 * s0 a la altura h_CR: el número escrito o, si es una fórmula, evaluada con el k_h de la tabla a esa altura. NaN si
 * hace falta k_h y no hay tabla.
 */
export function valorS0(datos: DatosBasicos, kh: TablaKh | undefined, hCR: number): number {
  if (typeof datos.s0 === 'number') return datos.s0;
  return kh ? evaluarValor(datos.s0, { [VARIABLE_KH]: valorKh(kh, hCR) }) : Number.NaN;
}
