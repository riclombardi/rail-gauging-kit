// Edits of the lateral projections table of a gauge (SPEC.md, section 6). Like those of the k_h table, they return a new collection without touching
// the old one and fail with a code from `ErrorEdicionGalibos`. Values may be left half written (the validation flags them), except what cannot even
// be written: a formula that cannot be read or a limit that is not in place. If a formula starts to carry k_h, or stops carrying it, the k_h table
// appears or disappears (`normalizarKh`).
import { compilarFormula, type Valor } from '../formula';
import { dominioAlturasSalientes, resolverDatos, resolverSalientes } from './cinematica';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import { normalizarKh } from './edicionReglas';
import { type ColeccionGalibos, type Curva, type Galibo, type SalientesPropios, type TablaSalientes } from './modelo';
import { tieneKh } from './datosBasicos';
import { esReferenciaSalientes, salientesIniciales, tieneHorquillasAltura, usaKhEnSaliente, VARIABLES_SALIENTES } from './salientes';

/** Changes the own table of gauge `i`; if it is a reference, it is not touched (`salientes_no_propios`). */
function conSalientes(c: ColeccionGalibos, i: number, cambio: (tabla: SalientesPropios, g: Galibo) => SalientesPropios): ColeccionGalibos {
  return normalizarKh(
    cambiarGalibo(c, i, (g) => {
      if (esReferenciaSalientes(g.reglas.salientes)) throw new ErrorEdicionGalibos('salientes_no_propios');
      return { ...g, reglas: { ...g.reglas, salientes: cambio(g.reglas.salientes, g) } };
    }),
  );
}

/**
 * Changes a radius table of gauge `i`: the only one, if it has no height brackets (`banda` is not given), or that of height bracket `banda` (0 is the
 * lowest height). A `banda` that does not match the shape of the table is an error (`salientes_banda_no_valida`), and a height bracket that does not
 * exist is `horquilla_inexistente`.
 */
function conRadios(c: ColeccionGalibos, i: number, banda: number | undefined, cambio: (tabla: TablaSalientes, g: Galibo) => TablaSalientes): ColeccionGalibos {
  return conSalientes(c, i, (propia, g) => {
    if (!tieneHorquillasAltura(propia)) {
      if (banda !== undefined) throw new ErrorEdicionGalibos('salientes_banda_no_valida');
      return cambio(propia, g);
    }
    if (banda === undefined) throw new ErrorEdicionGalibos('salientes_banda_no_valida');
    if (!propia.tablas[banda]) throw new ErrorEdicionGalibos('horquilla_inexistente', String(banda));
    return { ...propia, tablas: propia.tablas.map((t, b) => (b === banda ? cambio(t, g) : t)) };
  });
}

/** The gauge starts to have its own projections table. If it was a reference, it starts as a copy of the table it pointed to. If it was already own, nothing changes. */
export function usarSalientesPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  if (!esReferenciaSalientes(c.galibos[i]?.reglas.salientes ?? salientesIniciales())) return c;
  const resuelta = resolverSalientes(c, i);
  const tabla = resuelta.ok ? structuredClone(resuelta.tabla) : salientesIniciales();
  return normalizarKh(cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes: tabla } })));
}

/** The gauges whose projections table gauge `i` can refer to: the others of its type with their own table, and none if another one refers to it. */
export function galibosConSalientesReferibles(c: ColeccionGalibos, i: number): string[] {
  const origen = c.galibos[i];
  const loReferencian = c.galibos.some((g) => g.tipo === origen?.tipo && esReferenciaSalientes(g.reglas.salientes) && g.reglas.salientes.mismos_salientes_que === origen?.nombre);
  return loReferencian ? [] : c.galibos.filter((g, k) => k !== i && g.tipo === origen?.tipo && !esReferenciaSalientes(g.reglas.salientes)).map((g) => g.nombre);
}

/** The gauge refers to the projections table of another, which must have its own table (`galibosConSalientesReferibles`). */
export function usarSalientesDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  if (!galibosConSalientesReferibles(c, i).includes(galibo)) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return normalizarKh(cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes: { mismos_salientes_que: galibo } } })));
}

/**
 * Writes the formula of the projection by curve `curva` in radius bracket `fila` (0 is the smallest radius): a number or a formula in R and kh, which
 * is stored in canonical form. The pantograph has no k_h table, so it cannot carry kh.
 */
export function escribirSaliente(c: ColeccionGalibos, i: number, fila: number, curva: Curva, valor: Valor, banda?: number): ColeccionGalibos {
  let guardado: Valor = valor;
  if (typeof valor === 'string') {
    const compilada = compilarFormula(valor, VARIABLES_SALIENTES);
    if (!compilada.ok) throw new ErrorEdicionGalibos('formula_no_valida', compilada.error.codigo);
    guardado = compilada.canonica;
  } else if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conRadios(c, i, banda, (tabla, g) => {
    if (!tabla.filas[fila]) throw new ErrorEdicionGalibos('horquilla_inexistente', String(fila));
    if (usaKhEnSaliente(guardado) && !tieneKh(g.tipo)) throw new ErrorEdicionGalibos('kh_no_aplicable');
    return { ...tabla, filas: tabla.filas.map((f, j) => (j === fila ? { ...f, [curva]: guardado } : f)) };
  });
}

