// The options a new infrastructure project starts with (SPEC.md, section 6): what the person decides in the application settings, so as not to have
// to change it in every project. They are data of the person and not of a project: they do not go in its files. Reading is tolerant: a value that is
// missing or not valid keeps the starting one, and the rest is not rejected; keys that no longer exist (the track parameter group and the track gauge
// widening, which now come from the method and the library) are ignored. Pure functions.
import { COMBINATIONS, OSCILLATION_EXPRESSIONS, METHODS, type Combination, type OscillationExpression, type Method } from './model';

export interface NewProjectOptions {
  readonly method: Method;
  readonly effects_combination: Combination;
  readonly oscillations_expression: OscillationExpression;
  readonly attached_obstacles: boolean;
}

export const NEW_PROJECT_OPTIONS: NewProjectOptions = {
  method: 'limit',
  effects_combination: 'no_combination',
  oscillations_expression: 'cant',
  attached_obstacles: false,
};

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Reads the options stored as JSON text (or null if there are none): each one, if valid; otherwise, the starting one. */
export function readNewProjectOptions(text: string | null): NewProjectOptions {
  let raw: unknown = null;
  try {
    raw = text === null ? null : JSON.parse(text);
  } catch {
    raw = null;
  }
  const o = isObject(raw) ? raw : {};
  const by = NEW_PROJECT_OPTIONS;
  return {
    method: METHODS.find((m): m is Method => m === o.method) ?? by.method,
    effects_combination: COMBINATIONS.find((c): c is Combination => c === o.effects_combination) ?? by.effects_combination,
    oscillations_expression: OSCILLATION_EXPRESSIONS.find((x): x is OscillationExpression => x === o.oscillations_expression) ?? by.oscillations_expression,
    attached_obstacles: typeof o.attached_obstacles === 'boolean' ? o.attached_obstacles : by.attached_obstacles,
  };
}

export function serializeNewProjectOptions(o: NewProjectOptions): string {
  return JSON.stringify(o);
}
