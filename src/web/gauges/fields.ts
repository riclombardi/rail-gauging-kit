// Reading of the fields of the rules of a gauge and of those of a pantograph gauge: a number, or a formula in some variables. What is not valid is
// notified with its reason, in the current language, and gives null.
import { type FormulaError, readValue, type Value } from '../../core/formula';
import { readNumber } from '../../core/format';
import { t } from '../i18n/i18n';

/** What is done with the reason why what was written is not valid. */
type Invalid = (text: string) => void;

/** The message of a formula that cannot be read. */
function formulaErrorText(e: FormulaError): string {
  const parameters: Record<string, string> = {};
  if ('detail' in e) parameters.detail = e.detail;
  if ('allowed' in e) parameters.allowed = e.allowed.join(', ');
  if ('candidates' in e) parameters.candidates = e.candidates.join(', ');
  if ('expectedValues' in e) parameters.expectedValues = e.expectedValues;
  return t(`formulas.${e.code}`, parameters);
}

/** A number written in a field, or `null` if it is not one (and it has already been notified). */
export function readNumberOf(field: HTMLInputElement, invalid: Invalid): number | null {
  const parsed = readNumber(field.value);
  if (parsed === null || parsed === 'invalid') {
    invalid(t(parsed === null ? 'values.empty' : 'values.notANumber'));
    return null;
  }
  return parsed;
}

/** A number or a formula in the given variables, written in a field, or `null` if it is not valid (and it has already been notified). */
export function readValueOf(field: HTMLInputElement, variables: readonly string[], invalid: Invalid): Value | null {
  const parsed = readValue(field.value, variables);
  if (!parsed.ok) {
    invalid(formulaErrorText(parsed.error));
    return null;
  }
  if (parsed.value === null) invalid(t('values.empty'));
  return parsed.value;
}
