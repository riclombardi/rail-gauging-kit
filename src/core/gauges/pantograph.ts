// The pantograph gauges of a collection (SPEC.md, section 6): the catalogue of their data (symbol and unit), what their projection formula accepts and
// what a new one starts with. No value lives here: the values come from the collection. Pure functions.
import type { DatumUnit } from './basicData';
import type { PantographData, PantographDatumId, PantographGauge } from './model';
import { RADIUS_VARIABLE } from './projections';

export interface PantographDatumDefinition {
  id: PantographDatumId;
  /** How the symbol is written: base, subscript and whether it carries a prime, which the standard uses to tell it from that of the vehicle gauge. */
  symbol: { base: string; subscript: string; primed: boolean };
  unit: DatumUnit;
  /** May it be zero or negative? Only the allowances A_bto and A_btu, which are added to e_po and e_pu. */
  signed: boolean;
}

const datum = (id: PantographDatumId, base: string, subscript: string, primed: boolean, unit: DatumUnit = 'm', signed = false): PantographDatumDefinition => ({ id, symbol: { base, subscript, primed }, unit, signed });

/** The data in the order of the tables of the standard. */
export const PANTOGRAPH_DATA_CATALOG: readonly PantographDatumDefinition[] = [
  datum('Abto', 'A', 'bto', false, 'm', true),
  datum('Abtu', 'A', 'btu', false, 'm', true),
  datum('epo', 'e', 'po', false),
  datum('epu', 'e', 'pu', false),
  datum('s0', 's', '0', true, null),
  datum('hc0', 'h', 'c0', true),
  datum('Rmin', 'R', 'min', false),
  datum('D0', 'D', '0', true),
  datum('I0', 'I', '0', true),
  datum('Dmax', 'D', 'max', true),
  datum('Imax', 'I', 'max', true),
  datum('ho', 'h', 'o', true),
  datum('hu', 'h', 'u', true),
];

/** May the datum be zero or negative? */
export function isSignedDatum(id: PantographDatumId): boolean {
  return PANTOGRAPH_DATA_CATALOG.some((d) => d.id === id && d.signed);
}

/** The only variable the formula of the lateral projection accepts: the radius. */
export const PANTOGRAPH_PROJECTION_VARIABLES: readonly string[] = [RADIUS_VARIABLE];

/** A new pantograph gauge, with everything at 0: the person writes it, and the validation flags it until then. */
export function makePantograph(name: string): PantographGauge {
  return { name, data: Object.fromEntries(PANTOGRAPH_DATA_CATALOG.map(({ id }) => [id, 0])) as PantographData, projection: 0 };
}
