import { describe, expect, it } from 'vitest';
import { Historial } from '../src/core/historial';

describe('historial', () => {
  it('undoes and redoes in order', () => {
    const h = new Historial(1);
    h.hacer(2);
    h.hacer(3);
    expect(h.deshacer()).toBe(true);
    expect(h.valor).toBe(2);
    expect(h.rehacer()).toBe(true);
    expect(h.valor).toBe(3);
  });

  it('a new change erases what could be redone', () => {
    const h = new Historial('a');
    h.hacer('b');
    h.deshacer();
    h.hacer('c');
    expect(h.puedeRehacer).toBe(false);
    expect(h.rehacer()).toBe(false);
    expect(h.valor).toBe('c');
  });

  it('does not undo beyond the beginning and resetting empties the history', () => {
    const h = new Historial(0);
    expect(h.deshacer()).toBe(false);
    h.hacer(1);
    h.reiniciar(9);
    expect(h.puedeDeshacer).toBe(false);
    expect(h.valor).toBe(9);
  });
});
