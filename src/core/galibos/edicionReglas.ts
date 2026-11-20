// Ediciones de las reglas asociadas a un gálibo (SPEC.md, sección 6): sus datos básicos, que pueden ser propios o los
// de otro gálibo, y la tabla de k_h. Como el resto de ediciones, devuelven una colección nueva sin tocar la anterior
// y fallan con un código de `ErrorEdicionGalibos`. Los valores pueden quedar a medio escribir (los señala la
// validación), salvo lo que no se puede ni escribir: un dato que no es un número positivo, una fórmula que no se lee
// o unos límites que no crecen.
import { compilarFormula, type Valor } from '../formula';
import { dominioKh, resolverDatos } from './cinematica';
import { datosNulos, esReferencia, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import { ALTURA_DE_SEPARACION } from './rangos';
import { tienePuntosPPT } from './reglas';
import { IDS_DATOS, type ColeccionGalibos, type DatosBasicos, type Galibo, type IdDato, type ReglasGalibo, type TablaKh } from './modelo';

function reglasDe(g: Galibo): ReglasGalibo {
  if (!g.reglas) throw new ErrorEdicionGalibos('sin_reglas');
  return g.reglas;
}

function khDe(g: Galibo): TablaKh {
  const kh = reglasDe(g).kh;
  if (!kh) throw new ErrorEdicionGalibos('sin_kh');
  return kh;
}

/** Un gálibo con otras reglas. */
function conReglas(c: ColeccionGalibos, i: number, cambio: (g: Galibo) => ReglasGalibo): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: cambio(g) }));
}

// --- Datos básicos ---

/** Quita las reglas del gálibo `i`, con su tabla de k_h. */
export function quitarReglas(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return cambiarGalibo(c, i, ({ reglas: _, ...g }) => g);
}

/**
 * El gálibo pasa a tener datos básicos propios. Si tenía los de otro gálibo, empieza con una copia suya; si no tenía
 * reglas, con todos a 0, que la validación señala hasta que se escriben. Si ya eran propios, no cambia nada.
 */
export function usarDatosPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const propios = c.galibos[i]?.reglas?.datos;
  if (propios && !esReferencia(propios)) return c;
  return cambiarGalibo(c, i, (g) => {
    const actual = g.reglas?.datos;
    const resuelto = actual ? resolverDatos(c, i) : null;
    const datos = resuelto?.ok ? structuredClone(resuelto.datos) : datosNulos();
    return { ...g, reglas: { ...g.reglas, datos } };
  });
}

/** El gálibo usa los mismos datos básicos que otro de la colección, que no puede ser él mismo ni llevar de vuelta a él. */
export function usarDatosDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  const origen = c.galibos.findIndex((g) => g.nombre === galibo);
  if (origen === -1 || origen === i) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  const nueva = cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: galibo } } }));
  const resuelto = resolverDatos(nueva, i);
  if (resuelto && !resuelto.ok && resuelto.error === 'ciclica') throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return nueva;
}

/** Un dato básico es un número positivo; `s0` puede ser también una fórmula en k_h, que se guarda en forma canónica. */
function valorDeDato(id: IdDato, valor: Valor): Valor {
  if (typeof valor === 'string') {
    if (id !== 's0') throw new ErrorEdicionGalibos('valor_no_valido', id);
    const compilada = compilarFormula(valor, [VARIABLE_KH]);
    if (!compilada.ok) throw new ErrorEdicionGalibos('formula_no_valida', compilada.error.codigo);
    return compilada.canonica;
  }
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  if (valor <= 0) throw new ErrorEdicionGalibos('dato_no_positivo', id);
  return valor;
}

/** Escribe un dato básico propio del gálibo `i`. */
export function escribirDato(c: ColeccionGalibos, i: number, id: IdDato, valor: Valor): ColeccionGalibos {
  if (!IDS_DATOS.includes(id)) throw new ErrorEdicionGalibos('dato_desconocido', id);
  return conReglas(c, i, (g) => {
    const reglas = reglasDe(g);
    if (esReferencia(reglas.datos)) throw new ErrorEdicionGalibos('datos_no_propios');
    const datos = { ...reglas.datos, [id]: valorDeDato(id, valor) } as DatosBasicos;
    return { ...reglas, datos };
  });
}

