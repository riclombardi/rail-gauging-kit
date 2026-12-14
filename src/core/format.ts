// Reading and presentation of numbers. They are read with a decimal comma or point; they are presented with the separator of the language (comma by
// default). Rounding is for presentation only.

export type Reading = number | null | 'invalid';

const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;

/** Reads a number written with a decimal comma or point. Empty gives null. */
export function readNumber(text: string): Reading {
  const clean = text.trim();
  if (clean === '') return null;
  if (!NUMBER.test(clean)) return 'invalid';
  return Number(clean.replace(',', '.'));
}

/** Number rounded for display, with the given decimal separator. */
export function formatNumber(value: number | null, decimals = 3, separator = ','): string {
  if (value === null || !Number.isFinite(value)) return '';
  const text = value.toFixed(decimals);
  return (text.startsWith('-') && Number(text) === 0 ? text.slice(1) : text).replace('.', separator);
}

/** Decimal digits needed to write the number with its full precision. */
function decimalsOf(value: number): number {
  const [mantissa = '', exponent] = String(value).split('e');
  const inMantissa = mantissa.split('.')[1]?.length ?? 0;
  return exponent === undefined ? inMantissa : Math.max(0, inMantissa - Number(exponent));
}

/**
 * Number with its full precision and at least `minimum` decimals (0,02 with 3 is «0,020»), for an editable field: if the number has more decimals than
 * the minimum, none is lost.
 */
export function numberWithMinDecimals(value: number | null, minimum: number, separator = ','): string {
  if (value === null || !Number.isFinite(value)) return '';
  return value.toFixed(Math.max(minimum, decimalsOf(value))).replace('.', separator);
}

/** Number with its full precision, for an editable field or an exported file. */
export function fullNumber(value: number | null, separator = ','): string {
  return value === null ? '' : String(value).replace('.', separator);
}
