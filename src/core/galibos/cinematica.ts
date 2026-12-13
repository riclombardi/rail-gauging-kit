// Lo que se calcula con las reglas de un gálibo (SPEC.md, sección 6): a qué datos básicos remite una referencia, el valor
// de k_h a una altura y el de s0. Funciones puras.
import { evaluarValor } from '../formula';
import { esReferencia, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import type { ColeccionGalibos, Curva, DatosBasicos, Galibo, SalienteVertical, SalientesPropios, TablaKh, TablaSalientes, TablaVerticales } from './modelo';
import { ALTURA_DE_SEPARACION, RANGOS_H } from './rangos';
import { puntoDelEje } from './reglas';
import { esReferenciaSalientes, tablaDeRadiosEn, VARIABLE_RADIO } from './salientes';
import { esReferenciaVerticales, VARIABLE_RADIO_VERTICAL } from './salientesVerticales';

/** Por qué no se pueden resolver unos datos que son una referencia. */
export type ErrorReferencia = 'inexistente' | 'no_propios';

export type DatosResueltos = { ok: true; datos: DatosBasicos } | { ok: false; error: ErrorReferencia; galibo: string };

/**
 * Los datos básicos del gálibo `i`: los suyos o, si es una referencia, los del gálibo al que se refiere, que tiene que
 * existir y tener datos propios (una referencia no puede apuntar a otra: así no hay ciclos).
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

/** La tabla de salientes del gálibo `i`: la suya o, si es una referencia, la del gálibo al que se refiere, que tiene que existir y tener tabla propia. */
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
 * Las fórmulas de los salientes verticales del gálibo `i`: las suyas o, si es una referencia, las del gálibo de su tipo al
 * que se refiere, que tiene que existir y tenerlas propias. Falla como `inexistente` si el tipo no tiene salientes verticales.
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

/** El dominio de una tabla de k_h: las alturas h_CR que abarca. */
export interface DominioKh {
  min: number;
  max: number;
}

/**
 * El dominio de la tabla de k_h de un gálibo, fijo y que el usuario no cambia: en las partes altas, de 0,4 m (la altura
 * que separa las partes bajas de las altas) a la cota del PT, la altura máxima del gálibo; en las partes bajas, de 0 a
 * 0,4 m. null si el tipo no tiene tabla de k_h (el pantógrafo) o el gálibo de partes altas no tiene PT.
 */
export function dominioKh(g: Galibo): DominioKh | null {
  return DOMINIOS_KH[g.tipo](g);
}

/** El dominio por tipo: las partes altas, de 0,4 m a la cota del PT; las bajas, de 0 a 0,4 m; el pantógrafo no tiene tabla. */
const DOMINIOS_KH: Record<Galibo['tipo'], (g: Galibo) => DominioKh | null> = {
  partes_altas: (g) => {
    const eje = puntoDelEje(g.puntos, g.tipo);
    return eje ? { min: ALTURA_DE_SEPARACION, max: eje.h } : null;
  },
  partes_bajas: () => ({ min: 0, max: ALTURA_DE_SEPARACION }),
  pantografo: () => null,
};

/**
 * Los extremos entre los que tienen que caer los límites de las horquillas de altura de los salientes laterales: el dominio de la
 * tabla de k_h (partes altas y bajas) o, en el pantógrafo, que no la tiene, el rango de sus alturas. En las partes altas, el extremo
 * de abajo baja hasta el punto más bajo del gálibo si está por debajo de 0,4 m (BE1 llega a 0,1 m). null si no se sabe (partes altas sin PT).
 */
export function dominioAlturasSalientes(g: Galibo): DominioKh | null {
  if (g.tipo === 'pantografo') return { min: RANGOS_H.pantografo.min, max: RANGOS_H.pantografo.max };
  const dominio = dominioKh(g);
  if (!dominio || g.tipo !== 'partes_altas') return dominio;
  return { min: Math.min(dominio.min, ...g.puntos.map((p) => p.h).filter(Number.isFinite)), max: dominio.max };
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

/**
 * El saliente lateral por la curva (S_R,i o S_R,a) a un radio R: la fórmula de la horquilla de radio a la que pertenece R (dentro de la
 * horquilla de altura de h_CR, si la tabla las tiene), con R y con el k_h de la tabla a la altura h_CR. NaN si la fórmula no es
 * válida o hace falta k_h y no hay tabla.
 */
export function valorSaliente(tabla: SalientesPropios, kh: TablaKh | undefined, curva: Curva, radio: number, hCR: number): number {
  const deRadios = tablaDeRadiosEn(tabla, hCR);
  return deRadios ? valorSalienteConKh(deRadios, kh ? valorKh(kh, hCR) : Number.NaN, curva, radio) : Number.NaN;
}

/** Lo mismo con el k_h ya calculado a la altura que toque (NaN si no hay tabla), para no volver a buscarlo en cada radio. */
export function valorSalienteConKh(tabla: TablaSalientes, valorDeKh: number, curva: Curva, radio: number): number {
  const fila = tabla.filas[horquillaDe(tabla.limites, radio)];
  if (!fila) return Number.NaN;
  return evaluarValor(fila[curva], { [VARIABLE_RADIO]: radio, [VARIABLE_KH]: valorDeKh });
}

/**
 * El saliente por sobreancho de vía, S_l = [l − l_nom]₍>0₎ / 2: la parte positiva de la diferencia entre el ancho de vía
 * l y el nominal, repartida a cada lado. Su fórmula es la misma para todos los gálibos y no se guarda en las reglas.
 */
export function salienteSobreancho(l: number, lnom: number): number {
  return Math.max(l - lnom, 0) / 2;
}

/**
 * El saliente vertical (hacia abajo, S_v,u, o hacia arriba, S_v,o) a un radio vertical Rv y a la altura h_CR del punto: la
 * fórmula del gálibo con esas dos variables. La del inferior suele llevar el mínimo con h_CR (`min(hCR;50/Rv)`) para que
 * el punto no baje de cero. NaN si el gálibo no tiene ese saliente o la fórmula no es válida.
 */
export function valorSalienteVertical(tabla: TablaVerticales, cual: SalienteVertical, radioVertical: number, hCR: number): number {
  const valor = tabla[cual];
  return valor === undefined ? Number.NaN : evaluarValor(valor, { [VARIABLE_RADIO_VERTICAL]: radioVertical, [VARIABLE_ALTURA]: hCR });
}
