// Dibujo del gálibo de infraestructura en SVG: la cuadrícula del dibujo de gálibos, más grande (de -2,5 a 2,5 m a cada lado del eje y de
// 0 a 6 m de alto), con los contornos de los dos gálibos de referencia elegidos (partes altas y partes bajas) y los lados de la curva.
// Más adelante llevará también los contornos de implantación que salgan del cálculo. No se edita: se vuelve a dibujar entero con cada
// cambio. Las coordenadas del SVG son metros, con el eje vertical invertido (y = -h).
import type { RangoDibujo } from '../../core/galibos/geometria';
import { ALTURA_DE_SEPARACION } from '../../core/galibos/rangos';
import type { Vista } from '../../core/galibos/vista';
import type { LadoInterior } from '../../core/infraestructura/entrada';
import type { VerticeImplantacion } from '../../core/infraestructura/implantacion';
import { lienzoConRejilla, lista, nodo, type EtiquetasDibujo } from '../galibos/dibujo';
import { carrilesDeAyuda, type Trazo } from './carriles';

/** Lo que abarca el dibujo de infraestructura: 2,5 m a cada lado del eje de vía y 6 m de alto. */
export const RANGO_INFRAESTRUCTURA: RangoDibujo = { semiancho: 2.5, alto: 6 };

/** Un contorno a dibujar: sus puntos (el contorno completo, con su simétrico) y la clase de estilo. */
export interface ContornoDibujo {
  puntos: readonly { x: number; h: number }[];
  /** `galibo` y `bajas`: los contornos de referencia de partes altas y bajas; `implantacion-galibo` e `implantacion-bajas`: los de implantación que salen de ellos. */
  clase: 'galibo' | 'bajas' | 'implantacion-galibo' | 'implantacion-bajas';
  /** En un contorno de implantación, sus vértices con los del contorno de referencia: sobre ellos se pasa el ratón para ver sus coordenadas. */
  vertices?: readonly VerticeImplantacion[];
  /** El nombre del gálibo del que sale el contorno de implantación. */
  galibo?: string;
}

export interface EtiquetasInfraestructura extends EtiquetasDibujo {
  interior: string;
  exterior: string;
}

/**
 * Los contornos sobre la cuadrícula. `interior` es el lado del eje en el que queda el interior de la curva (null en una recta), que se
 * rotula arriba junto con el exterior.
 */
/**
 * Los vértices de un contorno de implantación y los de referencia de los que salen, como puntos sobre los que pasar el ratón. Cada
 * pareja es un grupo con su número (`data-vertice`), el mismo en los dos puntos, para resaltarlos juntos y dar sus coordenadas. Su
 * contenido (`data-ref-*`, `data-imp-*`) son los metros, con toda la precisión. El detalle de un vértice no está aquí: sale de su `VerticeImplantacion`.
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

/** El trazo de un carril como camino de SVG: una recta o una curva de Bézier cúbica, con el eje vertical invertido (y = −h). */
function caminoDe(trazo: Trazo): string {
  const [inicio, ...resto] = trazo;
  const p = (q: { x: number; h: number }) => `${Math.round(q.x * 1e4) / 1e4},${Math.round(-q.h * 1e4) / 1e4}`;
  return `M${p(inicio!)} ${resto.length === 1 ? 'L' : 'C'}${resto.map(p).join(' ')}`;
}

/** Los dos carriles de ayuda, al fondo: detrás de los contornos, pero sobre la cuadrícula. */
function carrilesDeFondo(interior: LadoInterior | null): SVGGElement {
  const { izquierdo, derecho } = carrilesDeAyuda(interior);
  const grupo = nodo('g', { class: 'carriles-ayuda', 'aria-hidden': 'true' });
  grupo.append(nodo('path', { d: caminoDe(izquierdo), class: 'carril-ayuda' }), nodo('path', { d: caminoDe(derecho), class: 'carril-ayuda' }));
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
