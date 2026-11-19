// La vista del dibujo de un gálibo y su zoom, como funciones puras (CLAUDE.md, regla 1): qué parte del dibujo se
// ve, cómo se amplía alrededor de un punto y cómo se desplaza. El SVG (src/web/galibos/) solo aplica el resultado
// a su `viewBox`. Todo en las coordenadas del dibujo: metros, con el eje vertical invertido (y = -h).
import { RANGO } from './geometria';

/** La parte del dibujo que se ve: su esquina superior izquierda y su tamaño. Siempre con la proporción de `VISTA_COMPLETA`. */
export interface Vista {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Margen de la vista completa alrededor del rango, en metros: sitio para los números de los ejes. */
const MARGEN = { lateral: 0.4, arriba: 0.25, abajo: 0.4 };

/** Todo el dibujo: el rango fijo con su margen. */
export const VISTA_COMPLETA: Vista = {
  x: -RANGO.semiancho - MARGEN.lateral,
  y: -RANGO.alto - MARGEN.arriba,
  ancho: 2 * (RANGO.semiancho + MARGEN.lateral),
  alto: RANGO.alto + MARGEN.arriba + MARGEN.abajo,
};

/** Ampliación máxima respecto a la vista completa. */
export const AMPLIACION_MAXIMA = 10;

/** Cuánto se amplía o reduce con cada pulsación de los botones + y −. */
export const PASO_ZOOM = 1.5;

/** Lleva la vista dentro del dibujo completo, sin cambiar su tamaño. */
function dentro(v: Vista): Vista {
  const x = Math.min(Math.max(v.x, VISTA_COMPLETA.x), VISTA_COMPLETA.x + VISTA_COMPLETA.ancho - v.ancho);
  const y = Math.min(Math.max(v.y, VISTA_COMPLETA.y), VISTA_COMPLETA.y + VISTA_COMPLETA.alto - v.alto);
  return { ...v, x, y };
}

/** Ampliación actual respecto a la vista completa: 1 si se ve todo. */
export function ampliacionDe(v: Vista): number {
  return VISTA_COMPLETA.ancho / v.ancho;
}

/**
 * Amplía (`factor` > 1) o reduce (`factor` < 1) la vista, dejando fijo el punto (`cx`, `cy`) del dibujo: el punto
 * bajo el ratón sigue bajo el ratón. La ampliación queda entre 1 (todo el dibujo) y `AMPLIACION_MAXIMA`.
 */
export function ampliar(v: Vista, factor: number, cx: number, cy: number): Vista {
  const ampliacion = Math.min(AMPLIACION_MAXIMA, Math.max(1, ampliacionDe(v) * factor));
  const ancho = VISTA_COMPLETA.ancho / ampliacion;
  const razon = ancho / v.ancho;
  return dentro({ x: cx - (cx - v.x) * razon, y: cy - (cy - v.y) * razon, ancho, alto: VISTA_COMPLETA.alto / ampliacion });
}

/** Desplaza la vista `dx`, `dy` (en coordenadas del dibujo), sin salirse del dibujo. */
export function desplazar(v: Vista, dx: number, dy: number): Vista {
  return dentro({ ...v, x: v.x + dx, y: v.y + dy });
}

/** El centro de la vista, que es donde amplían los botones. */
export function centroDe(v: Vista): { x: number; y: number } {
  return { x: v.x + v.ancho / 2, y: v.y + v.alto / 2 };
}

/** El valor del atributo `viewBox` de una vista. */
export function viewBoxDe(v: Vista): string {
  const r = (n: number) => String(Math.round(n * 1e4) / 1e4);
  return `${r(v.x)} ${r(v.y)} ${r(v.ancho)} ${r(v.alto)}`;
}
