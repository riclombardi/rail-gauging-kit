import { describe, expect, it } from 'vitest';
import { esTema, temaDeVentana } from '../src/web/tema';

describe('tema de colores', () => {
  it('la ventana sigue el tema elegido, o el de Windows con «sistema»', () => {
    expect(temaDeVentana('claro')).toBe('light');
    expect(temaDeVentana('oscuro')).toBe('dark');
    expect(temaDeVentana('sistema')).toBeNull();
  });

  it('solo se aceptan los temas conocidos al leer la elección guardada', () => {
    expect(esTema('oscuro')).toBe(true);
    expect(esTema('dark')).toBe(false);
  });
});
