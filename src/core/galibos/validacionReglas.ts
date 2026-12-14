// Problems of the rules associated with a gauge (SPEC.md, section 6): its basic data, the «same data as» references and the k_h table. They are codes
// with their location, and the interface translates them. Those that have a cell in the editor (a datum, a limit, the value of a bracket) are flagged
// on it, and the rest go in the problems list.
import { compilarFormula } from '../formula';
import { dominioAlturasSalientes, dominioKh, resolverDatos, resolverSalientes, resolverVerticales, type DominioKh } from './cinematica';
import { CATALOGO_DATOS, esDatoOpcional, esReferencia, tieneKh, usaKh, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import { CURVAS, type ColeccionGalibos, type SalientesPropios, type TablaKh, type TablaSalientes } from './modelo';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, VARIABLES_VERTICALES } from './salientesVerticales';
import { esReferenciaSalientes, tieneHorquillasAltura, usaKhEnSaliente, usaKhEnSalientes, tablasDeRadios, VARIABLES_SALIENTES } from './salientes';
import type { Problema } from './validacion';

/** The problems of the rules of gauge `i`. */
export function problemasReglas(c: ColeccionGalibos, i: number): Problema[] {
  const g = c.galibos[i];
  if (!g) return [];
  const { datos, kh } = g.reglas;
  const problemas: Problema[] = [];

  // Own basic data: positive numbers, and s0 also a formula in kh. Those of a reference are checked in the gauge it points to.
  if (!esReferencia(datos)) {
    for (const { id } of CATALOGO_DATOS) {
      const valor = datos[id];
      if (valor === undefined && esDatoOpcional(g.tipo, id)) continue; // an optional datum may be absent
      const donde = { galibo: i, dato: id };
      if (typeof valor === 'string') {
        if (!compilarFormula(valor, [VARIABLE_KH]).ok) problemas.push({ codigo: 'formula_no_valida', donde });
      } else if (typeof valor !== 'number' || !Number.isFinite(valor)) problemas.push({ codigo: 'dato_no_valido', donde });
      else if (valor <= 0) problemas.push({ codigo: 'dato_no_positivo', donde });
    }
  }

  // The k_h table exists if and only if the s0 of the data, own or those of the gauge it refers to, carries kh.
  const resuelto = resolverDatos(c, i);
  if (!resuelto.ok) {
    problemas.push({ codigo: `referencia_${resuelto.error === 'inexistente' ? 'inexistente' : 'no_propia'}`, donde: { galibo: i }, detalle: resuelto.galibo });
  } else {
    const usaS0 = usaKh(resuelto.datos.s0);
    if (usaS0 && !kh) problemas.push({ codigo: 's0_sin_kh', donde: { galibo: i, dato: 's0' } });
    const efectivos = resolverSalientes(c, i);
    if (!usaS0 && !(efectivos.ok && usaKhEnSalientes(efectivos.tabla)) && kh) problemas.push({ codigo: 'kh_sin_uso', donde: { galibo: i } });
  }

  if (kh && !tieneKh(g.tipo)) problemas.push({ codigo: 'kh_no_aplicable', donde: { galibo: i } });
  if (kh) problemas.push(...problemasKh(i, kh, dominioKh(g)));
  problemas.push(...problemasSalientes(c, i, !!kh, resuelto.ok ? resuelto.datos.Rmin : null));
  problemas.push(...problemasVerticales(c, i));
  return problemas;
}

