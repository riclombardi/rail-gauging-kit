// The options a new infrastructure project starts with (SPEC.md, section 6): what the person decides in the application settings, so as not to have
// to change it in every project. They are data of the person and not of a project: they do not go in its files. Reading is tolerant: a value that is
// missing or not valid is left out, and the rest is not rejected; keys that no longer exist (the track parameter group and the track gauge
// widening, which now come from the method and the library) are ignored. Pure functions.
import { COMBINATIONS, OSCILLATION_EXPRESSIONS, METHODS, type Combination, type OscillationExpression, type Method } from './model';

export interface NewProjectOptions {
  readonly method: Method;
  readonly effects_combination: Combination;
  readonly oscillations_expression: OscillationExpression;
  readonly attached_obstacles: boolean;
  /** c_w (m) of the pantograph gauge. It has no control in the settings: each project shows and changes its own. */
  readonly insulated_horn_width: number;
}

export const NEW_PROJECT_KEYS = ['method', 'effects_combination', 'oscillations_expression', 'attached_obstacles', 'insulated_horn_width'] as const satisfies readonly (keyof NewProjectOptions)[];

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const oneOf = <T extends string>(x: unknown, values: readonly T[]): x is T => (values as readonly unknown[]).includes(x);

/** The valid options of what a settings file has; those that are missing or not valid are left out. */
export function newProjectChoices(raw: unknown): Partial<NewProjectOptions> {
  const { method, effects_combination, oscillations_expression, attached_obstacles, insulated_horn_width } = isObject(raw) ? raw : {};
  return {
    ...(oneOf<Method>(method, METHODS) ? { method } : {}),
    ...(oneOf<Combination>(effects_combination, COMBINATIONS) ? { effects_combination } : {}),
    ...(oneOf<OscillationExpression>(oscillations_expression, OSCILLATION_EXPRESSIONS) ? { oscillations_expression } : {}),
    ...(typeof attached_obstacles === 'boolean' ? { attached_obstacles } : {}),
    ...(typeof insulated_horn_width === 'number' && insulated_horn_width >= 0 ? { insulated_horn_width } : {}),
  };
}
