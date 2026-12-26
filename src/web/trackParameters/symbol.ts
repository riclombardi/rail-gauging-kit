// Symbol of a parameter in mathematical notation (MathML, which WebView2 draws without libraries): the base, its subscript in italics, as in
// T_osc(α).
import { definitionOf } from '../../core/trackParameters/catalog';
import { el } from '../dom';

const NS = 'http://www.w3.org/1998/Math/MathML';

function mathml(label: string, text?: string, ...children: Element[]): Element {
  const node = document.createElementNS(NS, label);
  if (text !== undefined) node.textContent = text;
  node.append(...children);
  return node;
}

/** Italic text: a multi-letter <mi> comes out upright, so <mtext> with explicit italics is used. */
function italic(text: string): Element {
  const node = mathml('mtext', text);
  node.setAttribute('class', 'italic');
  return node;
}

/** A symbol with an italic subscript (`D₀`, `h_CR`); without a subscript, only the base. `label` is what a screen reader reads. */
export function mathSymbol(base: string, subscript: string, label: string): HTMLElement {
  const main = subscript === '' ? mathml('mi', base) : mathml('msub', undefined, mathml('mi', base), italic(subscript));
  const math = mathml('math', undefined, mathml('mrow', undefined, main));
  math.setAttribute('aria-label', label);
  return el('span', { class: 'parameter-symbol' }, math);
}

/** The same with a prime (`s′₀`), with which the standard tells the values of the pantograph gauge. */
export function primedSymbol(base: string, subscript: string, label: string): HTMLElement {
  const math = mathml('math', undefined, mathml('msubsup', undefined, mathml('mi', base), italic(subscript), mathml('mo', '′')));
  math.setAttribute('aria-label', `${label}'`);
  return el('span', { class: 'parameter-symbol' }, math);
}

/** The symbol of the parameter; if it is not in the catalogue, its identifier as it is. */
export function symbolOf(id: string): HTMLElement {
  const definition = definitionOf(id);
  if (!definition) return el('span', {}, id);
  return mathSymbol(definition.symbol.base, definition.symbol.subscript, id);
}

/** K, the safety factor of the limit installation gauge of obstacles. */
export function kSymbol(): HTMLElement {
  const math = mathml('math', undefined, mathml('mi', 'K'));
  math.setAttribute('aria-label', 'K');
  return el('span', { class: 'parameter-symbol' }, math);
}

/** k', the safety factor of the pantograph gauge: a k with a prime. */
export function pantographKSymbol(): HTMLElement {
  const math = mathml('math', undefined, mathml('msup', undefined, mathml('mi', 'k'), mathml('mo', '′')));
  math.setAttribute('aria-label', "k'");
  return el('span', { class: 'parameter-symbol' }, math);
}

/** S_l = [l − l_nom]₍>0₎ / 2: the lateral projection due to track gauge widening, which has the same formula in all gauges; primed (S'_l), that of the pantograph. */
export function trackGaugeWideningFormula(primed = false): HTMLElement {
  const subscript = (base: string, index: string) => mathml('msub', undefined, mathml('mi', base), italic(index));
  const projection = primed ? mathml('msubsup', undefined, mathml('mi', 'S'), italic('l'), mathml('mo', '′')) : subscript('S', 'l');
  const difference = mathml('mrow', undefined, mathml('mo', '['), mathml('mi', 'l'), mathml('mo', '−'), subscript('l', 'nom'), mathml('mo', ']'));
  const positive = mathml('msub', undefined, difference, mathml('mrow', undefined, mathml('mo', '>'), mathml('mn', '0')));
  const quotient = mathml('mfrac', undefined, positive, mathml('mn', '2'));
  const math = mathml('math', undefined, mathml('mrow', undefined, projection, mathml('mo', '='), quotient));
  math.setAttribute('displaystyle', 'true');
  math.setAttribute('aria-label', `S_l${primed ? "'" : ''} = [l − l_nom]>0 / 2`);
  return el('span', { class: 'parameter-symbol' }, math);
}
