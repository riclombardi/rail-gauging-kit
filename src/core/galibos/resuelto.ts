// Un gálibo resuelto (SPEC.md, sección 6): un gálibo con todas sus reglas ya puestas, sin referencias a otros gálibos ni a la colección.
// Los datos básicos, los salientes laterales y los salientes verticales de un gálibo pueden ser una referencia a los de otro; aquí se
// siguen una sola vez, y quien calcula recibe un objeto autónomo: `galibo.datos.Dmax`, y no una colección, un índice y el manejo de tres
// clases de referencia rotas. La colección solo la ve `crearBibliotecaGalibos`. Comparte con la colección los objetos, que no se
// modifican nunca (las ediciones devuelven objetos nuevos), así que resolver no copia nada.
import { resolverDatos, resolverSalientes, resolverVerticales } from './cinematica';
import type { ColeccionGalibos, DatosBasicos, PuntoGalibo, TablaKh, TablaSalientes, TablaVerticales, TipoGalibo } from './modelo';

export interface GaliboResuelto {
  readonly nombre: string;
  readonly tipo: TipoGalibo;
  /** La mitad guardada del contorno, en el orden de la tabla. */
  readonly puntos: readonly PuntoGalibo[];
  /** Los datos básicos, propios o los del gálibo al que se refería. */
  readonly datos: DatosBasicos;
  /** La tabla de k_h, que es siempre propia del gálibo; falta si ni `s0` ni sus salientes llevan k_h. */
  readonly kh?: TablaKh;
  /** Los salientes laterales, propios o los del gálibo al que se refería. */
  readonly salientes: TablaSalientes;
  /** Los salientes verticales, propios o los del gálibo al que se refería; faltan en los tipos que no los tienen (el pantógrafo). */
  readonly salientes_verticales?: TablaVerticales;
}

/** Lo que identifica a un gálibo: su tipo y su nombre (el nombre es único dentro de cada tipo). */
export interface IdGalibo {
  readonly tipo: TipoGalibo;
  readonly nombre: string;
}

/** El gálibo `i` de la colección con sus reglas resueltas; null si no existe o alguna de sus referencias no se resuelve. */
function resolverEnColeccion(c: ColeccionGalibos, i: number): GaliboResuelto | null {
  const g = c.galibos[i];
  if (!g) return null;
  const datos = resolverDatos(c, i);
  const salientes = resolverSalientes(c, i);
  if (!datos.ok || !salientes.ok) return null;
  const verticales = g.reglas.salientes_verticales === undefined ? null : resolverVerticales(c, i);
  if (verticales && !verticales.ok) return null;
  return {
    nombre: g.nombre,
    tipo: g.tipo,
    puntos: g.puntos,
    datos: datos.datos,
    ...(g.reglas.kh ? { kh: g.reglas.kh } : {}),
    salientes: salientes.tabla,
    ...(verticales?.ok ? { salientes_verticales: verticales.tabla } : {}),
  };
}

/**
 * Los gálibos de una colección con sus reglas resueltas. Se crea una vez con la colección vigente y quien calcula la usa con un solo
 * argumento, el gálibo (`resolver`), sin pasar la colección de un lado a otro. Es un objeto y no un estado global del núcleo: cada
 * colección nueva (cada edición devuelve una) crea la suya, y las pruebas crean las que necesitan. Resuelve cada gálibo la primera vez
 * que se pide y recuerda el resultado.
 */
export interface BibliotecaGalibos {
  /** El gálibo resuelto; null si no existe o alguna de sus referencias no se resuelve. */
  resolver(id: IdGalibo): GaliboResuelto | null;
  /** Los gálibos que se pueden resolver, en el orden de la colección: los de referencias rotas se dejan fuera. */
  todos(): readonly GaliboResuelto[];
}

const claveDe = (id: IdGalibo) => `${id.tipo}\u0000${id.nombre}`;

export function crearBibliotecaGalibos(c: ColeccionGalibos): BibliotecaGalibos {
  // con un nombre repetido, que solo un fichero puede traer, manda el primero, como al seguir las referencias
  const indices = new Map<string, number>();
  c.galibos.forEach((g, i) => {
    if (!indices.has(claveDe(g))) indices.set(claveDe(g), i);
  });
  const memoria = new Map<number, GaliboResuelto | null>();
  const resolverIndice = (i: number): GaliboResuelto | null => {
    if (!memoria.has(i)) memoria.set(i, resolverEnColeccion(c, i));
    return memoria.get(i) ?? null;
  };
  let todos: GaliboResuelto[] | null = null;
  return {
    resolver: (id) => {
      const i = indices.get(claveDe(id));
      return i === undefined ? null : resolverIndice(i);
    },
    todos: () => (todos ??= c.galibos.flatMap((_, i) => {
      const resuelto = resolverIndice(i);
      return resuelto ? [resuelto] : [];
    })),
  };
}
