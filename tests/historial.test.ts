import { describe, expect, it } from 'vitest';
import { Historial } from '../src/core/historial';

describe('historial', () => {
  it('deshace y rehace en orden', () => {
    const h = new Historial(1);
    h.hacer(2);
    h.hacer(3);
    expect(h.deshacer()).toBe(true);
    expect(h.valor).toBe(2);
    expect(h.rehacer()).toBe(true);
    expect(h.valor).toBe(3);
  });

  it('un cambio nuevo borra lo que se podía rehacer', () => {
    const h = new Historial('a');
    h.hacer('b');
    h.deshacer();
    h.hacer('c');
    expect(h.puedeRehacer).toBe(false);
    expect(h.rehacer()).toBe(false);
    expect(h.valor).toBe('c');
  });

  it('no deshace más allá del principio y reiniciar vacía el historial', () => {
    const h = new Historial(0);
    expect(h.deshacer()).toBe(false);
    h.hacer(1);
    h.reiniciar(9);
    expect(h.puedeDeshacer).toBe(false);
    expect(h.valor).toBe(9);
  });
});
