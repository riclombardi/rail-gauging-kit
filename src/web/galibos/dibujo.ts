// Drawing of a gauge in SVG (SPEC.md, section 6). It is not edited: it is redrawn whole on every change. The geometry (the complete contour, the
// range and the view) comes from the core; here it is only translated into elements. The SVG coordinates are metres, with the vertical axis inverted
// (y = -h).
//
// The zoom changes the `viewBox`, and with it the scale. What must always be seen at the same size (the line thickness, the numbers, the letters and
// the points) is not sized in metres: lines carry `vector-effect`, and everything else is given in screen pixels in the stylesheet, multiplying by
// `--u` (metres per pixel), which the editor updates when the view changes (`metrosPorPixel`). The offsets of the labels with respect to their point
// are also in pixels (`transform`), so that they do not move away from the point when zooming in.
import { alturaMarcada, contornoCompleto, marcas, type RangoDibujo } from '../../core/galibos/geometria';
import type { PuntoGalibo, TipoGalibo } from '../../core/galibos/modelo';
import { nombresDePuntos, puntosCompletos } from '../../core/galibos/reglas';
import { viewBoxDe, type Vista } from '../../core/galibos/vista';

const SVG = 'http://www.w3.org/2000/svg';

/** Texts of the drawing, already in the current language. */
export interface EtiquetasDibujo {
  titulo: string;
  ejeB: string;
  ejeH: string;
}

type Atributos = Record<string, string | number>;

export function nodo<K extends keyof SVGElementTagNameMap>(etiqueta: K, atributos: Atributos = {}, texto?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) e.setAttribute(nombre, typeof valor === 'number' ? String(Math.round(valor * 1e4) / 1e4) : valor);
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const linea = (x1: number, y1: number, x2: number, y2: number, clase: string) => nodo('line', { x1, y1, x2, y2, class: clase });

/** The points as an `x,y` list of a polygon, with the vertical axis inverted. */
export const lista = (puntos: readonly { x: number; h: number }[]) => puntos.map((p) => `${Math.round(p.x * 1e4) / 1e4},${Math.round(-p.h * 1e4) / 1e4}`).join(' ');

/** Number of a grid mark: without decimals if it is a whole number (0, 1, 2) and with one if not (0.5). */
const marca = (valor: number) => (Number.isInteger(valor) ? String(valor) : valor.toFixed(1));

/**
 * The canvas of a gauge drawing, without any contour: the grid every 0,5 m with its numbers, the track axis, the axis titles and, if given, a marked
 * height (h = 0,4 m, the one that separates the lower parts from the upper ones). `rango` is what the drawing covers and `vista` the part that is
 * seen (the zoom). It is shared by the gauge drawing and the infrastructure one, which add their contours to it.
 */
export function lienzoConRejilla(vista: Vista, rango: RangoDibujo, marcada: number | null, etiquetas: EtiquetasDibujo): SVGSVGElement {
  const { semiancho, alto } = rango;
  const svg = nodo('svg', { viewBox: viewBoxDe(vista), class: 'dibujo-galibo', role: 'img', 'aria-label': etiquetas.titulo });

  const verticales = marcas(semiancho, 0.5);
  const horizontales = marcas(alto, 0.5);
  const rejilla = nodo('g', { class: 'rejilla' });
  for (const b of verticales) for (const x of b === 0 ? [0] : [-b, b]) rejilla.append(linea(x, 0, x, -alto, 'linea-rejilla'));
  for (const h of horizontales) rejilla.append(linea(-semiancho, -h, semiancho, -h, 'linea-rejilla'));
  svg.append(rejilla);

  const numeros = nodo('g', { class: 'numeros' });
  for (const b of verticales.filter((v) => Number.isInteger(v))) for (const x of b === 0 ? [0] : [-b, b]) numeros.append(nodo('text', { x, y: 0, class: 'numero numero-b' }, marca(b)));
  for (const h of horizontales.filter((v) => Number.isInteger(v) && v > 0)) numeros.append(nodo('text', { x: -semiancho, y: -h, class: 'numero numero-h' }, marca(h)));
  numeros.append(nodo('text', { x: semiancho, y: 0, class: 'titulo-eje titulo-eje-b' }, etiquetas.ejeB));
  numeros.append(nodo('text', { x: -semiancho, y: -alto, class: 'titulo-eje titulo-eje-h' }, etiquetas.ejeH));
  svg.append(numeros);

  // The horizontal axis (h = 0) is one more grid line. The track axis is dashed, and the height that separates the lower parts from the upper ones,
  // marked and labelled, if given.
  svg.append(linea(0, 0, 0, -alto, 'eje-via'));
  if (marcada !== null) {
    svg.append(linea(-semiancho, -marcada, semiancho, -marcada, 'altura-marcada'), nodo('text', { x: semiancho, y: -marcada, class: 'titulo-altura' }, marca(marcada)));
  }
  return svg;
}

/**
 * The complete gauge (the stored half and its mirror image, joined following the points in table order) over a grid every 0,5 m, with the track axis,
 * the marked height (h = 0,4, in the upper and lower parts) and the points numbered as in the table. `seleccionado` is the point of the table the
 * person is on; the named points (P, PT, given by the rules of `reglas.ts`) are labelled.
 */
export function dibujarGalibo(puntos: readonly PuntoGalibo[], tipo: TipoGalibo, seleccionado: number | null, vista: Vista, rango: RangoDibujo, etiquetas: EtiquetasDibujo): SVGSVGElement {
  const svg = lienzoConRejilla(vista, rango, alturaMarcada(tipo), etiquetas);

  if (puntos.length > 0) {
    const contorno = contornoCompleto(puntos, tipo);
    svg.append(nodo('polygon', { points: lista(contorno), class: 'relleno-galibo' }), nodo('polyline', { points: lista(contorno), class: 'contorno-galibo' }));
  }

  // All the points are hollow circles of the same size, named or not. To the right of each one, its number in the table and, if it has one, its name
  // in parentheses (`7 (PT)`), with the same colour and weight. If there is an axis point, it is the last one.
  const marcados = nodo('g', { class: 'puntos' });
  const nombres = nombresDePuntos(puntos, tipo);
  puntosCompletos(puntos, tipo).forEach((p, k) => {
    const nombre = (nombres[k] ?? []).join('/');
    for (const x of p.b === 0 ? [0] : [-p.b, p.b]) {
      marcados.append(nodo('circle', { cx: x, cy: -p.h, r: 0.03, class: 'punto' }));
      if (k === seleccionado) marcados.append(nodo('circle', { cx: x, cy: -p.h, r: 0.07, class: 'punto-seleccionado' }));
    }
    marcados.append(nodo('text', { x: p.b, y: -p.h, class: k === seleccionado ? 'indice indice-seleccionado' : 'indice' }, nombre === '' ? String(k + 1) : `${k + 1} (${nombre})`));
  });
  svg.append(marcados);
  return svg;
}
