// Deshacer y rehacer: el historial guarda estados completos, que las ediciones nunca modifican.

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

  /** Un cambio nuevo: lo que se había deshecho ya no se puede rehacer. */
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

  /** Empieza de cero con otro estado, por ejemplo al abrir un fichero. */
  reiniciar(valor: T): void {
    this.atras = [];
    this.adelante = [];
    this.actual = valor;
  }
}
