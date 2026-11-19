// Símbolo de un parámetro en notación matemática (MathML, que WebView2 dibuja sin librerías): la base,
// su subíndice en cursiva y, si lo hay, el añadido detrás, como en T_osc(α); debajo, la nota que
// distingue dos parámetros con el mismo símbolo («solidario», «no solidario»).
import { definicionDe } from '../../core/parametrosVia/catalogo';
import { el } from '../dom';
import { t } from '../i18n/i18n';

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
  const { base, subindice, sufijo, nota } = definicion.simbolo;
  const principal = mathml('msub', undefined, mathml('mi', base), cursiva(subindice));
  const math = mathml('math', undefined, mathml('mrow', undefined, principal, ...(sufijo ? [mathml('mtext', sufijo)] : [])));
  math.setAttribute('aria-label', id);
  return el('span', { class: 'simbolo-parametro' }, math, nota && el('span', { class: 'nota-simbolo' }, t(`parametrosVia.notas.${nota}`)));
}
