// Symbol of a parameter in mathematical notation (MathML, which WebView2 draws without libraries): the base, its subscript in italics, as in
// T_osc(α).
import { definicionDe } from '../../core/parametrosVia/catalogo';
import { el } from '../dom';

const NS = 'http://www.w3.org/1998/Math/MathML';

function mathml(etiqueta: string, texto?: string, ...hijos: Element[]): Element {
  const nodo = document.createElementNS(NS, etiqueta);
  if (texto !== undefined) nodo.textContent = texto;
  nodo.append(...hijos);
  return nodo;
}

/** Italic text: a multi-letter <mi> comes out upright, so <mtext> with explicit italics is used. */
function cursiva(texto: string): Element {
  const nodo = mathml('mtext', texto);
  nodo.setAttribute('class', 'cursiva');
  return nodo;
}

/** A symbol with an italic subscript (`D₀`, `h_CR`); without a subscript, only the base. `etiqueta` is what a screen reader reads. */
export function simboloMath(base: string, subindice: string, etiqueta: string): HTMLElement {
  const principal = subindice === '' ? mathml('mi', base) : mathml('msub', undefined, mathml('mi', base), cursiva(subindice));
  const math = mathml('math', undefined, mathml('mrow', undefined, principal));
  math.setAttribute('aria-label', etiqueta);
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** The symbol of the parameter; if it is not in the catalogue, its identifier as it is. */
export function simboloDe(id: string): HTMLElement {
  const definicion = definicionDe(id);
  if (!definicion) return el('span', {}, id);
  return simboloMath(definicion.simbolo.base, definicion.simbolo.subindice, id);
}

/** K, the safety factor of the limit installation gauge of obstacles. */
export function simboloK(): HTMLElement {
  const math = mathml('math', undefined, mathml('mi', 'K'));
  math.setAttribute('aria-label', 'K');
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** k', the safety factor of the pantograph gauge: a k with a prime. */
export function simboloKPantografo(): HTMLElement {
  const math = mathml('math', undefined, mathml('msup', undefined, mathml('mi', 'k'), mathml('mo', '′')));
  math.setAttribute('aria-label', "k'");
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** S_l = [l − l_nom]₍>0₎ / 2: the lateral projection due to track gauge widening, which has the same formula in all gauges. */
export function formulaSobreancho(): HTMLElement {
  const subindice = (base: string, indice: string) => mathml('msub', undefined, mathml('mi', base), cursiva(indice));
  const diferencia = mathml('mrow', undefined, mathml('mo', '['), mathml('mi', 'l'), mathml('mo', '−'), subindice('l', 'nom'), mathml('mo', ']'));
  const positiva = mathml('msub', undefined, diferencia, mathml('mrow', undefined, mathml('mo', '>'), mathml('mn', '0')));
  const cociente = mathml('mfrac', undefined, positiva, mathml('mn', '2'));
  const math = mathml('math', undefined, mathml('mrow', undefined, subindice('S', 'l'), mathml('mo', '='), cociente));
  math.setAttribute('displaystyle', 'true');
  math.setAttribute('aria-label', 'S_l = [l − l_nom]>0 / 2');
  return el('span', { class: 'simbolo-parametro' }, math);
}
