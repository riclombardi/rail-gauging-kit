// Catalogue of the track parameters and of the criteria they depend on (SPEC.md, section 6). Both are fixed: the calculation needs all the
// parameters, and the values are only distinguished by track type, side and speed, so a collection stores the values of each parameter but cannot
// add, remove or rename parameters or criteria. Only their identity is here, how the symbol of each parameter is written and its unit; the names are
// interface texts and live in the translation files. No normative value lives here.
import type { Criterion } from './model';

/**
 * The criteria, in the order in which they appear in the table and in the trees (track type, side and, below, speed). List values are written from
 * left to right as seen in the headers.
 */
export const CRITERIA: readonly Criterion[] = [
  { id: 'track_type', type: 'list', values: ['ballast_poor', 'ballast_good', 'no_ballast'] },
  { id: 'side', type: 'list', values: ['inside', 'outside'] },
  { id: 'V', type: 'intervals', unit: 'km/h', minimum: 0 },
];

const CRITERION_BY_ID = new Map(CRITERIA.map((c) => [c.id, c]));

export function criterionOf(id: string): Criterion | undefined {
  return CRITERION_BY_ID.get(id);
}

/** Position of a criterion in the catalogue, which is the order in which they appear in a tree. */
export function criterionOrder(id: string): number {
  const i = CRITERIA.findIndex((c) => c.id === id);
  return i === -1 ? Infinity : i;
}

/** How a symbol is written in mathematical notation: base and subscript. */
export interface Symbol {
  base: string;
  subscript: string;
}

/** Unit of the values of the parameter: metres or sexagesimal degrees. */
export type Unit = 'm' | 'deg';

/**
 * Description group: several consecutive parameters of the catalogue that share a common description (in the editor, a cell spanning them) and each
 * have their own next to it. It is a translation key (`trackParameters.groups.<group>`).
 */
export type DescriptionGroup = 'verticalDisplacement' | 'oscillations';

export interface ParameterDefinition {
  id: string;
  symbol: Symbol;
  unit: Unit;
  group?: DescriptionGroup;
}

export const TRACK_PARAMETER_CATALOG: readonly ParameterDefinition[] = [
  { id: 'T_voie', symbol: { base: 'T', subscript: 'voie' }, unit: 'm' },
  { id: 'T_No', symbol: { base: 'T', subscript: 'N,o' }, unit: 'm', group: 'verticalDisplacement' },
  { id: 'T_Nu_a', symbol: { base: 'T', subscript: 'N,u(a)' }, unit: 'm', group: 'verticalDisplacement' },
  { id: 'T_Nu_na', symbol: { base: 'T', subscript: 'N,u(na)' }, unit: 'm', group: 'verticalDisplacement' },
  { id: 'T_D', symbol: { base: 'T', subscript: 'D' }, unit: 'm' },
  { id: 'T_osc', symbol: { base: 'T', subscript: 'osc' }, unit: 'm', group: 'oscillations' },
  { id: 'T_osc_alfa', symbol: { base: 'T', subscript: 'osc(α)' }, unit: 'deg', group: 'oscillations' },
  { id: 'T_charge', symbol: { base: 'T', subscript: 'charge' }, unit: 'deg' },
  { id: 'T_susp', symbol: { base: 'T', subscript: 'susp' }, unit: 'deg' },
];

const BY_ID = new Map(TRACK_PARAMETER_CATALOG.map((d) => [d.id, d]));

export function definitionOf(id: string): ParameterDefinition | undefined {
  return BY_ID.get(id);
}

/** Position of a parameter in the catalogue, to always show them in the same order. */
export function catalogOrder(id: string): number {
  const i = TRACK_PARAMETER_CATALOG.findIndex((d) => d.id === id);
  return i === -1 ? Infinity : i;
}
