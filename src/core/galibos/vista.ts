// La vista del dibujo de un gálibo y su zoom, como funciones puras (CLAUDE.md, regla 1): qué parte del dibujo se
// ve, cómo se amplía alrededor de un punto y cómo se desplaza. El SVG (src/web/galibos/) solo aplica el resultado
// a su `viewBox`. Todo en las coordenadas del dibujo: metros, con el eje vertical invertido (y = -h). La vista
// completa depende del rango del dibujo (`rangoDeDibujo`), que cambia con el tipo de gálibo.
import type { RangoDibujo } from './geometria';

/** La parte del dibujo que se ve: su esquina superior izquierda y su tamaño. Siempre con la proporción de la vista completa. */
export interface Vista {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Margen de la vista completa alrededor del rango, en metros: sitio para los números de los ejes. */
const MARGEN = { lateral: 0.4, arriba: 0.25, abajo: 0.4 };

/** Todo el dibujo: el rango con su margen. */
export function vistaCompleta(rango: RangoDibujo): Vista {
  return {
    x: -rango.semiancho - MARGEN.lateral,
    y: -rango.alto - MARGEN.arriba,
    ancho: 2 * (rango.semiancho + MARGEN.lateral),
    alto: rango.alto + MARGEN.arriba + MARGEN.abajo,
  };
}

/** Ampliación máxima respecto a la vista completa. */
export const AMPLIACION_MAXIMA = 10;

/** Cuánto se amplía o reduce con cada pulsación de los botones + y −. */
export const PASO_ZOOM = 1.5;

/** Lleva la vista dentro del dibujo completo, sin cambiar su tamaño. */
function dentro(v: Vista, completa: Vista): Vista {
  const x = Math.min(Math.max(v.x, completa.x), completa.x + completa.ancho - v.ancho);
  const y = Math.min(Math.max(v.y, completa.y), completa.y + completa.alto - v.alto);
  return { ...v, x, y };
}

/** Ampliación actual respecto a la vista completa: 1 si se ve todo. */
export function ampliacionDe(v: Vista, completa: Vista): number {
  return completa.ancho / v.ancho;
}

/**
 * Amplía (`factor` > 1) o reduce (`factor` < 1) la vista, dejando fijo el punto (`cx`, `cy`) del dibujo: el punto
 * bajo el ratón sigue bajo el ratón. La ampliación queda entre 1 (todo el dibujo) y `AMPLIACION_MAXIMA`.
 */
export function ampliar(v: Vista, factor: number, cx: number, cy: number, completa: Vista): Vista {
  const ampliacion = Math.min(AMPLIACION_MAXIMA, Math.max(1, ampliacionDe(v, completa) * factor));
  const ancho = completa.ancho / ampliacion;
  const razon = ancho / v.ancho;
  return dentro({ x: cx - (cx - v.x) * razon, y: cy - (cy - v.y) * razon, ancho, alto: completa.alto / ampliacion }, completa);
}

/** Desplaza la vista `dx`, `dy` (en coordenadas del dibujo), sin salirse del dibujo. */
export function desplazar(v: Vista, dx: number, dy: number, completa: Vista): Vista {
  return dentro({ ...v, x: v.x + dx, y: v.y + dy }, completa);
}

/** El centro de la vista, que es donde amplían los botones. */
export function centroDe(v: Vista): { x: number; y: number } {
  return { x: v.x + v.ancho / 2, y: v.y + v.alto / 2 };
}

/**
 * Cuántos metros del dibujo ocupa un píxel de pantalla con esta vista, para dar a los números, letras y puntos un
 * tamaño que no cambie con el zoom: un tamaño en píxeles se multiplica por esto para pasarlo a metros.
 */
export function metrosPorPixel(v: Vista, anchoEnPixeles: number): number {
  return anchoEnPixeles > 0 ? v.ancho / anchoEnPixeles : 0;
}

/** El valor del atributo `viewBox` de una vista. */
export function viewBoxDe(v: Vista): string {
  const r = (n: number) => String(Math.round(n * 1e4) / 1e4);
  return `${r(v.x)} ${r(v.y)} ${r(v.ancho)} ${r(v.alto)}`;
}
