// What is computed with the rules of a gauge (SPEC.md, section 6): which basic data a reference points to, the value of k_h at a height and that of
// s0. Pure functions.
import { evaluarValor } from '../formula';
import { esReferencia, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import type { ColeccionGalibos, Curva, DatosBasicos, Galibo, SalienteVertical, SalientesPropios, TablaKh, TablaSalientes, TablaVerticales } from './modelo';
import { ALTURA_DE_SEPARACION, RANGOS_H } from './rangos';
import { puntoDelEje } from './reglas';
import { esReferenciaSalientes, tablaDeRadiosEn, VARIABLE_RADIO } from './salientes';
import { esReferenciaVerticales, VARIABLE_RADIO_VERTICAL } from './salientesVerticales';

/** Why some data that are a reference cannot be resolved. */
export type ErrorReferencia = 'inexistente' | 'no_propios';

export type DatosResueltos = { ok: true; datos: DatosBasicos } | { ok: false; error: ErrorReferencia; galibo: string };

/**
 * The basic data of gauge `i`: its own or, if it is a reference, those of the gauge it refers to, which must exist and have own data (a reference
 * cannot point to another one: so there are no cycles).
 */
export function resolverDatos(c: ColeccionGalibos, i: number): DatosResueltos {
  const datos = c.galibos[i]?.reglas.datos;
  if (!datos) return { ok: false, error: 'inexistente', galibo: '' };
  if (!esReferencia(datos)) return { ok: true, datos };
  const destino = c.galibos.find((g) => g.tipo === c.galibos[i]!.tipo && g.nombre === datos.mismos_datos_que);
  if (!destino) return { ok: false, error: 'inexistente', galibo: datos.mismos_datos_que };
  return esReferencia(destino.reglas.datos) ? { ok: false, error: 'no_propios', galibo: destino.nombre } : { ok: true, datos: destino.reglas.datos };
}

export type SalientesResueltos = { ok: true; tabla: SalientesPropios } | { ok: false; error: ErrorReferencia; galibo: string };

/** The projections table of gauge `i`: its own or, if it is a reference, that of the gauge it refers to, which must exist and have its own table. */
export function resolverSalientes(c: ColeccionGalibos, i: number): SalientesResueltos {
  const salientes = c.galibos[i]?.reglas.salientes;
  if (!salientes) return { ok: false, error: 'inexistente', galibo: '' };
  if (!esReferenciaSalientes(salientes)) return { ok: true, tabla: salientes };
  const destino = c.galibos.find((g) => g.tipo === c.galibos[i]!.tipo && g.nombre === salientes.mismos_salientes_que);
  if (!destino) return { ok: false, error: 'inexistente', galibo: salientes.mismos_salientes_que };
  return esReferenciaSalientes(destino.reglas.salientes) ? { ok: false, error: 'no_propios', galibo: destino.nombre } : { ok: true, tabla: destino.reglas.salientes };
}

export type VerticalesResueltos = { ok: true; tabla: TablaVerticales } | { ok: false; error: ErrorReferencia; galibo: string };

/**
 * The formulas of the vertical projections of gauge `i`: its own or, if it is a reference, those of the gauge of its type it refers to, which must
 * exist and have its own. Fails as `inexistente` if the type has no vertical projections.
 */
export function resolverVerticales(c: ColeccionGalibos, i: number): VerticalesResueltos {
  const origen = c.galibos[i];
  const verticales = origen?.reglas.salientes_verticales;
  if (!origen || !verticales) return { ok: false, error: 'inexistente', galibo: '' };
  if (!esReferenciaVerticales(verticales)) return { ok: true, tabla: verticales };
  const destino = c.galibos.find((g) => g.tipo === origen.tipo && g.nombre === verticales.mismos_salientes_verticales_que);
  if (!destino?.reglas.salientes_verticales) return { ok: false, error: 'inexistente', galibo: verticales.mismos_salientes_verticales_que };
  const propias = destino.reglas.salientes_verticales;
  return esReferenciaVerticales(propias) ? { ok: false, error: 'no_propios', galibo: destino.nombre } : { ok: true, tabla: propias };
}

/** The domain of a k_h table: the heights h_CR it covers. */
export interface DominioKh {
  min: number;
  max: number;
}

/**
 * The domain of the k_h table of a gauge, fixed and not changed by the user: in the upper parts, from 0,4 m (the height that separates the lower
 * parts from the upper ones) to the PT height, the maximum height of the gauge; in the lower parts, from 0 to 0,4 m. null if the type has no k_h
 * table (the pantograph) or the upper-parts gauge has no PT.
 */
export function dominioKh(g: Galibo): DominioKh | null {
  return DOMINIOS_KH[g.tipo](g);
}

/** The domain by type: the upper parts, from 0,4 m to the PT height; the lower ones, from 0 to 0,4 m; the pantograph has no table. */
const DOMINIOS_KH: Record<Galibo['tipo'], (g: Galibo) => DominioKh | null> = {
  partes_altas: (g) => {
    const eje = puntoDelEje(g.puntos, g.tipo);
    return eje ? { min: ALTURA_DE_SEPARACION, max: eje.h } : null;
  },
  partes_bajas: () => ({ min: 0, max: ALTURA_DE_SEPARACION }),
  pantografo: () => null,
};

/**
 * The ends between which the limits of the height brackets of the lateral projections must fall: the domain of the k_h table (upper and lower parts)
 * or, for the pantograph, which has none, the range of its heights. In the upper parts, the bottom end goes down to the lowest point of the gauge if
 * it is below 0,4 m (BE1 reaches 0,1 m). null if it is not known (upper parts without PT).
 */
export function dominioAlturasSalientes(g: Galibo): DominioKh | null {
  if (g.tipo === 'pantografo') return { min: RANGOS_H.pantografo.min, max: RANGOS_H.pantografo.max };
  const dominio = dominioKh(g);
  if (!dominio || g.tipo !== 'partes_altas') return dominio;
  return { min: Math.min(dominio.min, ...g.puntos.map((p) => p.h).filter(Number.isFinite)), max: dominio.max };
}

/** Index of the bracket of the table to which a height belongs: each limit belongs to the upper bracket. */
export function horquillaDe(limites: readonly number[], hCR: number): number {
  return limites.filter((limite) => hCR >= limite).length;
}

/** k_h at height h_CR, according to the table. NaN if the formula of the bracket is not valid. */
export function valorKh(kh: TablaKh, hCR: number): number {
  const valor = kh.valores[horquillaDe(kh.limites, hCR)];
  return valor === undefined ? Number.NaN : evaluarValor(valor, { [VARIABLE_ALTURA]: hCR });
}

/** s0 at height h_CR: the written number or, if it is a formula, evaluated with the k_h of the table at that height. NaN if k_h is needed and there is no table. */
export function valorS0(datos: DatosBasicos, kh: TablaKh | undefined, hCR: number): number {
  if (typeof datos.s0 === 'number') return datos.s0;
  return kh ? evaluarValor(datos.s0, { [VARIABLE_KH]: valorKh(kh, hCR) }) : Number.NaN;
}

/**
 * The lateral projection by the curve (S_R,i or S_R,a) at a radius R: the formula of the radius bracket to which R belongs (inside the height bracket
 * of h_CR, if the table has them), with R and with the k_h of the table at height h_CR. NaN if the formula is not valid or k_h is needed and there is
 * no table.
 */
export function valorSaliente(tabla: SalientesPropios, kh: TablaKh | undefined, curva: Curva, radio: number, hCR: number): number {
  const deRadios = tablaDeRadiosEn(tabla, hCR);
  return deRadios ? valorSalienteConKh(deRadios, kh ? valorKh(kh, hCR) : Number.NaN, curva, radio) : Number.NaN;
}

/** The same with k_h already computed at the relevant height (NaN if there is no table), so as not to look it up again for every radius. */
export function valorSalienteConKh(tabla: TablaSalientes, valorDeKh: number, curva: Curva, radio: number): number {
  const fila = tabla.filas[horquillaDe(tabla.limites, radio)];
  if (!fila) return Number.NaN;
  return evaluarValor(fila[curva], { [VARIABLE_RADIO]: radio, [VARIABLE_KH]: valorDeKh });
}

/**
 * The projection due to track gauge widening, S_l = [l − l_nom]₍>0₎ / 2: the positive part of the difference between the track gauge l and the
 * nominal one, shared out on each side. Its formula is the same for all gauges and is not stored in the rules.
 */
export function salienteSobreancho(l: number, lnom: number): number {
  return Math.max(l - lnom, 0) / 2;
}

/**
 * The vertical projection (downwards, S_v,u, or upwards, S_v,o) at a vertical radius Rv and at the height h_CR of the point: the formula of the gauge
 * with those two variables. The lower one usually carries the minimum with h_CR (`min(hCR;50/Rv)`) so that the point does not go below zero. NaN if
 * the gauge does not have that projection or the formula is not valid.
 */
export function valorSalienteVertical(tabla: TablaVerticales, cual: SalienteVertical, radioVertical: number, hCR: number): number {
  const valor = tabla[cual];
  return valor === undefined ? Number.NaN : evaluarValor(valor, { [VARIABLE_RADIO_VERTICAL]: radioVertical, [VARIABLE_ALTURA]: hCR });
}
