// Edits of the vertical projections of a gauge (SPEC.md, section 6). Like those of the lateral projections, they return a new collection without
// touching the old one and fail with a code from `ErrorEdicionGalibos`. A formula may be left unwritten (the validation flags it), but one that
// cannot be read cannot be written.
import { compilarFormula, type Valor } from '../formula';
import { resolverVerticales } from './cinematica';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import type { ColeccionGalibos, Galibo, SalienteVertical, TablaVerticales } from './modelo';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, verticalesIniciales, VARIABLES_VERTICALES } from './salientesVerticales';

/** Changes the own formulas of gauge `i`: fails if the type has no vertical projections or if they are a reference. */
function conVerticales(c: ColeccionGalibos, i: number, cambio: (tabla: TablaVerticales, g: Galibo) => TablaVerticales): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    const verticales = g.reglas.salientes_verticales;
    if (!verticales) throw new ErrorEdicionGalibos('saliente_vertical_no_aplicable');
    if (esReferenciaVerticales(verticales)) throw new ErrorEdicionGalibos('verticales_no_propios');
    return { ...g, reglas: { ...g.reglas, salientes_verticales: cambio(verticales, g) } };
  });
}

/**
 * Writes the formula of a vertical projection: a number or a formula in `Rv` and `hCR`, which is stored in canonical form. Only the projections that
 * the type of the gauge has can be written (the lower parts do not have the upper one).
 */
export function escribirSalienteVertical(c: ColeccionGalibos, i: number, cual: SalienteVertical, valor: Valor): ColeccionGalibos {
  let guardado: Valor = valor;
  if (typeof valor === 'string') {
    const compilada = compilarFormula(valor, VARIABLES_VERTICALES);
    if (!compilada.ok) throw new ErrorEdicionGalibos('formula_no_valida', compilada.error.codigo);
    guardado = compilada.canonica;
  } else if (!Number.isFinite(valor)) throw new ErrorEdicionGalibos('valor_no_valido');
  return conVerticales(c, i, (tabla, g) => {
    if (!salientesVerticalesDe(g.tipo).includes(cual)) throw new ErrorEdicionGalibos('saliente_vertical_no_aplicable', cual);
    return { ...tabla, [cual]: guardado };
  });
}

/** The gauge starts to have its own formulas: if they were a reference, they start as a copy of those they pointed to. If they were already own, nothing changes. */
export function usarVerticalesPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const galibo = c.galibos[i];
  const verticales = galibo?.reglas.salientes_verticales;
  if (!galibo || !verticales || !esReferenciaVerticales(verticales)) return c;
  const resuelta = resolverVerticales(c, i);
  const tabla = resuelta.ok ? structuredClone(resuelta.tabla) : (verticalesIniciales(galibo.tipo).salientes_verticales as TablaVerticales);
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes_verticales: tabla } }));
}

/** The gauges whose formulas gauge `i` can refer to: the others of its type with their own formulas, and none if another one refers to it. */
export function galibosConVerticalesReferibles(c: ColeccionGalibos, i: number): string[] {
  const origen = c.galibos[i];
  if (!origen || !tieneSalientesVerticales(origen.tipo)) return [];
  const loReferencian = c.galibos.some((g) => g.tipo === origen.tipo && g.reglas.salientes_verticales && esReferenciaVerticales(g.reglas.salientes_verticales) && g.reglas.salientes_verticales.mismos_salientes_verticales_que === origen.nombre);
  if (loReferencian) return [];
  return c.galibos.filter((g, k) => k !== i && g.tipo === origen.tipo && g.reglas.salientes_verticales && !esReferenciaVerticales(g.reglas.salientes_verticales)).map((g) => g.nombre);
}

/** The gauge refers to the formulas of another, which must have its own (`galibosConVerticalesReferibles`). */
export function usarVerticalesDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  if (!galibosConVerticalesReferibles(c, i).includes(galibo)) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes_verticales: { mismos_salientes_verticales_que: galibo } } }));
}
