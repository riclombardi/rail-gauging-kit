// Catalogue of the basic data of the rules of a gauge (SPEC.md, section 6), fixed like the track parameters: their symbol and their unit. The names
// of the units are interface texts. No value lives here: the values come from the collection.
import { compileFormula, type Value } from '../formula';
import type { DatumId, DataReference, BasicData, GaugeType } from './model';

/** Unit of a datum: metres, degrees or none. */
export type DatumUnit = 'm' | 'deg' | null;

export interface DatumDefinition {
  id: DatumId;
  /** How the symbol is written: base and subscript (without it, only the base). */
  symbol: { base: string; subscript: string };
  unit: DatumUnit;
}

/** The basic data in the order of the table. */
export const BASIC_DATA_CATALOG: readonly DatumDefinition[] = [
  { id: 'L', symbol: { base: 'L', subscript: '' }, unit: 'm' },
  { id: 'D0', symbol: { base: 'D', subscript: '0' }, unit: 'm' },
  { id: 'I0', symbol: { base: 'I', subscript: '0' }, unit: 'm' },
  { id: 'hc0', symbol: { base: 'h', subscript: 'c0' }, unit: 'm' },
  { id: 's0', symbol: { base: 's', subscript: '0' }, unit: null },
  { id: 'eta0r', symbol: { base: 'η', subscript: '0,r' }, unit: 'deg' },
  { id: 'Dmax', symbol: { base: 'D', subscript: 'max' }, unit: 'm' },
  { id: 'Imax', symbol: { base: 'I', subscript: 'max' }, unit: 'm' },
  { id: 'Ic', symbol: { base: 'I', subscript: 'c' }, unit: 'm' },
  { id: 'lnom', symbol: { base: 'l', subscript: 'nom' }, unit: 'm' },
  { id: 'lmax', symbol: { base: 'l', subscript: 'max' }, unit: 'm' },
  { id: 'Rmin', symbol: { base: 'R', subscript: 'min' }, unit: 'm' },
  { id: 'Rvmin', symbol: { base: 'R', subscript: 'v min' }, unit: 'm' },
];

/** The data that a type of gauge may not have: in the lower parts, `Ic` (the standard gives it for GEI1 and not for GI1). In the other types all are mandatory. */
const OPTIONAL_DATA: Record<GaugeType, readonly DatumId[]> = { upper_parts: [], lower_parts: ['Ic'], pantograph: [] };

/** May the datum be missing in a gauge of this type? */
export function isOptionalDatum(type: GaugeType, id: DatumId): boolean {
  return OPTIONAL_DATA[type].includes(id);
}

/** Does this type of gauge have a k_h table? The upper and lower parts, not the pantograph. */
const TYPES_WITH_KH: Record<GaugeType, boolean> = { upper_parts: true, lower_parts: true, pantograph: false };
export function hasKh(type: GaugeType): boolean {
  return TYPES_WITH_KH[type];
}

/** The variable that the formula of `s0` may carry: k_h, written `kh`. */
export const VARIABLE_KH = 'kh';

/** The variable that the formula of each bracket of the k_h table may carry: the height h_CR, written `hCR`. */
export const HEIGHT_VARIABLE = 'hCR';

/** Are the data «same data as another gauge» and not own data? */
export function isReference(data: BasicData | DataReference): data is DataReference {
  return 'same_data_as' in data;
}

/**
 * Basic data at 0, like those of new rules of a gauge of the given type: the person writes them, and the validation flags them until then. The
 * optional ones start not given.
 */
export function zeroData(type: GaugeType): BasicData {
  const { Ic, ...withoutIc } = { L: 0, D0: 0, I0: 0, hc0: 0, s0: 0, eta0r: 0, Dmax: 0, Imax: 0, Ic: 0, lnom: 0, lmax: 0, Rmin: 0, Rvmin: 0 };
  return isOptionalDatum(type, 'Ic') ? withoutIc : { ...withoutIc, Ic };
}

/** Does the value (the `s0`) carry the term kh? Only a formula that can be read, with kh, carries it. */
export function usesKh(value: Value): boolean {
  if (typeof value !== 'string') return false;
  const compiled = compileFormula(value, [VARIABLE_KH]);
  return compiled.ok && compiled.variables.includes(VARIABLE_KH);
}
