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

/** Un símbolo con subíndice en cursiva (`D₀`, `h_CR`); sin subíndice, solo la base. `etiqueta` es lo que lee un lector de pantalla. */
export function simboloMath(base: string, subindice: string, etiqueta: string): HTMLElement {
  const principal = subindice === '' ? mathml('mi', base) : mathml('msub', undefined, mathml('mi', base), cursiva(subindice));
  const math = mathml('math', undefined, mathml('mrow', undefined, principal));
  math.setAttribute('aria-label', etiqueta);
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** El símbolo del parámetro; si no está en el catálogo, su identificador tal cual. */
export function simboloDe(id: string): HTMLElement {
  const definicion = definicionDe(id);
  if (!definicion) return el('span', {}, id);
  return simboloMath(definicion.simbolo.base, definicion.simbolo.subindice, id);
}

/** K, el factor de seguridad del gálibo límite de implantación de obstáculos. */
export function simboloK(): HTMLElement {
  const math = mathml('math', undefined, mathml('mi', 'K'));
  math.setAttribute('aria-label', 'K');
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** k', el factor de seguridad del gálibo del pantógrafo: una k con una prima. */
export function simboloKPantografo(): HTMLElement {
  const math = mathml('math', undefined, mathml('msup', undefined, mathml('mi', 'k'), mathml('mo', '′')));
  math.setAttribute('aria-label', "k'");
  return el('span', { class: 'simbolo-parametro' }, math);
}

/** S_l = [l − l_nom]₍>0₎ / 2: el saliente lateral por sobreancho de vía, que tiene la misma fórmula en todos los gálibos. */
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
