// Dibujo de un gálibo en SVG (SPEC.md, sección 6). No es interactivo: se vuelve a dibujar entero con cada
// cambio. La geometría (el contorno completo y los límites de la vista) viene del núcleo; aquí solo se traduce a
// elementos. El rango es fijo (`RANGO`: 2 m a cada lado del eje y de 0 a 5 m de alto). Las coordenadas del SVG son
// metros, con el eje vertical invertido (y = -h), y el grosor de las líneas no depende de la escala
// (`vector-effect`, en la hoja de estilos).
import { contornoCompleto, marcas, RANGO } from '../../core/galibos/geometria';
import type { PuntoGalibo } from '../../core/galibos/modelo';
import { nombresDePuntos } from '../../core/galibos/reglas';

const SVG = 'http://www.w3.org/2000/svg';

/** Textos del dibujo, ya en el idioma actual. */
export interface EtiquetasDibujo {
  titulo: string;
  ejeB: string;
  ejeH: string;
}

type Atributos = Record<string, string | number>;

function nodo<K extends keyof SVGElementTagNameMap>(etiqueta: K, atributos: Atributos = {}, texto?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) e.setAttribute(nombre, typeof valor === 'number' ? String(Math.round(valor * 1e4) / 1e4) : valor);
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const linea = (x1: number, y1: number, x2: number, y2: number, clase: string) => nodo('line', { x1, y1, x2, y2, class: clase });

/** Los puntos como lista `x,y` de un polígono, con el eje vertical invertido. */
const lista = (puntos: readonly { x: number; h: number }[]) => puntos.map((p) => `${Math.round(p.x * 1e4) / 1e4},${Math.round(-p.h * 1e4) / 1e4}`).join(' ');

/** Número de una marca de la cuadrícula: sin decimales si es entera (0, 1, 2) y con uno si no (0.5). */
const marca = (valor: number) => (Number.isInteger(valor) ? String(valor) : valor.toFixed(1));

/**
 * El gálibo completo (la mitad guardada y su simétrica, unidas siguiendo los puntos en el orden de la tabla) sobre
 * una cuadrícula cada 0,5 m, con el eje de vía, el plano de rodadura (h = 0) y los puntos numerados como en la
 * tabla. `seleccionado` es el punto de la tabla en el que está la persona; los puntos con nombre (P, PT, que dan
 * las reglas de `reglas.ts`) se rotulan.
 */
export function dibujarGalibo(puntos: readonly PuntoGalibo[], seleccionado: number | null, etiquetas: EtiquetasDibujo): SVGSVGElement {
  const { semiancho, alto } = RANGO;
  const margenX = 0.4;
  const arriba = alto + 0.25;
  const abajo = 0.4;
  const svg = nodo('svg', {
    viewBox: `${-semiancho - margenX} ${-arriba} ${2 * (semiancho + margenX)} ${arriba + abajo}`,
    class: 'dibujo-galibo',
    role: 'img',
    'aria-label': etiquetas.titulo,
  });

  const verticales = marcas(semiancho, 0.5);
  const horizontales = marcas(alto, 0.5);
  const rejilla = nodo('g', { class: 'rejilla' });
  for (const b of verticales) for (const x of b === 0 ? [0] : [-b, b]) rejilla.append(linea(x, 0, x, -alto, 'linea-rejilla'));
  for (const h of horizontales) rejilla.append(linea(-semiancho, -h, semiancho, -h, 'linea-rejilla'));
  svg.append(rejilla);

  const numeros = nodo('g', { class: 'numeros' });
  for (const b of verticales.filter((v) => Number.isInteger(v))) for (const x of b === 0 ? [0] : [-b, b]) numeros.append(nodo('text', { x, y: 0.2, 'text-anchor': 'middle', class: 'numero' }, marca(b)));
  for (const h of horizontales.filter((v) => Number.isInteger(v) && v > 0)) numeros.append(nodo('text', { x: -semiancho - 0.06, y: -h + 0.04, 'text-anchor': 'end', class: 'numero' }, marca(h)));
  numeros.append(nodo('text', { x: semiancho, y: 0.36, 'text-anchor': 'end', class: 'titulo-eje' }, etiquetas.ejeB));
  numeros.append(nodo('text', { x: -semiancho - 0.06, y: -alto - 0.08, 'text-anchor': 'end', class: 'titulo-eje' }, etiquetas.ejeH));
  svg.append(numeros);

  svg.append(linea(0, 0, 0, -alto, 'eje-via'), linea(-semiancho, 0, semiancho, 0, 'plano-rodadura'));

  if (puntos.length > 0) {
    const contorno = contornoCompleto(puntos);
    svg.append(nodo('polygon', { points: lista(contorno), class: 'relleno-galibo' }), nodo('polyline', { points: lista(contorno), class: 'contorno-galibo' }));
  }

  const marcados = nodo('g', { class: 'puntos' });
  const nombres = nombresDePuntos(puntos);
  puntos.forEach((p, k) => {
    const nombre = (nombres[k] ?? []).join('/');
    const nombrado = nombre !== '';
    for (const x of p.b === 0 ? [0] : [-p.b, p.b]) {
      marcados.append(nodo('circle', { cx: x, cy: -p.h, r: nombrado ? 0.04 : 0.025, class: nombrado ? 'punto punto-nombrado' : 'punto' }));
      if (k === seleccionado) marcados.append(nodo('circle', { cx: x, cy: -p.h, r: 0.075, class: 'punto-seleccionado' }));
    }
    // En la mitad derecha, el número de la fila de la tabla y, si lo tiene, el nombre del punto.
    marcados.append(nodo('text', { x: p.b + 0.06, y: -p.h - 0.05, class: k === seleccionado ? 'indice indice-seleccionado' : 'indice' }, String(k + 1)));
    if (nombrado) marcados.append(nodo('text', { x: p.b + 0.06, y: -p.h + 0.15, class: 'nombre-punto-dibujo' }, nombre));
  });
  svg.append(marcados);
  return svg;
}
