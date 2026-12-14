import { describe, expect, it } from 'vitest';
import { formatNumber, readNumber, fullNumber, numberWithMinDecimals } from '../src/core/format';

describe('readNumber', () => {
  it('reads a decimal comma or point and a sign', () => {
    expect(readNumber('12,5')).toBe(12.5);
    expect(readNumber('-0.25')).toBe(-0.25);
    expect(readNumber(' +3 ')).toBe(3);
    expect(readNumber(',5')).toBe(0.5);
  });

  it('empty is null and anything else is not a number', () => {
    expect(readNumber('  ')).toBeNull();
    expect(readNumber('2V')).toBe('invalid');
    expect(readNumber('1.000,5')).toBe('invalid');
  });
});

describe('formatNumber', () => {
  it('rounds only for display and uses a decimal comma', () => {
    expect(formatNumber(1.23456)).toBe('1,235');
    expect(formatNumber(2, 1)).toBe('2,0');
  });

  it('does not show a negative zero or non-finite values', () => {
    expect(formatNumber(-0.0001)).toBe('0,000');
    expect(formatNumber(Infinity)).toBe('');
    expect(formatNumber(null)).toBe('');
  });
});

describe('fullNumber', () => {
  it('keeps full precision with a decimal comma', () => {
    expect(fullNumber(0.1 + 0.2)).toBe('0,30000000000000004');
    expect(fullNumber(null)).toBe('');
  });
});

describe('decimal separator of the language', () => {
  it('presents with the given separator, comma by default', () => {
    expect(fullNumber(0.025, '.')).toBe('0.025');
    expect(formatNumber(1.5, 2, '.')).toBe('1.50');
    expect(fullNumber(0.025)).toBe('0,025');
  });
});

describe('numberWithMinDecimals', () => {
  it('pads with zeros up to the minimum number of decimals', () => {
    expect(numberWithMinDecimals(0.02, 3)).toBe('0,020');
    expect(numberWithMinDecimals(1, 3)).toBe('1,000');
    expect(numberWithMinDecimals(0.005, 3, '.')).toBe('0.005');
  });

  it('does not lose decimals when there are more than the minimum', () => {
    expect(numberWithMinDecimals(0.0125, 3)).toBe('0,0125');
    expect(numberWithMinDecimals(0.12345, 3)).toBe('0,12345');
    expect(numberWithMinDecimals(1e-7, 3)).toBe('0,0000001');
  });

  it('an empty or non-finite value gives an empty text', () => {
    expect(numberWithMinDecimals(null, 3)).toBe('');
    expect(numberWithMinDecimals(Infinity, 3)).toBe('');
  });
});
