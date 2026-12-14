// Undo and redo: the history stores complete states, which edits never modify.

export class History<T> {
  private back: T[] = [];
  private forward: T[] = [];

  constructor(private actual: T) {}

  get value(): T {
    return this.actual;
  }

  get canUndo(): boolean {
    return this.back.length > 0;
  }

  get canRedo(): boolean {
    return this.forward.length > 0;
  }

  /** A new change: what had been undone can no longer be redone. */
  commit(fresh: T): void {
    this.back.push(this.actual);
    this.actual = fresh;
    this.forward = [];
  }

  undo(): boolean {
    const previous = this.back.pop();
    if (previous === undefined) return false;
    this.forward.push(this.actual);
    this.actual = previous;
    return true;
  }

  redo(): boolean {
    const next = this.forward.pop();
    if (next === undefined) return false;
    this.back.push(this.actual);
    this.actual = next;
    return true;
  }

  /** Starts from scratch with another state, for example when opening a file. */
  reset(value: T): void {
    this.back = [];
    this.forward = [];
    this.actual = value;
  }
}
