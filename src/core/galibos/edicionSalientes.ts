// Ediciones de la tabla de salientes laterales de un gálibo (SPEC.md, sección 6). Como las de la tabla de k_h, devuelven
// una colección nueva sin tocar la anterior y fallan con un código de `ErrorEdicionGalibos`. Los valores pueden quedar a
// medio escribir (los señala la validación), salvo lo que no se puede ni escribir: una fórmula que no se lee o un límite
// que no está en su sitio. Si una fórmula pasa a llevar k_h, o deja de llevarlo, la tabla de k_h aparece o desaparece
// (`normalizarKh`).
import { compilarFormula, type Valor } from '../formula';
import { dominioAlturasSalientes, resolverDatos, resolverSalientes } from './cinematica';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import { normalizarKh } from './edicionReglas';
import { type ColeccionGalibos, type Curva, type Galibo, type SalientesPropios, type TablaSalientes } from './modelo';
import { tieneKh } from './datosBasicos';
import { esReferenciaSalientes, salientesIniciales, tieneHorquillasAltura, usaKhEnSaliente, VARIABLES_SALIENTES } from './salientes';

/** Cambia la tabla propia del gálibo `i`; si es una referencia, no se toca (`salientes_no_propios`). */
function conSalientes(c: ColeccionGalibos, i: number, cambio: (tabla: SalientesPropios, g: Galibo) => SalientesPropios): ColeccionGalibos {
  return normalizarKh(
    cambiarGalibo(c, i, (g) => {
      if (esReferenciaSalientes(g.reglas.salientes)) throw new ErrorEdicionGalibos('salientes_no_propios');
      return { ...g, reglas: { ...g.reglas, salientes: cambio(g.reglas.salientes, g) } };
    }),
  );
}

/**
 * Cambia una tabla de radios del gálibo `i`: la única, si no tiene horquillas de altura (`banda` no se da), o la de la horquilla de
 * altura `banda` (0 es la de menor altura). Una `banda` que no corresponde a la forma de la tabla es un error (`salientes_banda_no_valida`),
 * y una horquilla de altura que no existe, `horquilla_inexistente`.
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

/**
 * El gálibo pasa a tener tabla de salientes propia. Si era una referencia, empieza como una copia de la tabla a la que
 * remitía. Si ya era propia, no cambia nada.
 */
export function usarSalientesPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  if (!esReferenciaSalientes(c.galibos[i]?.reglas.salientes ?? salientesIniciales())) return c;
  const resuelta = resolverSalientes(c, i);
  const tabla = resuelta.ok ? structuredClone(resuelta.tabla) : salientesIniciales();
  return normalizarKh(cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes: tabla } })));
}

/** Los gálibos a cuya tabla de salientes puede hacer referencia el gálibo `i`: los demás de su tipo con tabla propia, y ninguno si algún otro se refiere a él. */
export function galibosConSalientesReferibles(c: ColeccionGalibos, i: number): string[] {
  const origen = c.galibos[i];
  const loReferencian = c.galibos.some((g) => g.tipo === origen?.tipo && esReferenciaSalientes(g.reglas.salientes) && g.reglas.salientes.mismos_salientes_que === origen?.nombre);
  return loReferencian ? [] : c.galibos.filter((g, k) => k !== i && g.tipo === origen?.tipo && !esReferenciaSalientes(g.reglas.salientes)).map((g) => g.nombre);
}

/** El gálibo se refiere a la tabla de salientes de otro, que tiene que tener tabla propia (`galibosConSalientesReferibles`). */
export function usarSalientesDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  if (!galibosConSalientesReferibles(c, i).includes(galibo)) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return normalizarKh(cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes: { mismos_salientes_que: galibo } } })));
}

/**
 * Escribe la fórmula del saliente por la curva `curva` en la horquilla de radio `fila` (0 es la de menor radio): un
 * número o una fórmula en R y kh, que se guarda en forma canónica. El pantógrafo no tiene tabla de k_h,
 * así que no puede llevar kh.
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
 * Escribe el límite `k` entre horquillas de radio: mayor que R_min (el de los datos básicos del gálibo), que es el
 * extremo de abajo de la tabla, mayor que el límite anterior y menor que el siguiente.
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

/** Añade una horquilla de radio por arriba (en la horquilla de altura `banda`, si las hay), con el mismo límite y las mismas fórmulas que la última, que la persona cambia después. */
export function anadirFilaSalientes(c: ColeccionGalibos, i: number, banda?: number): ColeccionGalibos {
  return conRadios(c, i, banda, (tabla) => ({ limites: [...tabla.limites, tabla.limites.at(-1) ?? 0], filas: [...tabla.filas, { ...tabla.filas.at(-1)! }] }));
}

/** Quita la horquilla de radio de más arriba (en la horquilla de altura `banda`, si las hay); quedan siempre al menos dos, con un límite entre ellas. */
export function quitarFilaSalientes(c: ColeccionGalibos, i: number, banda?: number): ColeccionGalibos {
  return conRadios(c, i, banda, (tabla) => {
    if (tabla.limites.length <= 1) throw new ErrorEdicionGalibos('saliente_filas_minimas');
    return { limites: tabla.limites.slice(0, -1), filas: tabla.filas.slice(0, -1) };
  });
}

// --- Horquillas de altura (h_CR) ---

/**
 * Activa las horquillas de altura: la tabla que había pasa a ser la de las dos horquillas, con un límite entre ellas en el extremo de
 * abajo del dominio de h_CR, que se señala hasta que se escribe. Si ya las tenía, no cambia nada.
 */
export function activarHorquillasAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conSalientes(c, i, (propia, g) => {
    if (tieneHorquillasAltura(propia)) return propia;
    return { limites_hcr: [dominioAlturasSalientes(g)?.min ?? 0], tablas: [structuredClone(propia), structuredClone(propia)] };
  });
}

/** Desactiva las horquillas de altura: se conserva la tabla de radios de la horquilla de arriba, la primera de la norma. Si no las tenía, no cambia nada. */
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
 * Escribe el límite `k` entre horquillas de altura: como los de la tabla de k_h, tiene que quedar dentro del dominio de h_CR (sin llegar a
 * sus extremos, que no se cambian), mayor que el anterior y menor que el siguiente.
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

/** Añade una horquilla de altura por arriba, con el mismo límite y una copia de la tabla de radios de la última, que la persona cambia después. */
export function anadirHorquillaAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conAlturas(c, i, (limites, tablas) => ({ limites_hcr: [...limites, limites.at(-1) ?? 0], tablas: [...tablas, structuredClone(tablas.at(-1)!)] }));
}

/** Quita la horquilla de altura de más arriba; quedan siempre al menos dos, con un límite entre ellas (para quitarlas todas, se desactiva la opción). */
export function quitarHorquillaAltura(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conAlturas(c, i, (limites, tablas) => {
    if (limites.length <= 1) throw new ErrorEdicionGalibos('kh_limites_minimos');
    return { limites_hcr: limites.slice(0, -1), tablas: tablas.slice(0, -1) };
  });
}
