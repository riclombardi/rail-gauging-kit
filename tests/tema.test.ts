import { describe, expect, it } from 'vitest';
import { esTema, temaDeVentana } from '../src/web/tema';

describe('colour theme', () => {
  it('the window follows the chosen theme, or that of Windows with «system»', () => {
    expect(temaDeVentana('claro')).toBe('light');
    expect(temaDeVentana('oscuro')).toBe('dark');
    expect(temaDeVentana('sistema')).toBeNull();
  });

  it('only known themes are accepted when reading the stored choice', () => {
    expect(esTema('oscuro')).toBe(true);
    expect(esTema('dark')).toBe(false);
  });
});