function problemasKh(i: number, kh: TablaKh, dominio: DominioKh | null): Problema[] {
  if (kh.limites.length === 0) return [{ codigo: 'kh_sin_limites', donde: { galibo: i } }];
  if (kh.valores.length !== kh.limites.length + 1) return [{ codigo: 'kh_numero_de_valores', donde: { galibo: i }, detalle: `${kh.valores.length}/${kh.limites.length + 1}` }];
  const problemas: Problema[] = [];
  kh.limites.forEach((limite, k) => {
    const donde = { galibo: i, limite: k };
    if (!Number.isFinite(limite)) problemas.push({ codigo: 'kh_limite_no_valido', donde });
    else if (dominio && (limite <= dominio.min || limite >= dominio.max)) problemas.push({ codigo: 'kh_limite_fuera_de_rango', donde });
    else if (k > 0 && limite <= kh.limites[k - 1]!) problemas.push({ codigo: 'kh_limite_no_creciente', donde });
  });
  kh.valores.forEach((valor, k) => {
    const donde = { galibo: i, horquilla: k };
    if (typeof valor === 'string' ? !compilarFormula(valor, [VARIABLE_ALTURA]).ok : !Number.isFinite(valor)) problemas.push({ codigo: 'kh_valor_no_valido', donde });
  });
  return problemas;
}

/**
 * The problems of the projections table of gauge `i`. If it is a reference, those of the table (limits, formulas) belong to the gauge it points to,
 * and here we only check that it resolves and that formulas with kh have a k_h table (`tieneKh`). `radioMinimo` is the R_min of the basic data (null
 * if they do not resolve): the limits between brackets must be greater than it.
 */
function problemasSalientes(c: ColeccionGalibos, i: number, tieneKh: boolean, radioMinimo: number | null): Problema[] {
  const propia = c.galibos[i]!.reglas.salientes;
  const resuelta = resolverSalientes(c, i);
  if (!resuelta.ok) return [{ codigo: `salientes_referencia_${resuelta.error === 'inexistente' ? 'inexistente' : 'no_propia'}`, donde: { galibo: i }, detalle: resuelta.galibo }];
  if (esReferenciaSalientes(propia)) return sinKhEnSalientes(i, resuelta.tabla, tieneKh);
  const alturas = tieneHorquillasAltura(resuelta.tabla) ? problemasAlturas(c, i, resuelta.tabla) : [];
  const radios = tablasDeRadios(resuelta.tabla).flatMap((tabla, banda) => problemasTabla(i, tabla, radioMinimo, tieneHorquillasAltura(resuelta.tabla) ? banda : undefined));
  return [...alturas, ...radios, ...sinKhEnSalientes(i, resuelta.tabla, tieneKh)];
}

/**
 * The problems of the height brackets of an own table: their limits (like those of the k_h table, inside the h_CR domain, increasing) and that there
 * is one radius table per bracket.
 */
function problemasAlturas(c: ColeccionGalibos, i: number, tabla: { limites_hcr: number[]; tablas: TablaSalientes[] }): Problema[] {
  if (tabla.limites_hcr.length === 0) return [{ codigo: 'salientes_alturas_sin_limites', donde: { galibo: i } }];
  if (tabla.tablas.length !== tabla.limites_hcr.length + 1) return [{ codigo: 'salientes_alturas_numero_de_tablas', donde: { galibo: i }, detalle: `${tabla.tablas.length}/${tabla.limites_hcr.length + 1}` }];
  const dominio = dominioAlturasSalientes(c.galibos[i]!);
  const problemas: Problema[] = [];
  tabla.limites_hcr.forEach((limite, k) => {
    const donde = { galibo: i, limiteAltura: k };
    if (!Number.isFinite(limite)) problemas.push({ codigo: 'salientes_limite_altura_no_valido', donde });
    else if (dominio && (limite <= dominio.min || limite >= dominio.max)) problemas.push({ codigo: 'salientes_limite_altura_fuera_de_rango', donde });
    else if (k > 0 && limite <= tabla.limites_hcr[k - 1]!) problemas.push({ codigo: 'salientes_limite_altura_no_creciente', donde });
  });
  return problemas;
}