// --- Tabla de k_h ---

/**
 * El gálibo tiene tabla de k_h, con un límite (dos horquillas) en el extremo de abajo del dominio, que la persona cambia
 * (la validación lo señala hasta entonces), y los valores a 0. Solo los gálibos de partes altas la tienen.
 */
export function activarKh(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conReglas(c, i, (g) => {
    if (!tienePuntosPPT(g.tipo)) throw new ErrorEdicionGalibos('kh_solo_partes_altas');
    return { ...reglasDe(g), kh: { limites: [ALTURA_DE_SEPARACION], valores: [0, 0] } };
  });
}

/** Quita la tabla de k_h del gálibo. */
export function quitarKh(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conReglas(c, i, (g) => {
    khDe(g);
    const { kh: _, ...reglas } = reglasDe(g);
    return reglas;
  });
}

function conKh(c: ColeccionGalibos, i: number, cambio: (kh: TablaKh, g: Galibo) => TablaKh): ColeccionGalibos {
  return conReglas(c, i, (g) => ({ ...reglasDe(g), kh: cambio(khDe(g), g) }));
}

/**
 * Escribe el límite `k` entre horquillas: tiene que quedar dentro del dominio de la tabla, entre sus extremos (que no
 * se cambian: 0,4 m y la cota del PT, sin llegar a ellos), y mayor que el anterior y menor que el siguiente.
 */
export function escribirLimiteKh(c: ColeccionGalibos, i: number, k: number, valor: number): ColeccionGalibos {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conKh(c, i, (kh, g) => {
    if (!tienePuntosPPT(g.tipo)) throw new ErrorEdicionGalibos('kh_solo_partes_altas');
    const dominio = dominioKh(g);
    if (dominio && (valor <= dominio.min || valor >= dominio.max)) throw new ErrorEdicionGalibos('kh_limite_fuera_de_rango', 'kh');
    if (kh.limites[k] === undefined) throw new ErrorEdicionGalibos('horquilla_inexistente', String(k));
    const anterior = kh.limites[k - 1];
    const siguiente = kh.limites[k + 1];
    if ((anterior !== undefined && valor <= anterior) || (siguiente !== undefined && valor >= siguiente)) throw new ErrorEdicionGalibos('kh_limite_fuera_de_orden');
    return { ...kh, limites: kh.limites.map((l, j) => (j === k ? valor : l)) };
  });
}

/** Escribe el valor de la horquilla `k`: un número o una fórmula en h_CR, que se guarda en forma canónica. */
export function escribirValorKh(c: ColeccionGalibos, i: number, k: number, valor: Valor): ColeccionGalibos {
  let guardado: Valor = valor;
  if (typeof valor === 'string') {
    const compilada = compilarFormula(valor, [VARIABLE_ALTURA]);
    if (!compilada.ok) throw new ErrorEdicionGalibos('formula_no_valida', compilada.error.codigo);
    guardado = compilada.canonica;
  } else if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conKh(c, i, (kh) => {
    if (kh.valores[k] === undefined) throw new ErrorEdicionGalibos('horquilla_inexistente', String(k));
    return { ...kh, valores: kh.valores.map((v, j) => (j === k ? guardado : v)) };
  });
}

/** Añade una horquilla por arriba, con el mismo límite y el mismo valor que la última, que la persona cambia después. */
export function anadirHorquillaKh(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conKh(c, i, (kh) => ({ limites: [...kh.limites, kh.limites.at(-1) ?? 0], valores: [...kh.valores, kh.valores.at(-1) ?? 0] }));
}

/** Quita la horquilla de más arriba; quedan siempre al menos dos, con un límite entre ellas. */
export function quitarHorquillaKh(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conKh(c, i, (kh) => {
    if (kh.limites.length <= 1) throw new ErrorEdicionGalibos('kh_limites_minimos');
    return { limites: kh.limites.slice(0, -1), valores: kh.valores.slice(0, -1) };
  });
}
