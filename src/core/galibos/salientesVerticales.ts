// The vertical projections of a gauge (SPEC.md, section 6): which projections each type has, the variables their formulas accept and their initial
// value. Pure functions; the calculation is in `cinematica.ts`.
import { VARIABLE_ALTURA } from './datosBasicos';
import type { ReferenciaVerticales, ReglasGalibo, SalienteVertical, TablaVerticales, TipoGalibo } from './modelo';

/** The vertical radius variable of the vertical projection formulas: Rv. */
export const VARIABLE_RADIO_VERTICAL = 'Rv';

/** The only variables those formulas accept: the vertical radius and the height of the point (the same as in the k_h table). */
export const VARIABLES_VERTICALES: readonly string[] = [VARIABLE_RADIO_VERTICAL, VARIABLE_ALTURA];

/** The vertical projections of each type: the lower parts have no upward faces, and the pantograph has none. */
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

/** Are they «same vertical projections as another gauge» and not own formulas? */
export function esReferenciaVerticales(v: TablaVerticales | ReferenciaVerticales): v is ReferenciaVerticales {
  return 'mismos_salientes_verticales_que' in v;
}

/** The formulas a new gauge starts with: at 0, which the validation flags until they are written. Nothing if the type has no vertical projections. */
export function verticalesIniciales(tipo: TipoGalibo): Pick<ReglasGalibo, 'salientes_verticales'> {
  if (!tieneSalientesVerticales(tipo)) return {};
  return { salientes_verticales: Object.fromEntries(salientesVerticalesDe(tipo).map((s) => [s, 0])) as TablaVerticales };
}
