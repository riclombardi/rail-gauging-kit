// Los carriles de ayuda que se dibujan al fondo del gálibo de infraestructura (SPEC.md, sección 6): un adorno que no representa la geometría real de
// la vía. Es una vía vista en perspectiva, con sus traviesas, para ver de un vistazo si la sección es una recta o una curva y de qué lado queda el
// interior. Los carriles y las traviesas se alejan hacia arriba y se juntan hacia un punto de fuga; en una curva a la derecha, además, todo se desplaza
// hacia la derecha cuanto más lejos está. La figura de una curva es siempre la misma, cualquiera que sea el radio. Las traviesas son rigurosamente
// horizontales. Todo son puntos (b, h) en metros, sin DOM. Funciones puras.
import type { PuntoPlano } from '../../core/galibos/geometria';
import type { LadoInterior } from '../../core/infraestructura/entrada';

/** Un trozo recto de un trazo: sus extremos, su grosor en píxeles de pantalla y su opacidad. */
export interface Segmento {
  readonly desde: PuntoPlano;
  readonly hasta: PuntoPlano;
  readonly grosor: number;
  readonly opacidad: number;
}

export interface Carriles {
  /** Los dos carriles, cada uno en trozos cuyo grosor disminuye con la distancia. */
  readonly carriles: readonly Segmento[];
  /** Las traviesas: cada una une sus dos extremos a la misma altura. */
  readonly traviesas: readonly Segmento[];
}

// La vía dibujada, en metros de un espacio inventado: la primera traviesa a 3 m del observador y la última a 13,7 m.
const Z_CERCA = 3;
const Z_LEJOS = 13.7;
const SEMIVIA = 0.75;
const SEPARACION_DE_TRAVIESAS = 1;
const SEMILARGO_DE_TRAVIESA = 1.15;
// Lo que se ve en el dibujo: los carriles empiezan a 0,06 m de altura y a 0,78 m del eje, y terminan a 0,58 m.
const BASE = 0.06;
const SEMIANCHO_EN_LA_BASE = 0.78;
const ALTURA_FINAL = 0.58;
/** El horizonte, a la altura que hace que el último punto llegue a `ALTURA_FINAL`. */
const HORIZONTE = (ALTURA_FINAL - (BASE * Z_CERCA) / Z_LEJOS) / (1 - Z_CERCA / Z_LEJOS);
const ESCALA_LATERAL = SEMIANCHO_EN_LA_BASE / SEMIVIA;
// El giro de una curva: un arco de 80 m de radio, más un corrimiento extra hacia el interior que crece con el cuadrado de la distancia y vale 0 en la primera traviesa.
const RADIO_DEL_ADORNO = 80;
const CORRIMIENTO_FINAL = 0.22;
const TRAMOS_POR_CARRIL = 40;
// Grosor (px) y opacidad de lo más cercano y de lo más lejano.
const GROSOR_CARRIL = { cerca: 6.5, lejos: 1.6 };
const GROSOR_TRAVIESA = { cerca: 4, lejos: 0.8 };
const OPACIDAD_CARRIL = 0.85;
const OPACIDAD_TRAVIESA = 0.75;

/** Qué parte del camino entre la primera traviesa (0) y la última (1) es la distancia z. */
const avance = (z: number): number => (z - Z_CERCA) / (Z_LEJOS - Z_CERCA);
const entre = (cerca: number, lejos: number, t: number): number => cerca + (lejos - cerca) * t;

/** Un punto de la vía, a una distancia z y con una posición lateral x respecto del eje, visto en perspectiva; en una curva, desplazado a la derecha. */
function proyectar(x: number, z: number, curva: boolean): PuntoPlano {
  const eje = curva ? (z * z - Z_CERCA * Z_CERCA) / (2 * RADIO_DEL_ADORNO) : 0;
  const corrimiento = curva ? CORRIMIENTO_FINAL * avance(z) ** 2 : 0;
  return { x: (ESCALA_LATERAL * (x + eje) * Z_CERCA) / z + corrimiento, h: HORIZONTE - ((HORIZONTE - BASE) * Z_CERCA) / z };
}

/** Los carriles y las traviesas de una vía recta o de una curva a la derecha. */
function viaEnPerspectiva(curva: boolean): Carriles {
  const carriles: Segmento[] = [];
  for (const lado of [-1, 1]) {
    const puntos = Array.from({ length: TRAMOS_POR_CARRIL + 1 }, (_, i) => proyectar(lado * SEMIVIA, entre(Z_CERCA, Z_LEJOS, i / TRAMOS_POR_CARRIL), curva));
    for (let i = 0; i < TRAMOS_POR_CARRIL; i++) {
      carriles.push({ desde: puntos[i]!, hasta: puntos[i + 1]!, grosor: entre(GROSOR_CARRIL.cerca, GROSOR_CARRIL.lejos, i / TRAMOS_POR_CARRIL), opacidad: OPACIDAD_CARRIL });
    }
  }
  const traviesas: Segmento[] = [];
  for (let z = Z_CERCA + 0.4; z < Z_LEJOS; z += SEPARACION_DE_TRAVIESAS) {
    const a = proyectar(-SEMILARGO_DE_TRAVIESA, z, curva);
    const b = proyectar(SEMILARGO_DE_TRAVIESA, z, curva);
    const t = avance(z);
    // los dos extremos de una traviesa tienen la misma z y por eso la misma altura: es rigurosamente horizontal
    traviesas.push({ desde: a, hasta: { x: b.x, h: a.h }, grosor: entre(GROSOR_TRAVIESA.cerca, GROSOR_TRAVIESA.lejos, t), opacidad: OPACIDAD_TRAVIESA * (1 - 0.6 * t) });
  }
  return { carriles, traviesas };
}

const espejo = (s: Segmento): Segmento => ({ ...s, desde: { x: -s.desde.x, h: s.desde.h }, hasta: { x: -s.hasta.x, h: s.hasta.h } });

/**
 * La vía de ayuda. En una recta (`interior` null), simétrica. En una curva, doblada hacia el lado del interior, y siempre con la misma figura: no
 * depende del radio.
 */
export function carrilesDeAyuda(interior: LadoInterior | null): Carriles {
  const via = viaEnPerspectiva(interior !== null);
  return interior === 'izquierda' ? { carriles: via.carriles.map(espejo), traviesas: via.traviesas.map(espejo) } : via;
}
