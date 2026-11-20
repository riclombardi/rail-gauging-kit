// Ediciones de la tabla de salientes laterales de un gálibo (SPEC.md, sección 6). Como las de la tabla de k_h, devuelven
// una colección nueva sin tocar la anterior y fallan con un código de `ErrorEdicionGalibos`. Los valores pueden quedar a
// medio escribir (los señala la validación), salvo lo que no se puede ni escribir: una fórmula que no se lee o un límite
// que no está en su sitio. Si una fórmula pasa a llevar k_h, o deja de llevarlo, la tabla de k_h aparece o desaparece
// (`normalizarKh`).
import { compilarFormula, type Valor } from '../formula';
import { resolverDatos, resolverSalientes } from './cinematica';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import { normalizarKh } from './edicionReglas';
import { type ColeccionGalibos, type Curva, type Galibo, type TablaSalientes } from './modelo';
import { tienePuntosPPT } from './reglas';
import { esReferenciaSalientes, salientesIniciales, usaKhEnSaliente, VARIABLES_SALIENTES } from './salientes';

/** Cambia la tabla propia del gálibo `i`; si es una referencia, no se toca (`salientes_no_propios`). */
function conSalientes(c: ColeccionGalibos, i: number, cambio: (tabla: TablaSalientes, g: Galibo) => TablaSalientes): ColeccionGalibos {
  return normalizarKh(
    cambiarGalibo(c, i, (g) => {
      if (esReferenciaSalientes(g.reglas.salientes)) throw new ErrorEdicionGalibos('salientes_no_propios');
      return { ...g, reglas: { ...g.reglas, salientes: cambio(g.reglas.salientes, g) } };
    }),
  );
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
 * número o una fórmula en R y kh, que se guarda en forma canónica. Solo los gálibos de partes altas tienen tabla de k_h,
 * así que en los demás no puede llevar kh.
 */
export function escribirSaliente(c: ColeccionGalibos, i: number, fila: number, curva: Curva, valor: Valor): ColeccionGalibos {
  let guardado: Valor = valor;
  if (typeof valor === 'string') {
    const compilada = compilarFormula(valor, VARIABLES_SALIENTES);
    if (!compilada.ok) throw new ErrorEdicionGalibos('formula_no_valida', compilada.error.codigo);
    guardado = compilada.canonica;
  } else if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conSalientes(c, i, (tabla, g) => {
    if (!tabla.filas[fila]) throw new ErrorEdicionGalibos('horquilla_inexistente', String(fila));
    if (usaKhEnSaliente(guardado) && !tienePuntosPPT(g.tipo)) throw new ErrorEdicionGalibos('kh_solo_partes_altas');
    return { ...tabla, filas: tabla.filas.map((f, j) => (j === fila ? { ...f, [curva]: guardado } : f)) };
  });
}

/**
 * Escribe el límite `k` entre horquillas de radio: mayor que R_min (el de los datos básicos del gálibo), que es el
 * extremo de abajo de la tabla, mayor que el límite anterior y menor que el siguiente.
 */
export function escribirLimiteSaliente(c: ColeccionGalibos, i: number, k: number, valor: number): ColeccionGalibos {
  if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  const datos = resolverDatos(c, i);
  const minimo = datos.ok && Number.isFinite(datos.datos.Rmin) ? datos.datos.Rmin : 0;
  return conSalientes(c, i, (tabla) => {
    if (tabla.limites[k] === undefined) throw new ErrorEdicionGalibos('horquilla_inexistente', String(k));
    if (valor <= minimo) throw new ErrorEdicionGalibos('saliente_limite_fuera_de_rango');
    const anterior = tabla.limites[k - 1];
    const siguiente = tabla.limites[k + 1];
    if ((anterior !== undefined && valor <= anterior) || (siguiente !== undefined && valor >= siguiente)) throw new ErrorEdicionGalibos('saliente_limite_fuera_de_orden');
    return { ...tabla, limites: tabla.limites.map((l, j) => (j === k ? valor : l)) };
  });
}

/** Añade una horquilla por arriba, con el mismo límite y las mismas fórmulas que la última, que la persona cambia después. */
export function anadirFilaSalientes(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conSalientes(c, i, (tabla) => ({ limites: [...tabla.limites, tabla.limites.at(-1) ?? 0], filas: [...tabla.filas, { ...tabla.filas.at(-1)! }] }));
}

/** Quita la horquilla de más arriba; quedan siempre al menos dos, con un límite entre ellas. */
export function quitarFilaSalientes(c: ColeccionGalibos, i: number): ColeccionGalibos {
  return conSalientes(c, i, (tabla) => {
    if (tabla.limites.length <= 1) throw new ErrorEdicionGalibos('saliente_filas_minimas');
    return { limites: tabla.limites.slice(0, -1), filas: tabla.filas.slice(0, -1) };
  });
}
