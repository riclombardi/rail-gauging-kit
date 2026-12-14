import { describe, expect, it } from 'vitest';
import { formatearNumero, leerNumero, numeroCompleto, numeroConMinimoDecimales } from '../src/core/formato';

describe('leerNumero', () => {
  it('reads a decimal comma or point and a sign', () => {
    expect(leerNumero('12,5')).toBe(12.5);
    expect(leerNumero('-0.25')).toBe(-0.25);
    expect(leerNumero(' +3 ')).toBe(3);
    expect(leerNumero(',5')).toBe(0.5);
  });

  it('empty is null and anything else is not a number', () => {
    expect(leerNumero('  ')).toBeNull();
    expect(leerNumero('2V')).toBe('invalido');
    expect(leerNumero('1.000,5')).toBe('invalido');
  });
});

describe('formatearNumero', () => {
  it('rounds only for display and uses a decimal comma', () => {
    expect(formatearNumero(1.23456)).toBe('1,235');
    expect(formatearNumero(2, 1)).toBe('2,0');
  });

  it('does not show a negative zero or non-finite values', () => {
    expect(formatearNumero(-0.0001)).toBe('0,000');
    expect(formatearNumero(Infinity)).toBe('');
    expect(formatearNumero(null)).toBe('');
  });
});

describe('numeroCompleto', () => {
  it('keeps full precision with a decimal comma', () => {
    expect(numeroCompleto(0.1 + 0.2)).toBe('0,30000000000000004');
    expect(numeroCompleto(null)).toBe('');
  });
});

describe('decimal separator of the language', () => {
  it('presents with the given separator, comma by default', () => {
    expect(numeroCompleto(0.025, '.')).toBe('0.025');
    expect(formatearNumero(1.5, 2, '.')).toBe('1.50');
    expect(numeroCompleto(0.025)).toBe('0,025');
  });
});

describe('numeroConMinimoDecimales', () => {
  it('pads with zeros up to the minimum number of decimals', () => {
    expect(numeroConMinimoDecimales(0.02, 3)).toBe('0,020');
    expect(numeroConMinimoDecimales(1, 3)).toBe('1,000');
    expect(numeroConMinimoDecimales(0.005, 3, '.')).toBe('0.005');
  });

  it('does not lose decimals when there are more than the minimum', () => {
    expect(numeroConMinimoDecimales(0.0125, 3)).toBe('0,0125');
    expect(numeroConMinimoDecimales(0.12345, 3)).toBe('0,12345');
    expect(numeroConMinimoDecimales(1e-7, 3)).toBe('0,0000001');
  });

  it('an empty or non-finite value gives an empty text', () => {
    expect(numeroConMinimoDecimales(null, 3)).toBe('');
    expect(numeroConMinimoDecimales(Infinity, 3)).toBe('');
  });
});
