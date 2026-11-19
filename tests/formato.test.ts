import { describe, expect, it } from 'vitest';
import { formatearNumero, leerNumero, numeroCompleto, numeroConMinimoDecimales } from '../src/core/formato';

describe('leerNumero', () => {
  it('lee coma o punto decimal y signo', () => {
    expect(leerNumero('12,5')).toBe(12.5);
    expect(leerNumero('-0.25')).toBe(-0.25);
    expect(leerNumero(' +3 ')).toBe(3);
    expect(leerNumero(',5')).toBe(0.5);
  });

  it('vacío es null y lo demás no es un número', () => {
    expect(leerNumero('  ')).toBeNull();
    expect(leerNumero('2V')).toBe('invalido');
    expect(leerNumero('1.000,5')).toBe('invalido');
  });
});

describe('formatearNumero', () => {
  it('redondea solo para mostrar y usa coma decimal', () => {
    expect(formatearNumero(1.23456)).toBe('1,235');
    expect(formatearNumero(2, 1)).toBe('2,0');
  });

  it('no enseña un cero negativo ni valores no finitos', () => {
    expect(formatearNumero(-0.0001)).toBe('0,000');
    expect(formatearNumero(Infinity)).toBe('');
    expect(formatearNumero(null)).toBe('');
  });
});

describe('numeroCompleto', () => {
  it('conserva toda la precisión con coma decimal', () => {
    expect(numeroCompleto(0.1 + 0.2)).toBe('0,30000000000000004');
    expect(numeroCompleto(null)).toBe('');
  });
});

describe('separador decimal del idioma', () => {
  it('presenta con el separador dado, coma por defecto', () => {
    expect(numeroCompleto(0.025, '.')).toBe('0.025');
    expect(formatearNumero(1.5, 2, '.')).toBe('1.50');
    expect(numeroCompleto(0.025)).toBe('0,025');
  });
});

describe('numeroConMinimoDecimales', () => {
  it('completa con ceros hasta el mínimo de decimales', () => {
    expect(numeroConMinimoDecimales(0.02, 3)).toBe('0,020');
    expect(numeroConMinimoDecimales(1, 3)).toBe('1,000');
    expect(numeroConMinimoDecimales(0.005, 3, '.')).toBe('0.005');
  });

  it('no pierde decimales cuando hay más que el mínimo', () => {
    expect(numeroConMinimoDecimales(0.0125, 3)).toBe('0,0125');
    expect(numeroConMinimoDecimales(0.12345, 3)).toBe('0,12345');
    expect(numeroConMinimoDecimales(1e-7, 3)).toBe('0,0000001');
  });

  it('un valor vacío o no finito da un texto vacío', () => {
    expect(numeroConMinimoDecimales(null, 3)).toBe('');
    expect(numeroConMinimoDecimales(Infinity, 3)).toBe('');
  });
});
