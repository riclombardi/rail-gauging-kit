// Los dos carriles de ayuda que se dibujan al fondo del gálibo de infraestructura (SPEC.md, sección 6): un adorno que no representa la geometría
// real de la vía. Vistos en perspectiva desde arriba, ayudan a ver de un vistazo si la sección es una recta (los carriles convergen en línea recta)
// o una curva (se doblan hacia el lado del interior), y de qué lado queda el interior. Son puntos (b, h) en metros, sin DOM. Funciones puras.
import type { PuntoPlano } from '../../core/galibos/geometria';
import type { LadoInterior } from '../../core/infraestructura/entrada';

/** Un trazo: dos puntos son una recta y cuatro, una curva de Bézier cúbica (inicio, dos de control y final). */
export type Trazo = readonly PuntoPlano[];

export interface Carriles {
  readonly izquierdo: Trazo;
  readonly derecho: Trazo;
}

/** Medida del adorno: separación de cada carril al eje en la base, altura de la base y del final, y lo que se juntan en una recta. */
const SEPARACION = 0.78;
const BASE = 0.08;
const FINAL = 0.55;
const CONVERGENCIA = 0.5;

const espejo = (trazo: Trazo): Trazo => trazo.map((p) => ({ x: -p.x, h: p.h }));
const punto = (x: number, h: number): PuntoPlano => ({ x, h });

/**
 * Los carriles de ayuda. En una recta (`interior` null), dos rectas que convergen hacia arriba, simétricas. En una curva, los dos carriles suben y se doblan
 * hacia el lado del interior, como los vería quien mira la vía desde arriba: la curva a la derecha tiene el interior a la derecha.
 */
export function carrilesDeAyuda(interior: LadoInterior | null): Carriles {
  if (interior === null) {
    const izquierdo = [punto(-SEPARACION, BASE), punto(-CONVERGENCIA, FINAL)];
    return { izquierdo, derecho: espejo(izquierdo) };
  }
  // curva a la derecha: el izquierdo cruza hasta el eje y el derecho se aparta un poco hacia la derecha
  const aLaDerecha: Carriles = {
    izquierdo: [punto(-SEPARACION, BASE), punto(-SEPARACION, 0.3), punto(-0.45, 0.52), punto(0, 0.56)],
    derecho: [punto(SEPARACION, BASE), punto(SEPARACION, 0.28), punto(0.88, 0.5), punto(1.1, FINAL)],
  };
  // a la izquierda, el espejo: el carril derecho pasa a ser el izquierdo y al revés
  return interior === 'derecha' ? aLaDerecha : { izquierdo: espejo(aLaDerecha.derecho), derecho: espejo(aLaDerecha.izquierdo) };
}
