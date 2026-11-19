// Símbolo de un parámetro en notación matemática (MathML, que WebView2 dibuja sin librerías): la base,
// su subíndice en cursiva, como en T_osc(α).
import { definicionDe } from '../../core/parametrosVia/catalogo';
import { el } from '../dom';

const NS = 'http://www.w3.org/1998/Math/MathML';

function mathml(etiqueta: string, texto?: string, ...hijos: Element[]): Element {
  const nodo = document.createElementNS(NS, etiqueta);
  if (texto !== undefined) nodo.textContent = texto;
  nodo.append(...hijos);
  return nodo;
}

/** Texto en cursiva: un <mi> de varias letras sale recto, así que se usa <mtext> con la cursiva explícita. */
function cursiva(texto: string): Element {
  const nodo = mathml('mtext', texto);
  nodo.setAttribute('class', 'cursiva');
  return nodo;
}

/** El símbolo del parámetro; si no está en el catálogo, su identificador tal cual. */
export function simboloDe(id: string): HTMLElement {
  const definicion = definicionDe(id);
  if (!definicion) return el('span', {}, id);
  const { base, subindice } = definicion.simbolo;
  const principal = mathml('msub', undefined, mathml('mi', base), cursiva(subindice));
  const math = mathml('math', undefined, mathml('mrow', undefined, principal));
  math.setAttribute('aria-label', id);
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** K, el coeficiente de seguridad del gálibo límite de implantación de obstáculos. */
export function simboloK(): HTMLElement {
  const math = mathml('math', undefined, mathml('mi', 'K'));
  math.setAttribute('aria-label', 'K');
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** k', el coeficiente de seguridad del gálibo del pantógrafo: una k con una prima. */
export function simboloKPantografo(): HTMLElement {
  const math = mathml('math', undefined, mathml('msup', undefined, mathml('mi', 'k'), mathml('mo', '′')));
  math.setAttribute('aria-label', "k'");
  return el('span', { class: 'simbolo-parametro' }, math);
}