/**
 * Writes limit `k` between radius brackets: greater than R_min (that of the basic data of the gauge), which is the bottom end of the table, greater
 * than the previous limit and smaller than the next one.
 */
export function escribirLimiteSaliente(c: ColeccionGalibos, i: number, k: number, valor: number, banda?: number): ColeccionGalibos {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  const datos = resolverDatos(c, i);
  const minimo = datos.ok && Number.isFinite(datos.datos.Rmin) ? datos.datos.Rmin : 0;
  return conRadios(c, i, banda, (tabla) => {
    if (tabla.limites[k] === undefined) throw new ErrorEdicionGalibos('horquilla_inexistente', String(k));
    if (valor <= minimo) throw new ErrorEdicionGalibos('saliente_limite_fuera_de_rango');
    const anterior = tabla.limites[k - 1];
    const siguiente = tabla.limites[k + 1];
    if ((anterior !== undefined && valor <= anterior) || (siguiente !== undefined && valor >= siguiente)) throw new ErrorEdicionGalibos('saliente_limite_fuera_de_orden');
    return { ...tabla, limites: tabla.limites.map((l, j) => (j === k ? valor : l)) };
  });
}

/**
 * Adds a radius bracket at the top (in height bracket `banda`, if there are any), with the same limit and the same formulas as the last one, which
 * the person changes afterwards.
 */
export function anadirFilaSalientes(c: ColeccionGalibos, i: number, banda?: number): ColeccionGalibos {
  return conRadios(c, i, banda, (tabla) => ({ limites: [...tabla.limites, tabla.limites.at(-1) ?? 0], filas: [...tabla.filas, { ...tabla.filas.at(-1)! }] }));
}

/** Removes the topmost radius bracket (in height bracket `banda`, if there are any); at least two always remain, with a limit between them. */
export function quitarFilaSalientes(c: ColeccionGalibos, i: number, banda?: number): ColeccionGalibos {
  return conRadios(c, i, banda, (tabla) => {
    if (tabla.limites.length <= 1) throw new ErrorEdicionGalibos('saliente_filas_minimas');
    return { limites: tabla.limites.slice(0, -1), filas: tabla.filas.slice(0, -1) };
  });
}

// --- Height brackets (h_CR) ---

/**
 * Turns on the height brackets: the table that was there becomes that of the two brackets, with a limit between them at the bottom end of the h_CR
 * domain, which is flagged until it is written. If it already had them, nothing changes.
 */
export function activarHorquillasAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conSalientes(c, i, (propia, g) => {
    if (tieneHorquillasAltura(propia)) return propia;
    return { limites_hcr: [dominioAlturasSalientes(g)?.min ?? 0], tablas: [structuredClone(propia), structuredClone(propia)] };
  });
}

/** Turns off the height brackets: the radius table of the top bracket, the first one of the standard, is kept. If it did not have them, nothing changes. */
export function desactivarHorquillasAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conSalientes(c, i, (propia) => (tieneHorquillasAltura(propia) ? structuredClone(propia.tablas.at(-1)!) : propia));
}

function conAlturas(c: ColeccionGalibos, i: number, cambio: (limites: number[], tablas: TablaSalientes[], g: Galibo) => { limites_hcr: number[]; tablas: TablaSalientes[] }): ColeccionGalibos {
  return conSalientes(c, i, (propia, g) => {
    if (!tieneHorquillasAltura(propia)) throw new ErrorEdicionGalibos('salientes_sin_alturas');
    return cambio(propia.limites_hcr, propia.tablas, g);
  });
}

/**
 * Writes limit `k` between height brackets: like those of the k_h table, it must fall inside the h_CR domain (without reaching its ends, which are
 * not changed), be greater than the previous one and smaller than the next one.
 */
export function escribirLimiteAltura(c: ColeccionGalibos, i: number, k: number, valor: number): ColeccionGalibos {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conAlturas(c, i, (limites, tablas, g) => {
    const dominio = dominioAlturasSalientes(g);
    if (dominio && (valor <= dominio.min || valor >= dominio.max)) throw new ErrorEdicionGalibos('kh_limite_fuera_de_rango', 'kh');
    if (limites[k] === undefined) throw new ErrorEdicionGalibos('horquilla_inexistente', String(k));
    const anterior = limites[k - 1];
    const siguiente = limites[k + 1];
    if ((anterior !== undefined && valor <= anterior) || (siguiente !== undefined && valor >= siguiente)) throw new ErrorEdicionGalibos('kh_limite_fuera_de_orden');
    return { limites_hcr: limites.map((l, j) => (j === k ? valor : l)), tablas };
  });
}

/** Adds a height bracket at the top, with the same limit and a copy of the radius table of the last one, which the person changes afterwards. */
export function anadirHorquillaAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conAlturas(c, i, (limites, tablas) => ({ limites_hcr: [...limites, limites.at(-1) ?? 0], tablas: [...tablas, structuredClone(tablas.at(-1)!)] }));
}

/** Removes the topmost height bracket; at least two always remain, with a limit between them (to remove them all, the option is turned off). */
export function quitarHorquillaAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conAlturas(c, i, (limites, tablas) => {
    if (limites.length <= 1) throw new ErrorEdicionGalibos('kh_limites_minimos');
    return { limites_hcr: limites.slice(0, -1), tablas: tablas.slice(0, -1) };
  });
}
