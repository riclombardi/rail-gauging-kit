// Los salientes verticales de un gálibo (SPEC.md, sección 6): qué salientes tiene cada tipo, las variables que admiten sus
// fórmulas y su valor inicial. Funciones puras; el cálculo está en `cinematica.ts`.
import { VARIABLE_ALTURA } from './datosBasicos';
import type { ReferenciaVerticales, ReglasGalibo, SalienteVertical, TablaVerticales, TipoGalibo } from './modelo';

/** La variable radio vertical de las fórmulas de los salientes verticales: Rv. */
export const VARIABLE_RADIO_VERTICAL = 'Rv';

/** Las únicas variables que admiten esas fórmulas: el radio vertical y la altura del punto (la misma que en la tabla de k_h). */
export const VARIABLES_VERTICALES: readonly string[] = [VARIABLE_RADIO_VERTICAL, VARIABLE_ALTURA];

/** Los salientes verticales de cada tipo: las partes bajas no tienen caras hacia arriba, y el pantógrafo no tiene. */
const SALIENTES_DEL_TIPO: Record<TipoGalibo, readonly SalienteVertical[]> = {
  partes_altas: ['inferior', 'superior'],
  partes_bajas: ['inferior'],
  pantografo: [],
};

export function salientesVerticalesDe(tipo: TipoGalibo): readonly SalienteVertical[] {
  return SALIENTES_DEL_TIPO[tipo];
}

export function tieneSalientesVerticales(tipo: TipoGalibo): boolean {
  return SALIENTES_DEL_TIPO[tipo].length > 0;
}

/** ¿Son «mismos salientes verticales que otro gálibo» y no fórmulas propias? */
export function esReferenciaVerticales(v: TablaVerticales | ReferenciaVerticales): v is ReferenciaVerticales {
  return 'mismos_salientes_verticales_que' in v;
}

/** Las fórmulas con las que empieza un gálibo nuevo: a 0, que la validación señala hasta que se escriben. Nada si el tipo no tiene salientes verticales. */
export function verticalesIniciales(tipo: TipoGalibo): Pick<ReglasGalibo, 'salientes_verticales'> {
  if (!tieneSalientesVerticales(tipo)) return {};
  return { salientes_verticales: Object.fromEntries(salientesVerticalesDe(tipo).map((s) => [s, 0])) as TablaVerticales };
}
