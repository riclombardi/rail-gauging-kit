// Modelo de una colección de gálibos de referencia (SPEC.md, sección 6). Una colección es un fichero con uno o
// varios gálibos ("G1", "GA", "GB"...). Cada gálibo es la mitad derecha de un contorno simétrico respecto al eje
// de vía: una lista de puntos (b, h), donde `b` es la distancia lateral al eje y `h` la altura sobre el plano de
// rodadura, ambas en metros. El contorno se dibuja uniendo los puntos en el orden de la lista, de abajo arriba, y
// se cierra con un último punto en el eje de vía (b = 0) a la altura del punto PT, que no se guarda: se deduce
// (`puntoDelEje`, en `reglas.ts`).
//
// Tampoco se guarda el nombre de un punto (P o PT): lo da la aplicación cada vez que cambia el gálibo, con las
// reglas de `reglas.ts`.

import type { Valor } from '../formula';

export const VERSION_ESQUEMA = 1;

export interface PuntoGalibo {
  /** Distancia lateral al eje de vía, en metros. */
  b: number;
  /** Altura sobre el plano de rodadura, en metros. */
  h: number;
}

/** Las dos coordenadas de un punto. */
export const COORDENADAS = ['b', 'h'] as const;
export type Coordenada = (typeof COORDENADAS)[number];

/** Tipos de gálibo, fijos: las partes altas, las partes bajas y el gálibo del pantógrafo. */
export const TIPOS_GALIBO = ['partes_altas', 'partes_bajas', 'pantografo'] as const;
export type TipoGalibo = (typeof TIPOS_GALIBO)[number];

// Reglas asociadas a un gálibo: las tablas de valores que usa el cálculo cinemático (EN 15273, «values to be
// considered for kinematic gauge calculations»). Todo gálibo las tiene: sus datos básicos son propios o «referencia a»
// los de otro gálibo, y la tabla de k_h existe si y solo si el s0 de esos datos, o algún saliente, lleva k_h.

/** Los datos básicos de las reglas, fijos: su identificador es también su clave en el JSON. */
export const IDS_DATOS = ['L', 'D0', 'I0', 'hc0', 's0', 'eta0r', 'Dmax', 'Imax', 'Ic', 'lnom', 'lmax', 'Rmin', 'Rvmin'] as const;
export type IdDato = (typeof IDS_DATOS)[number];

/**
 * Los datos básicos. Todos son números, salvo `s0`, que puede ser también una fórmula (en forma canónica) cuya única
 * variable posible es `kh` (k_h). `Ic` es opcional en los gálibos de partes bajas (GEI1 lo tiene y GI1 no): falta si no se da (`esDatoOpcional`).
 */
export type DatosBasicos = { [K in Exclude<IdDato, 'Ic'>]: K extends 's0' ? Valor : number } & { Ic?: number };

/**
 * En lugar de repetir los datos básicos, una referencia a otro gálibo de la colección, por su nombre. El gálibo al que se
 * refiere tiene que tener datos propios, no otra referencia: así no hay cadenas ni ciclos.
 */
export interface ReferenciaDatos {
  mismos_datos_que: string;
}

/**
 * La tabla de k_h: sus valores dependen de la altura h_CR, que se divide en horquillas. `limites` son los extremos
 * de las horquillas, crecientes, y cada uno pertenece a la horquilla de arriba; `valores` tiene uno más que
 * `limites`: el de la horquilla por debajo del primer límite, y luego el de cada una hasta la que está por encima
 * del último. Cada valor es un número o una fórmula (en forma canónica) cuya única variable posible es `hCR` (h_CR).
 */
export interface TablaKh {
  limites: number[];
  valores: Valor[];
}

/** Los dos lados de una curva de la vía, de los que la tabla de salientes da cada fórmula. */
export const CURVAS = ['interior', 'exterior'] as const;
export type Curva = (typeof CURVAS)[number];

/** Una fila de la tabla de salientes: la fórmula del saliente en la curva interior y en la exterior. */
export type FilaSalientes = { [C in Curva]: Valor };

