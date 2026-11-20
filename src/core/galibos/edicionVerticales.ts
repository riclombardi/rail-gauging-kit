// Ediciones de los salientes verticales de un gálibo (SPEC.md, sección 6). Como las de los salientes laterales, devuelven
// una colección nueva sin tocar la anterior y fallan con un código de `ErrorEdicionGalibos`. Una fórmula puede quedar sin
// escribir (la señala la validación), pero no se puede escribir una que no se lee.
import { compilarFormula, type Valor } from '../formula';
import { resolverVerticales } from './cinematica';
import { cambiarGalibo, ErrorEdicionGalibos } from './edicion';
import type { ColeccionGalibos, Galibo, SalienteVertical, TablaVerticales } from './modelo';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, verticalesIniciales, VARIABLES_VERTICALES } from './salientesVerticales';

/** Cambia las fórmulas propias del gálibo `i`: falla si el tipo no tiene salientes verticales o si son una referencia. */
function conVerticales(c: ColeccionGalibos, i: number, cambio: (tabla: TablaVerticales, g: Galibo) => TablaVerticales): ColeccionGalibos {
  return cambiarGalibo(c, i, (g) => {
    const verticales = g.reglas.salientes_verticales;
    if (!verticales) throw new ErrorEdicionGalibos('saliente_vertical_no_aplicable');
    if (esReferenciaVerticales(verticales)) throw new ErrorEdicionGalibos('verticales_no_propios');
    return { ...g, reglas: { ...g.reglas, salientes_verticales: cambio(verticales, g) } };
  });
}

/**
 * Escribe la fórmula de un saliente vertical: un número o una fórmula en `Rv` y `hCR`, que se guarda en forma canónica.
 * Solo se pueden escribir los salientes que tiene el tipo del gálibo (las partes bajas no tienen el superior).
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

/** El gálibo pasa a tener fórmulas propias: si eran una referencia, empiezan como copia de las que remitían. Si ya eran propias, no cambia nada. */
export function usarVerticalesPropios(c: ColeccionGalibos, i: number): ColeccionGalibos {
  const galibo = c.galibos[i];
  const verticales = galibo?.reglas.salientes_verticales;
  if (!galibo || !verticales || !esReferenciaVerticales(verticales)) return c;
  const resuelta = resolverVerticales(c, i);
  const tabla = resuelta.ok ? structuredClone(resuelta.tabla) : (verticalesIniciales(galibo.tipo).salientes_verticales as TablaVerticales);
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes_verticales: tabla } }));
}

/** Los gálibos a cuyas fórmulas puede hacer referencia el gálibo `i`: los demás de su tipo con fórmulas propias, y ninguno si algún otro se refiere a él. */
export function galibosConVerticalesReferibles(c: ColeccionGalibos, i: number): string[] {
  const origen = c.galibos[i];
  if (!origen || !tieneSalientesVerticales(origen.tipo)) return [];
  const loReferencian = c.galibos.some((g) => g.tipo === origen.tipo && g.reglas.salientes_verticales && esReferenciaVerticales(g.reglas.salientes_verticales) && g.reglas.salientes_verticales.mismos_salientes_verticales_que === origen.nombre);
  if (loReferencian) return [];
  return c.galibos.filter((g, k) => k !== i && g.tipo === origen.tipo && g.reglas.salientes_verticales && !esReferenciaVerticales(g.reglas.salientes_verticales)).map((g) => g.nombre);
}

/** El gálibo se refiere a las fórmulas de otro, que tiene que tenerlas propias (`galibosConVerticalesReferibles`). */
export function usarVerticalesDe(c: ColeccionGalibos, i: number, galibo: string): ColeccionGalibos {
  if (!galibosConVerticalesReferibles(c, i).includes(galibo)) throw new ErrorEdicionGalibos('referencia_no_valida', galibo);
  return cambiarGalibo(c, i, (g) => ({ ...g, reglas: { ...g.reglas, salientes_verticales: { mismos_salientes_verticales_que: galibo } } }));
}
