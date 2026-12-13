// Problemas de las reglas asociadas a un gálibo (SPEC.md, sección 6): sus datos básicos, las referencias «mismos
// datos que» y la tabla de k_h. Son códigos con su ubicación, y los traduce la interfaz. Los que tienen una celda en el
// editor (un dato, un límite, el valor de una horquilla) se señalan en ella, y el resto va en la lista de problemas.
import { compilarFormula } from '../formula';
import { dominioAlturasSalientes, dominioKh, resolverDatos, resolverSalientes, resolverVerticales, type DominioKh } from './cinematica';
import { CATALOGO_DATOS, esDatoOpcional, esReferencia, tieneKh, usaKh, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import { CURVAS, type ColeccionGalibos, type SalientesPropios, type TablaKh, type TablaSalientes } from './modelo';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, VARIABLES_VERTICALES } from './salientesVerticales';
import { esReferenciaSalientes, tieneHorquillasAltura, usaKhEnSaliente, usaKhEnSalientes, tablasDeRadios, VARIABLES_SALIENTES } from './salientes';
import type { Problema } from './validacion';

/** Los problemas de las reglas del gálibo `i`. */
export function problemasReglas(c: ColeccionGalibos, i: number): Problema[] {
  const g = c.galibos[i];
  if (!g) return [];
  const { datos, kh } = g.reglas;
  const problemas: Problema[] = [];

  // Los datos básicos propios: números positivos, y s0 también una fórmula en kh. Los de una referencia se revisan en el gálibo al que remite.
  if (!esReferencia(datos)) {
    for (const { id } of CATALOGO_DATOS) {
      const valor = datos[id];
      if (valor === undefined && esDatoOpcional(g.tipo, id)) continue; // un dato opcional puede no darse
      const donde = { galibo: i, dato: id };
      if (typeof valor === 'string') {
        if (!compilarFormula(valor, [VARIABLE_KH]).ok) problemas.push({ codigo: 'formula_no_valida', donde });
      } else if (typeof valor !== 'number' || !Number.isFinite(valor)) problemas.push({ codigo: 'dato_no_valido', donde });
      else if (valor <= 0) problemas.push({ codigo: 'dato_no_positivo', donde });
    }
  }

  // La tabla de k_h existe si y solo si el s0 de los datos, propios o los del gálibo al que se refiere, lleva kh.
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
 * Los problemas de la tabla de salientes del gálibo `i`. Si es una referencia, los de la tabla (límites, fórmulas) son
 * del gálibo al que remite, y aquí solo se mira que se resuelva y que las fórmulas con kh tengan tabla de k_h (`tieneKh`).
 * `radioMinimo` es el R_min de los datos básicos (null si no se resuelven): los límites entre horquillas tienen que ser
 * mayores que él.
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
 * Los problemas de las horquillas de altura de una tabla propia: sus límites (como los de la tabla de k_h, dentro del dominio de h_CR,
 * crecientes) y que haya una tabla de radios por horquilla.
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

/** Las fórmulas de la tabla que llevan kh, en un gálibo sin tabla de k_h. */
function sinKhEnSalientes(i: number, salientes: SalientesPropios, tieneKh: boolean): Problema[] {
  if (tieneKh) return [];
  const porAltura = tieneHorquillasAltura(salientes);
  return tablasDeRadios(salientes).flatMap((tabla, banda) =>
    tabla.filas.flatMap((fila, j) => CURVAS.filter((curva) => usaKhEnSaliente(fila[curva])).map((curva): Problema => ({ codigo: 'saliente_sin_kh', donde: { galibo: i, ...(porAltura ? { banda } : {}), saliente: { fila: j, curva } } }))));
}

/** Los problemas de los límites y de las fórmulas de una tabla de radios propia; `banda` es su horquilla de altura, si la tabla las tiene. */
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
 * Los problemas de los salientes verticales del gálibo `i`: que los tenga si su tipo los tiene (y no si no), que una referencia se
 * resuelva, y en las fórmulas propias que cada saliente del tipo esté escrito y se lea con `Rv` y `hCR` como únicas variables.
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
