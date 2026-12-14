// Model of a collection of reference gauges (SPEC.md, section 6). A collection is a file with one or several gauges ("G1", "GA", "GB"...). Each gauge
// is the right half of a contour symmetric about the track axis: a list of points (b, h), where `b` is the lateral distance to the axis and `h` the
// height above the running table, both in metres. The contour is drawn by joining the points in list order, from bottom to top, and is closed with a
// last point on the track axis (b = 0) at the height of the PT point, which is not stored: it is deduced (`puntoDelEje`, in `reglas.ts`).
//
// The name of a point (P or PT) is not stored either: the application gives it every time the gauge changes, with the rules of `reglas.ts`.

import type { Valor } from '../formula';

export const VERSION_ESQUEMA = 1;

export interface PuntoGalibo {
  /** Lateral distance to the track axis, in metres. */
  b: number;
  /** Height above the running table, in metres. */
  h: number;
}

/** The two coordinates of a point. */
export const COORDENADAS = ['b', 'h'] as const;
export type Coordenada = (typeof COORDENADAS)[number];

/** Gauge types, fixed: the upper parts, the lower parts and the pantograph gauge. */
export const TIPOS_GALIBO = ['partes_altas', 'partes_bajas', 'pantografo'] as const;
export type TipoGalibo = (typeof TIPOS_GALIBO)[number];

// Rules associated with a gauge: the tables of values used by the kinematic calculation (EN 15273, «values to be considered for kinematic gauge
// calculations»). Every gauge has them: its basic data are own or «reference to» those of another gauge, and the k_h table exists if and only if the
// s0 of that data, or some projection, carries k_h.

/** The basic data of the rules, fixed: their identifier is also their key in the JSON. */
export const IDS_DATOS = ['L', 'D0', 'I0', 'hc0', 's0', 'eta0r', 'Dmax', 'Imax', 'Ic', 'lnom', 'lmax', 'Rmin', 'Rvmin'] as const;
export type IdDato = (typeof IDS_DATOS)[number];

/**
 * The basic data. All are numbers, except `s0`, which can also be a formula (in canonical form) whose only possible variable is `kh` (k_h). `Ic` is
 * optional in the lower-parts gauges (GEI1 has it and GI1 does not): it is missing if not given (`esDatoOpcional`).
 */
export type DatosBasicos = { [K in Exclude<IdDato, 'Ic'>]: K extends 's0' ? Valor : number } & { Ic?: number };

/**
 * Instead of repeating the basic data, a reference to another gauge of the collection, by name. The gauge it refers to must have own data, not
 * another reference: so there are no chains or cycles.
 */
export interface ReferenciaDatos {
  mismos_datos_que: string;
}

/**
 * The k_h table: its values depend on the height h_CR, which is divided into brackets. `limites` are the ends of the brackets, increasing, and each
 * belongs to the upper bracket; `valores` has one more than `limites`: that of the bracket below the first limit, and then that of each one up to the
 * one above the last. Each value is a number or a formula (in canonical form) whose only possible variable is `hCR` (h_CR).
 */
export interface TablaKh {
  limites: number[];
  valores: Valor[];
}

/** The two sides of a curve of the track, for which the projections table gives each formula. */
export const CURVAS = ['interior', 'exterior'] as const;
export type Curva = (typeof CURVAS)[number];

/** A row of the projections table: the formula of the projection on the inside curve and on the outside one. */
export type FilaSalientes = { [C in Curva]: Valor };

/**
 * The table of lateral projections by the curve (S_R,i and S_R,a): its formulas depend on the radius R, which is divided into brackets like the
 * height in the k_h table. `limites` are the ends of the brackets, increasing, and each belongs to the upper bracket (`R ≥ limit`); `filas` has one
 * more than limits, from the smallest-radius bracket to the largest (which goes up to infinity). Each value is a number or a formula (in canonical
 * form) whose only possible variables are `R` and `kh`. The projection due to track gauge widening is not stored: its formula is fixed.
 */
export interface TablaSalientes {
  limites: number[];
  filas: FilaSalientes[];
}

/**
 * The projections table with height brackets (an option of the gauges whose projections depend on h_CR, like BE1): first the h_CR bracket is chosen
 * and, inside it, the radius one. `limites_hcr` are the ends of the height brackets, increasing, and **each belongs to the lower bracket** (`h_CR ≤
 * limit`), as in the standard; `tablas` has one more than limits, from the lowest-height bracket to the highest, and each is a radius table with its
 * own limits and rows.
 */
export interface TablaSalientesPorAltura {
  limites_hcr: number[];
  tablas: TablaSalientes[];
}

/** The projections of a gauge when they are not a reference: a radius table or, with height brackets, one per bracket. */
export type SalientesPropios = TablaSalientes | TablaSalientesPorAltura;

/**
 * Instead of repeating its projections table, a reference to that of another gauge of the collection, by name. As with the basic data, the gauge it
 * refers to must have its own table, not another reference.
 */
export interface ReferenciaSalientes {
  mismos_salientes_que: string;
}

/** The vertical projections: downwards (S_v,u) and upwards (S_v,o). */
export const SALIENTES_VERTICALES = ['inferior', 'superior'] as const;
export type SalienteVertical = (typeof SALIENTES_VERTICALES)[number];

/**
 * The formulas of the vertical projections of a gauge, each a number or a formula (in canonical form) whose only possible variables are `Rv` (the
 * vertical radius) and `hCR` (the height of the point). Which projections each type of gauge has is given by `salientesVerticalesDe`: the upper
 * parts, both; the lower parts, only the lower one, and the pantograph, none.
 */
export type TablaVerticales = { [S in SalienteVertical]?: Valor };

/** Instead of repeating its formulas, a reference to those of another gauge of the same type, by name, which must have its own. */
export interface ReferenciaVerticales {
  mismos_salientes_verticales_que: string;
}

export interface ReglasGalibo {
  datos: DatosBasicos | ReferenciaDatos;
  /** The k_h table: it only exists if the s0 of the data, or some projection, carries k_h. */
  kh?: TablaKh;
  /** The lateral projections table: own (with or without height brackets), or a reference to that of another gauge. */
  salientes: SalientesPropios | ReferenciaSalientes;
  /** The formulas of the vertical projections, own or a reference: they only exist in the types that have them. */
  salientes_verticales?: TablaVerticales | ReferenciaVerticales;
}

/** A gauge: its name, which identifies it in the collection, its type, its points, in the order in which they are joined to draw it, and its rules, which it always has. */
export interface Galibo {
  nombre: string;
  tipo: TipoGalibo;
  puntos: PuntoGalibo[];
  reglas: ReglasGalibo;
}

/** The file: one or several gauges, each with a different name. */
export interface ColeccionGalibos {
  version_esquema: typeof VERSION_ESQUEMA;
  galibos: Galibo[];
}
