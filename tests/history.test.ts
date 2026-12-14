import { describe, expect, it } from 'vitest';
import { History } from '../src/core/history';

describe('history', () => {
  it('undoes and redoes in order', () => {
    const h = new History(1);
    h.commit(2);
    h.commit(3);
    expect(h.undo()).toBe(true);
    expect(h.value).toBe(2);
    expect(h.redo()).toBe(true);
    expect(h.value).toBe(3);
  });

  it('a new change erases what could be redone', () => {
    const h = new History('a');
    h.commit('b');
    h.undo();
    h.commit('c');
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBe(false);
    expect(h.value).toBe('c');
  });

  it('does not undo beyond the beginning and resetting empties the history', () => {
    const h = new History(0);
    expect(h.undo()).toBe(false);
    h.commit(1);
    h.reset(9);
    expect(h.canUndo).toBe(false);
    expect(h.value).toBe(9);
  });
});
