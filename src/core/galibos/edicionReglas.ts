// Edits of the rules associated with a gauge (SPEC.md, section 6): its basic data, which are own or a reference to those of another gauge, and the
// k_h table. Like the rest of the edits, they return a new collection without touching the old one and fail with a code from `ErrorEdicionGalibos`.
// Values may be left half written (the validation flags them), except what cannot even be written: a datum that is not a positive number, a formula
// that cannot be read or limits that are not in place.
//
// The k_h table is neither switched on nor removed by hand: it exists if and only if the `s0` of the data of a gauge, or some formula of its
// projections, carries k_h, and the edits that can change that create or remove it (`normalizarKh`).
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

/** A gauge with other rules. */
function conReglas(c: ColeccionGalibos, i: number, cambio: (g: Galibo) => ReglasGalibo): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: cambio(g) }));
}

// --- The k_h table follows s0 ---

/** The k_h table a gauge starts with whose s0 or projection carries k_h: one limit at the bottom end of the domain and the values at 0, which the person writes. */
function khInicial(g: Galibo): TablaKh {
  return { limites: [dominioKh(g)?.min ?? ALTURA_DE_SEPARACION], valores: [0, 0] };
}

/**
 * Puts the k_h tables of the collection in line with the formulas: a gauge whose s0 (own or that of the one it refers to) or some of whose
 * projections carries k_h has a table, and otherwise it does not. A reference that does not resolve does not touch the table.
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

// --- Basic data ---

/** The gauge starts to have own basic data. If they were a reference, they start as a copy of the data they pointed to. If they were already own, nothing changes. */
export function usarDatosPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const galibo = c.galibos[i];
  if (!galibo || !esReferencia(galibo.reglas.datos)) return c;
  const resuelto = resolverDatos(c, i);
  const datos = resuelto.ok ? structuredClone(resuelto.datos) : datosNulos(galibo.tipo);
  return normalizarKh(conReglas(c, i, (g) => ({ ...g.reglas, datos })));
}

/**
 * The gauges to which gauge `i` can refer: the others of its type that have own data (references are between gauges of the same type, because a name
 * is only unique within its type). None if another gauge refers to it, because then there would be a chain.
 */
export function galibosReferibles(c: ColeccionGalibos, i: number): string[] {
  const origen = c.galibos[i];
  const loReferencian = c.galibos.some((g) => g.tipo === origen?.tipo && esReferencia(g.reglas.datos) && g.reglas.datos.mismos_datos_que === origen?.nombre);
  return loReferencian ? [] : c.galibos.filter((g, k) => k !== i && g.tipo === origen?.tipo && !esReferencia(g.reglas.datos)).map((g) => g.nombre);
}

/** The gauge refers to the basic data of another, which must have own data (`galibosReferibles`). */
export function usarDatosDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  if (!galibosReferibles(c, i).includes(galibo)) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return normalizarKh(conReglas(c, i, (g) => ({ ...g.reglas, datos: { mismos_datos_que: galibo } })));
}

/** A basic datum is a positive number; `s0` can also be a formula in kh, which is stored in canonical form. */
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

/** The data of the gauge without an optional one (`Ic` in the lower parts); the others are mandatory. */
function sinDato(g: Galibo, id: IdDato): DatosBasicos {
  if (!esDatoOpcional(g.tipo, id)) throw new ErrorEdicionGalibos('dato_obligatorio', id);
  const { [id]: _, ...resto } = g.reglas.datos as DatosBasicos;
  return resto as DatosBasicos;
}

/**
 * Writes an own basic datum of gauge `i`; `null` removes an optional datum. Only `s0` accepts a formula (in kh); the others are numbers. If `s0`
 * starts to carry kh, the gauge (and those that refer to it) have a k_h table, and if it stops carrying it, they lose it. The pantograph has no k_h
 * table, so its `s0` cannot carry kh.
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

// --- k_h table ---

function conKh(c: ColeccionGalibos, i: number, cambio: (kh: TablaKh, g: Galibo) => TablaKh): ColeccionGalibos {
  return conReglas(c, i, (g) => ({ ...g.reglas, kh: cambio(khDe(g), g) }));
}

/**
 * Writes limit `k` between brackets: it must fall inside the domain of the table, between its ends (which are not changed: 0,4 m and the PT height,
 * without reaching them), and be greater than the previous one and smaller than the next one.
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

/** Writes the value of bracket `k`: a number or a formula in hCR, which is stored in canonical form. */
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

/** Adds a bracket at the top, with the same limit and the same value as the last one, which the person changes afterwards. */
export function anadirHorquillaKh(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conKh(c, i, (kh) => ({ limites: [...kh.limites, kh.limites.at(-1) ?? 0], valores: [...kh.valores, kh.valores.at(-1) ?? 0] }));
}

/** Removes the topmost bracket; at least two always remain, with a limit between them. */
export function quitarHorquillaKh(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conKh(c, i, (kh) => {
    if (kh.limites.length <= 1) throw new ErrorEdicionGalibos('kh_limites_minimos');
    return { limites: kh.limites.slice(0, -1), valores: kh.valores.slice(0, -1) };
  });
}
