// Ediciones de la tabla de salientes laterales de un gálibo (SPEC.md, sección 6). Como las de la tabla de k_h, devuelven
// una colección nueva sin tocar la anterior y fallan con un código de `ErrorEdicionGalibos`. Los valores pueden quedar a
// medio escribir (los señala la validación), salvo lo que no se puede ni escribir: una fórmula que no se lee o un límite
// que no está en su sitio. Si una fórmula pasa a llevar k_h, o deja de llevarlo, la tabla de k_h aparece o desaparece
// (`normalizarKh`).
import { compilarFormula, type Valor } from '../formula';
import { resolverDatos } from './cinematica';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import { normalizarKh } from './edicionReglas';
import type { ColeccionGalibos, Curva, Galibo, TablaSalientes } from './modelo';
import { tienePuntosPPT } from './reglas';
import { usaKhEnSaliente, VARIABLES_SALIENTES } from './salientes';

function conSalientes(c: ColeccionGalibos, i: number, cambio: (tabla: TablaSalientes, g: Galibo) => TablaSalientes): ColeccionGalibos {
  return normalizarKh(cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes: cambio(g.reglas.salientes, g) } })));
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
