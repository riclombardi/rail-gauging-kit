// Ediciones de las reglas asociadas a un gálibo (SPEC.md, sección 6): sus datos básicos, que son propios o una referencia
// a los de otro gálibo, y la tabla de k_h. Como el resto de ediciones, devuelven una colección nueva sin tocar la
// anterior y fallan con un código de `ErrorEdicionGalibos`. Los valores pueden quedar a medio escribir (los señala la
// validación), salvo lo que no se puede ni escribir: un dato que no es un número positivo, una fórmula que no se lee o
// unos límites que no están en su sitio.
//
// La tabla de k_h no se activa ni se quita a mano: existe si y solo si el `s0` de los datos de un gálibo, o alguna
// fórmula de sus salientes, lleva k_h, y las ediciones que pueden cambiar eso la crean o la quitan (`normalizarKh`).
import { compilarFormula, type Valor } from '../formula';
import { dominioKh, resolverDatos, resolverSalientes } from './cinematica';
import { datosNulos, esDatoOpcional, esReferencia, tieneKh, usaKh, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import { IDS_DATOS, type ColeccionGalibos, type DatosBasicos, type Galibo, type IdDato, type ReglasGalibo, type TablaKh } from './modelo';
import { ALTURA_DE_SEPARACION } from './rangos';
import { usaKhEnSalientes } from './salientes';

function khDe(g: Galibo): TablaKh {
  const kh = g.reglas.kh;
  if (!kh) throw new ErrorEdicionGalibos('sin_kh');
  return kh;
}

/** Un gálibo con otras reglas. */
function conReglas(c: ColeccionGalibos, i: number, cambio: (g: Galibo) => ReglasGalibo): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: cambio(g) }));
}

// --- La tabla de k_h sigue a s0 ---

/** La tabla de k_h con la que empieza un gálibo cuyo s0 o saliente lleva k_h: un límite en el extremo de abajo del dominio y los valores a 0, que la persona escribe. */
function khInicial(g: Galibo): TablaKh {
  return { limites: [dominioKh(g)?.min ?? ALTURA_DE_SEPARACION], valores: [0, 0] };
}

/**
 * Pone las tablas de k_h de la colección de acuerdo con las fórmulas: un gálibo cuyo s0 (propio o el de aquel al que se
 * refiere) o alguno de cuyos salientes lleva k_h tiene tabla, y si no, no. Una referencia que no se resuelve no toca la tabla.
 */
export function normalizarKh(c: ColeccionGalibos): ColeccionGalibos {
  return {
    ...c,
    galibos: c.galibos.map((g, i) => {
      const resuelto = resolverDatos(c, i);
      if (!resuelto.ok) return g;
      const salientes = resolverSalientes(c, i);
      const usa = usaKh(resuelto.datos.s0) || (salientes.ok && usaKhEnSalientes(salientes.tabla));
      if (usa && !g.reglas.kh && tieneKh(g.tipo)) return { ...g, reglas: { ...g.reglas, kh: khInicial(g) } };
      if (!usa && g.reglas.kh) {
        const { kh: _, ...reglas } = g.reglas;
        return { ...g, reglas };
      }
      return g;
    }),
  };
}

// --- Datos básicos ---

/**
 * El gálibo pasa a tener datos básicos propios. Si eran una referencia, empiezan como una copia de los datos a los
 * que remitía. Si ya eran propios, no cambia nada.
 */
export function usarDatosPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const galibo = c.galibos[i];
  if (!galibo || !esReferencia(galibo.reglas.datos)) return c;
  const resuelto = resolverDatos(c, i);
  const datos = resuelto.ok ? structuredClone(resuelto.datos) : datosNulos(galibo.tipo);
  return normalizarKh(conReglas(c, i, (g) => ({ ...g.reglas, datos })));
}

/**
 * Los gálibos a los que el gálibo `i` puede hacer referencia: los demás de su tipo que tienen datos propios (las
 * referencias son entre gálibos del mismo tipo, porque un nombre solo es único dentro de su tipo). Ninguno si algún otro
 * gálibo se refiere a él, porque entonces habría una cadena.
 */
