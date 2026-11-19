// Construcción de elementos sin framework: el('td', { class: 'valor', colspan: 2 }, hijo, 'texto').

type Atributos = Readonly<Record<string, string | number | boolean | undefined>>;
type Hijo = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(etiqueta: K, atributos: Atributos = {}, ...hijos: Hijo[]): HTMLElementTagNameMap[K] {
  const nodo = document.createElement(etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === false) continue;
    nodo.setAttribute(nombre, valor === true ? '' : String(valor));
  }
  for (const hijo of hijos) if (hijo !== null && hijo !== undefined && hijo !== false) nodo.append(hijo);
  return nodo;
}

export function vaciar(nodo: Element): void {
  while (nodo.firstChild) nodo.firstChild.remove();
}
