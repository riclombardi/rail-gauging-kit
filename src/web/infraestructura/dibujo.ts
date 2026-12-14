// Drawing of the infrastructure gauge in SVG: the grid of the gauge drawing, larger (from -2,5 to 2,5 m on each side of the axis and from 0 to 6 m
// high), with the contours of the two chosen reference gauges (upper parts and lower parts) and the sides of the curve. Later it will also carry the
// installation contours that come out of the calculation. It is not edited: it is redrawn whole on every change. The SVG coordinates are metres, with
// the vertical axis inverted (y = -h).
import type { RangoDibujo } from '../../core/galibos/geometria';
import { ALTURA_DE_SEPARACION } from '../../core/galibos/rangos';
import type { Vista } from '../../core/galibos/vista';
import type { LadoInterior } from '../../core/infraestructura/entrada';
import type { VerticeImplantacion } from '../../core/infraestructura/implantacion';
import { lienzoConRejilla, lista, nodo, type EtiquetasDibujo } from '../galibos/dibujo';
import { carrilesDeAyuda, type Segmento } from './carriles';

/** What the infrastructure drawing covers: 2,5 m on each side of the track axis and 6 m high. */
export const RANGO_INFRAESTRUCTURA: RangoDibujo = { semiancho: 2.5, alto: 6 };

/** A contour to draw: its points (the complete contour, with its mirror image) and the style class. */
export interface ContornoDibujo {
  puntos: readonly { x: number; h: number }[];
  /** `galibo` and `bajas`: the reference contours of upper and lower parts; `implantacion-galibo` and `implantacion-bajas`: the installation ones that come from them. */
  clase: 'galibo' | 'bajas' | 'implantacion-galibo' | 'implantacion-bajas';
  /** In an installation contour, its vertices with those of the reference contour: the mouse is moved over them to see their coordinates. */
  vertices?: readonly VerticeImplantacion[];
  /** The name of the gauge the installation contour comes from. */
  galibo?: string;
}

export interface EtiquetasInfraestructura extends EtiquetasDibujo {
  interior: string;
  exterior: string;
}

/**
 * The contours over the grid. `interior` is the side of the axis on which the inside of the curve lies (null on a straight), which is labelled at the
 * top together with the outside.
 */
/**
 * The vertices of an installation contour and the reference ones they come from, as points to move the mouse over. Each pair is a group with its
 * number (`data-vertice`), the same on both points, to highlight them together and give their coordinates. Its content (`data-ref-*`, `data-imp-*`)
 * is the metres, with full precision. The detail of a vertex is not here: it comes from its `VerticeImplantacion`.
 */
function verticesActivos(vertices: readonly VerticeImplantacion[], contorno: string, clase: ContornoDibujo['clase']): SVGGElement {
  const grupo = nodo('g', { class: `vertices vertices-${clase}` });
  vertices.forEach(({ referencia, implantacion }, k) => {
    if (!Number.isFinite(implantacion.x) || !Number.isFinite(implantacion.h)) return;
    const celda = nodo('g', {
      class: 'vertice-infra',
      'data-vertice': `${contorno}-${k}`,
      'data-ref-b': String(Math.abs(referencia.x)),
      'data-ref-h': String(referencia.h),
      'data-imp-b': String(Math.abs(implantacion.x)),
      'data-imp-h': String(implantacion.h),
      'data-lado': referencia.x === 0 ? '' : referencia.x > 0 ? 'derecha' : 'izquierda',
    });
    celda.append(
      nodo('line', { x1: referencia.x, y1: -referencia.h, x2: implantacion.x, y2: -implantacion.h, class: 'desplazamiento' }),
      nodo('circle', { cx: referencia.x, cy: -referencia.h, class: 'vertice-referencia' }),
      nodo('circle', { cx: implantacion.x, cy: -implantacion.h, class: 'vertice-implantacion' }),
    );
    grupo.append(celda);
  });
  return grupo;
}

/** The helper rails with their sleepers, at the back: behind the contours, but over the grid. */
function carrilesDeFondo(interior: LadoInterior | null): SVGGElement {
  const { carriles, traviesas } = carrilesDeAyuda(interior);
  const grupo = nodo('g', { class: 'carriles-ayuda', 'aria-hidden': 'true' });
  const trazo = ({ desde, hasta, grosor, opacidad }: Segmento, clase: string) =>
    nodo('line', { x1: desde.x, y1: -desde.h, x2: hasta.x, y2: -hasta.h, class: clase, 'stroke-width': grosor, opacity: opacidad });
  grupo.append(...traviesas.map((s) => trazo(s, 'traviesa-ayuda')), ...carriles.map((s) => trazo(s, 'carril-ayuda')));
  return grupo;
}

export function dibujarInfraestructura(contornos: readonly ContornoDibujo[], interior: LadoInterior | null, vista: Vista, etiquetas: EtiquetasInfraestructura): SVGSVGElement {
  const svg = lienzoConRejilla(vista, RANGO_INFRAESTRUCTURA, ALTURA_DE_SEPARACION, etiquetas);
  svg.append(carrilesDeFondo(interior));
  for (const { puntos, clase } of contornos) {
    if (puntos.length === 0) continue;
    svg.append(nodo('polygon', { points: lista(puntos), class: `relleno-${clase}` }), nodo('polyline', { points: lista(puntos), class: `contorno-${clase}` }));
  }
  contornos.forEach(({ clase, vertices }, c) => {
    if (vertices) svg.append(verticesActivos(vertices, `${c}`, clase));
  });
  if (interior !== null) {
    const { semiancho, alto } = RANGO_INFRAESTRUCTURA;
    const rotulo = (lado: LadoInterior, texto: string) => nodo('text', { x: lado === 'derecha' ? semiancho : -semiancho, y: -alto, class: `lado-curva lado-${lado}` }, texto);
    svg.append(rotulo(interior, etiquetas.interior), rotulo(interior === 'derecha' ? 'izquierda' : 'derecha', etiquetas.exterior));
  }
  return svg;
}