export function galibosReferibles(c: ColeccionGalibos, i: number): string[] {
  const origen = c.galibos[i];
  const loReferencian = c.galibos.some((g) => g.tipo === origen?.tipo && esReferencia(g.reglas.datos) && g.reglas.datos.mismos_datos_que === origen?.nombre);
  return loReferencian ? [] : c.galibos.filter((g, k) => k !== i && g.tipo === origen?.tipo && !esReferencia(g.reglas.datos)).map((g) => g.nombre);
}

/** El gálibo se refiere a los datos básicos de otro, que tiene que tener datos propios (`galibosReferibles`). */
export function usarDatosDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  if (!galibosReferibles(c, i).includes(galibo)) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return normalizarKh(conReglas(c, i, (g) => ({ ...g.reglas, datos: { mismos_datos_que: galibo } })));
}

/** Un dato básico es un número positivo; `s0` puede ser también una fórmula en kh, que se guarda en forma canónica. */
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

/** Los datos del gálibo sin uno opcional (`Ic` en las partes bajas); los demás son obligatorios. */
function sinDato(g: Galibo, id: IdDato): DatosBasicos {
  if (!esDatoOpcional(g.tipo, id)) throw new ErrorEdicionGalibos('dato_obligatorio', id);
  const { [id]: _, ...resto } = g.reglas.datos as DatosBasicos;
  return resto as DatosBasicos;
}

/**
 * Escribe un dato básico propio del gálibo `i`; `null` quita un dato opcional. Solo `s0` admite una fórmula (en kh); los demás son números. Si `s0`
 * pasa a llevar kh, el gálibo (y los que se refieren al suyo) tienen tabla de k_h, y si deja de llevarlo, la pierden.
 * El pantógrafo no tiene tabla de k_h, así que su `s0` no puede llevar kh.
 */
export function escribirDato(c: ColeccionGalibos, i: number, id: IdDato, valor: Valor | null): ColeccionGalibos {
  if (!IDS_DATOS.includes(id)) throw new ErrorEdicionGalibos('dato_desconocido', id);
  const nuevo = conReglas(c, i, (g) => {
    if (esReferencia(g.reglas.datos)) throw new ErrorEdicionGalibos('datos_no_propios');
    if (valor === null) return { ...g.reglas, datos: sinDato(g, id) };
    if (id === 's0' && usaKh(valorDeDato(id, valor)) && !tieneKh(g.tipo)) throw new ErrorEdicionGalibos('kh_no_aplicable');
    return { ...g.reglas, datos: { ...g.reglas.datos, [id]: valorDeDato(id, valor) } as DatosBasicos };
  });
  return normalizarKh(nuevo);
}

// --- Tabla de k_h ---

function conKh(c: ColeccionGalibos, i: number, cambio: (kh: TablaKh, g: Galibo) => TablaKh): ColeccionGalibos {
  return conReglas(c, i, (g) => ({ ...g.reglas, kh: cambio(khDe(g), g) }));
}

/**
 * Escribe el límite `k` entre horquillas: tiene que quedar dentro del dominio de la tabla, entre sus extremos (que no
 * se cambian: 0,4 m y la cota del PT, sin llegar a ellos), y mayor que el anterior y menor que el siguiente.
 */
export function escribirLimiteKh(c: ColeccionGalibos, i: number, k: number, valor: number): ColeccionGalibos {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conKh(c, i, (kh, g) => {
    if (!tieneKh(g.tipo)) throw new ErrorEdicionGalibos('kh_no_aplicable');
    const dominio = dominioKh(g);
    if (dominio && (valor <= dominio.min || valor >= dominio.max)) throw new ErrorEdicionGalibos('kh_limite_fuera_de_rango', 'kh');
    if (kh.limites[k] === undefined) throw new ErrorEdicionGalibos('horquilla_inexistente', String(k));
    const anterior = kh.limites[k - 1];
    const siguiente = kh.limites[k + 1];
    if ((anterior !== undefined && valor <= anterior) || (siguiente !== undefined && valor >= siguiente)) throw new ErrorEdicionGalibos('kh_limite_fuera_de_orden');
    return { ...kh, limites: kh.limites.map((l, j) => (j === k ? valor : l)) };
  });
}

/** Escribe el valor de la horquilla `k`: un número o una fórmula en hCR, que se guarda en forma canónica. */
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
