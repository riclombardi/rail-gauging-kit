// Símbolo de un parámetro en notación matemática (MathML, que WebView2 dibuja sin librerías):
// la base con su subíndice y, si lo hay, el añadido detrás, como en T_osc(α).
import { definicionDe } from '../../core/parametrosVia/catalogo';

const NS = 'http://www.w3.org/1998/Math/MathML';

function mathml(etiqueta: string, texto?: string, ...hijos: Element[]): Element {
  const nodo = document.createElementNS(NS, etiqueta);
  if (texto !== undefined) nodo.textContent = texto;
  nodo.append(...hijos);
  return nodo;
}

/** El símbolo del parámetro; si no está en el catálogo, su identificador tal cual. */
export function simboloDe(id: string): Element {
  const definicion = definicionDe(id);
  if (!definicion) return mathml('math', undefined, mathml('mtext', id));
  const { base, subindice, sufijo } = definicion.simbolo;
  const principal = mathml('msub', undefined, mathml('mi', base), mathml('mtext', subindice));
  const math = mathml('math', undefined, mathml('mrow', undefined, principal, ...(sufijo ? [mathml('mtext', sufijo)] : [])));
  math.setAttribute('aria-label', id);
  return math;
}