/**
 * La tabla de salientes laterales por la curva (S_R,i y S_R,a): sus fórmulas dependen del radio R, que se divide en
 * horquillas como la altura en la tabla de k_h. `limites` son los extremos de las horquillas, crecientes, y cada uno
 * pertenece a la horquilla de arriba (`R ≥ límite`); `filas` tiene una más que límites, de la horquilla de menor
 * radio a la de mayor (que llega hasta infinito). Cada valor es un número o una fórmula (en forma canónica) cuyas
 * únicas variables posibles son `R` y `kh`. El saliente por sobreancho de vía no se guarda: su fórmula es fija.
 */
export interface TablaSalientes {
  limites: number[];
  filas: FilaSalientes[];
}

/**
 * La tabla de salientes con horquillas de altura (opción de los gálibos cuyos salientes dependen de h_CR, como BE1): primero se
 * elige la horquilla de h_CR y, dentro de ella, la de radio. `limites_hcr` son los extremos de las horquillas de altura,
 * crecientes, y **cada uno pertenece a la horquilla de abajo** (`h_CR ≤ límite`), como en la norma; `tablas` tiene una más que
 * límites, de la horquilla de menor altura a la de mayor, y cada una es una tabla de radios con sus propios límites y filas.
 */
export interface TablaSalientesPorAltura {
  limites_hcr: number[];
  tablas: TablaSalientes[];
}

/** Los salientes de un gálibo cuando no son una referencia: una tabla de radios o, con horquillas de altura, una por horquilla. */
export type SalientesPropios = TablaSalientes | TablaSalientesPorAltura;

/**
 * En lugar de repetir su tabla de salientes, una referencia a la de otro gálibo de la colección, por su nombre. Como en
 * los datos básicos, el gálibo al que se refiere tiene que tener tabla propia, no otra referencia.
 */
export interface ReferenciaSalientes {
  mismos_salientes_que: string;
}

/** Los salientes verticales: hacia abajo (S_v,u) y hacia arriba (S_v,o). */
export const SALIENTES_VERTICALES = ['inferior', 'superior'] as const;
export type SalienteVertical = (typeof SALIENTES_VERTICALES)[number];

/**
 * Las fórmulas de los salientes verticales de un gálibo, cada una un número o una fórmula (en forma canónica) cuyas únicas
 * variables posibles son `Rv` (el radio vertical) y `hCR` (la altura del punto). Qué salientes tiene cada tipo de gálibo lo da
 * `salientesVerticalesDe`: las partes altas, los dos; las partes bajas, solo el inferior, y el pantógrafo, ninguno.
 */
export type TablaVerticales = { [S in SalienteVertical]?: Valor };

/** En lugar de repetir sus fórmulas, una referencia a las de otro gálibo del mismo tipo, por su nombre, que tiene que tenerlas propias. */
export interface ReferenciaVerticales {
  mismos_salientes_verticales_que: string;
}

export interface ReglasGalibo {
  datos: DatosBasicos | ReferenciaDatos;
  /** La tabla de k_h: solo la hay si el s0 de los datos, o algún saliente, lleva k_h. */
  kh?: TablaKh;
  /** La tabla de salientes laterales: propia (con o sin horquillas de altura), o una referencia a la de otro gálibo. */
  salientes: SalientesPropios | ReferenciaSalientes;
  /** Las fórmulas de los salientes verticales, propias o una referencia: solo las hay en los tipos que los tienen. */
  salientes_verticales?: TablaVerticales | ReferenciaVerticales;
}

/** Un gálibo: su nombre, que lo identifica en la colección, su tipo, sus puntos, en el orden en que se unen para dibujarlo, y sus reglas, que siempre tiene. */
export interface Galibo {
  nombre: string;
  tipo: TipoGalibo;
  puntos: PuntoGalibo[];
  reglas: ReglasGalibo;
}

/** El fichero: uno o varios gálibos, cada uno con un nombre distinto. */
export interface ColeccionGalibos {
  version_esquema: typeof VERSION_ESQUEMA;
  galibos: Galibo[];
}
