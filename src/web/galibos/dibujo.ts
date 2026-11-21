// Dibujo de un gálibo en SVG (SPEC.md, sección 6). No se edita: se vuelve a dibujar entero con cada cambio. La
// geometría (el contorno completo, el rango y la vista) viene del núcleo; aquí solo se traduce a elementos. Las
// coordenadas del SVG son metros, con el eje vertical invertido (y = -h).
//
// El zoom cambia el `viewBox`, y con él la escala. Lo que debe verse siempre del mismo tamaño (el grosor de las
// líneas, los números, las letras y los puntos) no se dimensiona en metros: las líneas llevan `vector-effect`, y lo
// demás se da en píxeles de pantalla en la hoja de estilos, multiplicando por `--u` (metros por píxel), que el
// editor actualiza al cambiar la vista (`metrosPorPixel`). Los desplazamientos de las etiquetas respecto a su punto
// también van en píxeles (`transform`), para que no se alejen del punto al ampliar.
import { alturaMarcada, contornoCompleto, marcas, type RangoDibujo } from '../../core/galibos/geometria';
import type { PuntoGalibo, TipoGalibo } from '../../core/galibos/modelo';
import { nombresDePuntos, puntosCompletos } from '../../core/galibos/reglas';
import { viewBoxDe, type Vista } from '../../core/galibos/vista';

const SVG = 'http://www.w3.org/2000/svg';

/** Textos del dibujo, ya en el idioma actual. */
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

/** Los puntos como lista `x,y` de un polígono, con el eje vertical invertido. */
export const lista = (puntos: readonly { x: number; h: number }[]) => puntos.map((p) => `${Math.round(p.x * 1e4) / 1e4},${Math.round(-p.h * 1e4) / 1e4}`).join(' ');

/** Número de una marca de la cuadrícula: sin decimales si es entera (0, 1, 2) y con uno si no (0.5). */
const marca = (valor: number) => (Number.isInteger(valor) ? String(valor) : valor.toFixed(1));

/**
 * El lienzo de un dibujo de gálibos, sin ningún contorno: la cuadrícula cada 0,5 m con sus números, el eje de vía, los títulos de los
 * ejes y, si se da, una altura marcada (h = 0,4 m, la que separa las partes bajas de las altas). `rango` es lo que abarca el dibujo y
 * `vista` la parte que se ve (el zoom). Lo comparten el dibujo de un gálibo y el de infraestructura, que le añaden sus contornos.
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

  // El eje horizontal (h = 0) es una línea más de la cuadrícula. El eje de vía va discontinuo, y la altura que separa las partes bajas
  // de las altas, marcada y rotulada, si se da.
  svg.append(linea(0, 0, 0, -alto, 'eje-via'));
  if (marcada !== null) {
    svg.append(linea(-semiancho, -marcada, semiancho, -marcada, 'altura-marcada'), nodo('text', { x: semiancho, y: -marcada, class: 'titulo-altura' }, marca(marcada)));
  }
  return svg;
}

/**
 * El gálibo completo (la mitad guardada y su simétrica, unidas siguiendo los puntos en el orden de la tabla) sobre una cuadrícula cada
 * 0,5 m, con el eje de vía, la altura marcada (h = 0,4, en las partes altas y bajas) y los puntos numerados como en la tabla.
 * `seleccionado` es el punto de la tabla en el que está la persona; los puntos con nombre (P, PT, que dan las reglas de `reglas.ts`) se rotulan.
 */
export function dibujarGalibo(puntos: readonly PuntoGalibo[], tipo: TipoGalibo, seleccionado: number | null, vista: Vista, rango: RangoDibujo, etiquetas: EtiquetasDibujo): SVGSVGElement {
  const svg = lienzoConRejilla(vista, rango, alturaMarcada(tipo), etiquetas);

  if (puntos.length > 0) {
    const contorno = contornoCompleto(puntos, tipo);
    svg.append(nodo('polygon', { points: lista(contorno), class: 'relleno-galibo' }), nodo('polyline', { points: lista(contorno), class: 'contorno-galibo' }));
  }

  // Todos los puntos son círculos huecos del mismo tamaño, tengan nombre o no. A la derecha de cada uno, su número en
  // la tabla y, si lo tiene, su nombre entre paréntesis (`7 (PT)`), con el mismo color y grosor. Si hay punto del eje,
  // es el último.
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
