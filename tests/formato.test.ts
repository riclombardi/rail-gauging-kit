import { describe, expect, it } from 'vitest';
import { formatearNumero, leerNumero, numeroCompleto } from '../src/core/formato';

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
