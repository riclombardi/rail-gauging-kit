// Undo and redo: the history stores complete states, which edits never modify.

export class Historial<T> {
  private atras: T[] = [];
  private adelante: T[] = [];

  constructor(private actual: T) {}

  get valor(): T {
    return this.actual;
  }

  get puedeDeshacer(): boolean {
    return this.atras.length > 0;
  }

  get puedeRehacer(): boolean {
    return this.adelante.length > 0;
  }

  /** A new change: what had been undone can no longer be redone. */
  hacer(nuevo: T): void {
    this.atras.push(this.actual);
    this.actual = nuevo;
    this.adelante = [];
  }

  deshacer(): boolean {
    const anterior = this.atras.pop();
    if (anterior === undefined) return false;
    this.adelante.push(this.actual);
    this.actual = anterior;
    return true;
  }

  rehacer(): boolean {
    const siguiente = this.adelante.pop();
    if (siguiente === undefined) return false;
    this.atras.push(this.actual);
    this.actual = siguiente;
    return true;
  }

  /** Starts from scratch with another state, for example when opening a file. */
  reiniciar(valor: T): void {
    this.atras = [];
    this.adelante = [];
    this.actual = valor;
  }
}
