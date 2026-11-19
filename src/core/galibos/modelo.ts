// Modelo de una colección de gálibos de referencia (SPEC.md, sección 6). Una colección es un fichero con uno o
// varios gálibos ("G1", "GA", "GB"...). Cada gálibo es la mitad derecha de un contorno simétrico respecto al eje
// de vía: una lista de puntos (b, h), de abajo arriba, donde `b` es la distancia lateral al eje y `h` la altura
// sobre el plano de rodadura, ambas en metros. El último punto suele estar en el eje (b = 0).
//
// El nombre de un punto (`P` o `PT`) lo darán más adelante unas reglas geométricas: hoy viene en los datos y la
// interfaz no lo edita.

export const VERSION_ESQUEMA = 1;

/** Nombre de los puntos con significado propio: P y PT. Los demás no tienen nombre. */
export const NOMBRES_PUNTO = ['P', 'PT'] as const;
export type NombrePunto = (typeof NOMBRES_PUNTO)[number];

export interface PuntoGalibo {
  /** Distancia lateral al eje de vía, en metros. */
  b: number;
  /** Altura sobre el plano de rodadura, en metros. */
  h: number;
  nombre_punto: NombrePunto | null;
}

/** Las dos coordenadas de un punto. */
export const COORDENADAS = ['b', 'h'] as const;
export type Coordenada = (typeof COORDENADAS)[number];

/** Un gálibo: su nombre, que lo identifica en la colección, una descripción libre y sus puntos, de abajo arriba. */
export interface Galibo {
  nombre: string;
  descripcion: string;
  puntos: PuntoGalibo[];
}

/** El fichero: uno o varios gálibos, cada uno con un nombre distinto. */
export interface ColeccionGalibos {
  version_esquema: typeof VERSION_ESQUEMA;
  galibos: Galibo[];
}
