// Dibujo del gálibo de infraestructura en SVG: la cuadrícula del dibujo de gálibos, más grande (de -2,5 a 2,5 m a cada lado del eje y de
// 0 a 6 m de alto), con los contornos de los dos gálibos de referencia elegidos (partes altas y partes bajas) y los lados de la curva.
// Más adelante llevará también los contornos de implantación que salgan del cálculo. No se edita: se vuelve a dibujar entero con cada
// cambio. Las coordenadas del SVG son metros, con el eje vertical invertido (y = -h).
import type { RangoDibujo } from '../../core/galibos/geometria';
import { ALTURA_DE_SEPARACION } from '../../core/galibos/rangos';
import type { Vista } from '../../core/galibos/vista';
import type { LadoInterior } from '../../core/infraestructura/entrada';
import { lienzoConRejilla, lista, nodo, type EtiquetasDibujo } from '../galibos/dibujo';

/** Lo que abarca el dibujo de infraestructura: 2,5 m a cada lado del eje de vía y 6 m de alto. */
export const RANGO_INFRAESTRUCTURA: RangoDibujo = { semiancho: 2.5, alto: 6 };

/** Un contorno a dibujar: sus puntos (el contorno completo, con su simétrico) y la clase de estilo. */
export interface ContornoDibujo {
  puntos: readonly { x: number; h: number }[];
  /** `galibo`: el estilo del dibujo de gálibos (partes altas); `bajas`: el de partes bajas. */
  clase: 'galibo' | 'bajas';
}

export interface EtiquetasInfraestructura extends EtiquetasDibujo {
  interior: string;
  exterior: string;
}

/**
 * Los contornos sobre la cuadrícula. `interior` es el lado del eje en el que queda el interior de la curva (null en una recta), que se
 * rotula arriba junto con el exterior.
 */
export function dibujarInfraestructura(contornos: readonly ContornoDibujo[], interior: LadoInterior | null, vista: Vista, etiquetas: EtiquetasInfraestructura): SVGSVGElement {
  const svg = lienzoConRejilla(vista, RANGO_INFRAESTRUCTURA, ALTURA_DE_SEPARACION, etiquetas);
  for (const { puntos, clase } of contornos) {
    if (puntos.length === 0) continue;
    svg.append(nodo('polygon', { points: lista(puntos), class: `relleno-${clase}` }), nodo('polyline', { points: lista(puntos), class: `contorno-${clase}` }));
  }
  if (interior !== null) {
    const { semiancho, alto } = RANGO_INFRAESTRUCTURA;
    const rotulo = (lado: LadoInterior, texto: string) => nodo('text', { x: lado === 'derecha' ? semiancho : -semiancho, y: -alto, class: `lado-curva lado-${lado}` }, texto);
    svg.append(rotulo(interior, etiquetas.interior), rotulo(interior === 'derecha' ? 'izquierda' : 'derecha', etiquetas.exterior));
  }
  return svg;
}