/** The formulas of the table that carry kh, in a gauge without a k_h table. */
function sinKhEnSalientes(i: number, salientes: SalientesPropios, tieneKh: boolean): Problema[] {
  if (tieneKh) return [];
  const porAltura = tieneHorquillasAltura(salientes);
  return tablasDeRadios(salientes).flatMap((tabla, banda) =>
    tabla.filas.flatMap((fila, j) => CURVAS.filter((curva) => usaKhEnSaliente(fila[curva])).map((curva): Problema => ({ codigo: 'saliente_sin_kh', donde: { galibo: i, ...(porAltura ? { banda } : {}), saliente: { fila: j, curva } } }))));
}

/** The problems of the limits and formulas of an own radius table; `banda` is its height bracket, if the table has them. */
function problemasTabla(i: number, tabla: TablaSalientes, radioMinimo: number | null, banda: number | undefined): Problema[] {
  const en = banda === undefined ? {} : { banda };
  if (tabla.limites.length === 0) return [{ codigo: 'salientes_sin_limites', donde: { galibo: i, ...en } }];
  if (tabla.filas.length !== tabla.limites.length + 1) return [{ codigo: 'salientes_numero_de_filas', donde: { galibo: i, ...en }, detalle: `${tabla.filas.length}/${tabla.limites.length + 1}` }];
  const problemas: Problema[] = [];
  tabla.limites.forEach((limite, k) => {
    const donde = { galibo: i, ...en, limiteRadio: k };
    if (!Number.isFinite(limite)) problemas.push({ codigo: 'salientes_limite_no_valido', donde });
    else if (limite <= (radioMinimo !== null && Number.isFinite(radioMinimo) ? radioMinimo : 0)) problemas.push({ codigo: 'salientes_limite_fuera_de_rango', donde });
    else if (k > 0 && limite <= tabla.limites[k - 1]!) problemas.push({ codigo: 'salientes_limite_no_creciente', donde });
  });
  tabla.filas.forEach((fila, j) => {
    for (const curva of CURVAS) {
      const valor = fila[curva];
      const donde = { galibo: i, ...en, saliente: { fila: j, curva } };
      if (typeof valor === 'string' ? !compilarFormula(valor, VARIABLES_SALIENTES).ok : !Number.isFinite(valor)) problemas.push({ codigo: 'saliente_no_valido', donde });
    }
  });
  return problemas;
}

/**
 * The problems of the vertical projections of gauge `i`: that it has them if its type has them (and not if it does not), that a reference resolves,
 * and in own formulas that each projection of the type is written and can be read with `Rv` and `hCR` as the only variables.
 */
function problemasVerticales(c: ColeccionGalibos, i: number): Problema[] {
  const g = c.galibos[i]!;
  const verticales = g.reglas.salientes_verticales;
  if (!tieneSalientesVerticales(g.tipo)) return verticales ? [{ codigo: 'verticales_no_aplicables', donde: { galibo: i } }] : [];
  if (!verticales) return [{ codigo: 'verticales_faltan', donde: { galibo: i } }];
  if (esReferenciaVerticales(verticales)) {
    const resuelta = resolverVerticales(c, i);
    return resuelta.ok ? [] : [{ codigo: `verticales_referencia_${resuelta.error === 'inexistente' ? 'inexistente' : 'no_propia'}`, donde: { galibo: i }, detalle: resuelta.galibo }];
  }
  const aplicables = salientesVerticalesDe(g.tipo);
  const problemas: Problema[] = [];
  for (const cual of aplicables) {
    const valor = verticales[cual];
    const donde = { galibo: i, vertical: cual };
    if (valor === undefined || (typeof valor === 'string' ? !compilarFormula(valor, VARIABLES_VERTICALES).ok : !Number.isFinite(valor))) problemas.push({ codigo: 'saliente_vertical_no_valido', donde });
    else if (valor === 0) problemas.push({ codigo: 'saliente_vertical_sin_escribir', donde });
  }
  for (const cual of Object.keys(verticales) as (keyof typeof verticales)[]) {
    if (!aplicables.includes(cual)) problemas.push({ codigo: 'saliente_vertical_no_aplicable', donde: { galibo: i, vertical: cual } });
  }
  return problemas;
}
