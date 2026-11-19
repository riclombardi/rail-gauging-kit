// Modelo de una colección de gálibos de referencia (SPEC.md, sección 6). Una colección es un fichero con uno o
// varios gálibos ("G1", "GA", "GB"...). Cada gálibo es la mitad derecha de un contorno simétrico respecto al eje
// de vía: una lista de puntos (b, h), donde `b` es la distancia lateral al eje y `h` la altura sobre el plano de
// rodadura, ambas en metros. El contorno se dibuja uniendo los puntos en el orden de la lista, de abajo arriba, y
// el último se une con su simétrico. Suele estar en el eje (b = 0), y aunque no hace falta, se conserva: en el
// cálculo se mueve menos que el punto de b > 0 de su altura.
//
// El nombre de un punto (P o PT) no se guarda: lo da la aplicación cada vez que cambia el gálibo, con las reglas
// de `reglas.ts`.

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

/** Un gálibo: su nombre, que lo identifica en la colección, su tipo y sus puntos, en el orden en que se unen para dibujarlo. */
export interface Galibo {
  nombre: string;
  tipo: TipoGalibo;
  puntos: PuntoGalibo[];
}

/** El fichero: uno o varios gálibos, cada uno con un nombre distinto. */
export interface ColeccionGalibos {
  version_esquema: typeof VERSION_ESQUEMA;
  galibos: Galibo[];
}
