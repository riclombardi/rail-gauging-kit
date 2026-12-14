// Edits of a gauge collection (SPEC.md, section 6). Each one returns a new collection without touching the old one, so the undo history only stores
// collections. Errors are codes, which the interface translates. Values may be left half done (repeated points...): `validacion.ts` flags them.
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

/** A gauge needs at least two points to draw a segment. */
export const PUNTOS_MINIMOS = 2;

function galiboEn(c: ColeccionGalibos, i: number): Galibo {
  const g = c.galibos[i];
  if (!g) throw new ErrorEdicionGalibos('galibo_inexistente', String(i));
  return g;
}

/** Applies an edit to gauge `i`. */
export function cambiarGalibo(c: ColeccionGalibos, i: number, cambio: (g: Galibo) => Galibo): ColeccionGalibos {
  const nuevo = cambio(galiboEn(c, i));
  return { ...c, galibos: c.galibos.map((g, k) => (k === i ? nuevo : g)) };
}

// --- Gauges ---

/** Is there another gauge of the same type with that name? Names are unique within each type: there can be an upper-parts `GEE10` and a lower-parts one. */
const ocupado = (c: ColeccionGalibos, nombre: string, tipo: TipoGalibo, salvo: number) => c.galibos.some((g, k) => k !== salvo && g.tipo === tipo && g.nombre.trim() === nombre);

/** Renames a gauge; the «same data as» and «same projections as» references to it, from the gauges of its type, start using the new name. */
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

/** The two points a gauge starts with, at 0: the person writes them, and `validacion.ts` flags them until then. */
function puntosIniciales(): PuntoGalibo[] {
  return [{ b: 0, h: 0 }, { b: 0, h: 0 }];
}

/** `base` if no gauge of that type has that name; otherwise `base 2`, `base 3`... */
export function nombreLibre(c: ColeccionGalibos, base: string, tipo: TipoGalibo): string {
  if (!ocupado(c, base, tipo, -1)) return base;
  let n = 2;
  while (ocupado(c, `${base} ${n}`, tipo, -1)) n++;
  return `${base} ${n}`;
}

/**
 * New gauge of the given type, with two points at 0 and own basic data at 0, which the person writes (and which `validacion.ts` flags until then).
 * The type is not changed afterwards: a gauge is upper parts, lower parts or pantograph from the moment it is created.
 */
export function galiboNuevo(nombre: string, tipo: TipoGalibo): Galibo {
  return { nombre, tipo, puntos: puntosIniciales(), reglas: { datos: datosNulos(tipo), salientes: salientesIniciales(), ...verticalesIniciales(tipo) } };
}

/** Adds a new gauge of the given type at the end of the collection. */
export function anadirGalibo(c: ColeccionGalibos, nombre: string, tipo: TipoGalibo): ColeccionGalibos {
  return { ...c, galibos: [...c.galibos, galiboNuevo(nombreLibre(c, nombre, tipo), tipo)] };
}

/** Adds, right after gauge `i`, a copy of it with another name. */
export function duplicarGalibo(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const original = galiboEn(c, i);
  const copia: Galibo = { ...structuredClone(original), nombre: nombreLibre(c, original.nombre.trim(), original.tipo) };
  return { ...c, galibos: [...c.galibos.slice(0, i + 1), copia, ...c.galibos.slice(i + 1)] };
}

/** Removes gauge `i`. A collection always keeps at least one gauge. */
export function quitarGalibo(c: ColeccionGalibos, i: number): ColeccionGalibos {
  galiboEn(c, i);
  if (c.galibos.length === 1) throw new ErrorEdicionGalibos('ultimo_galibo');
  return { ...c, galibos: c.galibos.filter((_, k) => k !== i) };
}

// --- Points ---

function puntoEn(g: Galibo, k: number): void {
  if (!g.puntos[k]) throw new ErrorEdicionGalibos('punto_inexistente', String(k));
}

/**
 * A coordinate is a number within the range that corresponds to the type of the gauge (`rangos.ts`) and respects the order of the points of that type
 * with its neighbours (`orden.ts`).
 */
function exigirCoordenada(g: Galibo, k: number, coordenada: Coordenada, valor: number): void {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  if (!enRango(valor, rangoDe(g.tipo, coordenada))) throw new ErrorEdicionGalibos('fuera_de_rango', coordenada);
  if (!respetaOrden(g.tipo, g.puntos, k, coordenada, valor)) throw new ErrorEdicionGalibos(coordenada === 'b' ? 'orden_b' : 'orden_h');
}

/** Writes a coordinate (`b` or `h`) of point `k` of gauge `i`, which must be in the range of its type and respect its order. */
export function escribirCoordenada(c: ColeccionGalibos, i: number, k: number, coordenada: Coordenada, valor: number): ColeccionGalibos {
  if (!COORDENADAS.includes(coordenada)) throw new ErrorEdicionGalibos('valor_no_valido', coordenada);
  return cambiarGalibo(c, i, (g) => {
    puntoEn(g, k);
    exigirCoordenada(g, k, coordenada, valor);
    return { ...g, puntos: g.puntos.map((p, j) => (j === k ? { ...p, [coordenada]: valor } : p)) };
  });
}

/** Adds at the end a point with the coordinates of the last one, which the person writes afterwards. */
export function anadirPunto(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    const ultimo = g.puntos.at(-1);
    return { ...g, puntos: [...g.puntos, { b: ultimo?.b ?? 0, h: ultimo?.h ?? 0 }] };
  });
}

/** Removes the last point; a gauge keeps at least two. */
export function quitarUltimoPunto(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    if (g.puntos.length <= PUNTOS_MINIMOS) throw new ErrorEdicionGalibos('puntos_minimos');
    return { ...g, puntos: g.puntos.slice(0, -1) };
  });
}
