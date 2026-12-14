// The helper rails drawn at the back of the infrastructure gauge (SPEC.md, section 6): an ornament that does not represent the real geometry of the
// track. It is a track seen in perspective, with its sleepers, to see at a glance whether the section is a straight or a curve and on which side the
// inside lies. The rails and the sleepers move away upwards and converge towards a vanishing point; in a curve to the right, besides, everything
// shifts to the right the farther away it is. The figure of a curve is always the same, whatever the radius. The sleepers are strictly horizontal.
// Everything is (b, h) points in metres, without DOM. Pure functions.
import type { PuntoPlano } from '../../core/galibos/geometria';
import type { LadoInterior } from '../../core/infraestructura/entrada';

/** A straight piece of a stroke: its ends, its thickness in screen pixels and its opacity. */
export interface Segmento {
  readonly desde: PuntoPlano;
  readonly hasta: PuntoPlano;
  readonly grosor: number;
  readonly opacidad: number;
}

export interface Carriles {
  /** The two rails, each in pieces whose thickness decreases with distance. */
  readonly carriles: readonly Segmento[];
  /** The sleepers: each one joins its two ends at the same height. */
  readonly traviesas: readonly Segmento[];
}

// The drawn track, in metres of an invented space: the first sleeper at 3 m from the observer and the last at 13,7 m.
const Z_CERCA = 3;
const Z_LEJOS = 13.7;
const SEMIVIA = 0.75;
const SEPARACION_DE_TRAVIESAS = 1;
const SEMILARGO_DE_TRAVIESA = 1.15;
// What is seen in the drawing: the rails start at 0,06 m height and 0,78 m from the axis, and end at 0,58 m.
const BASE = 0.06;
const SEMIANCHO_EN_LA_BASE = 0.78;
const ALTURA_FINAL = 0.58;
/** The horizon, at the height that makes the last point reach `ALTURA_FINAL`. */
const HORIZONTE = (ALTURA_FINAL - (BASE * Z_CERCA) / Z_LEJOS) / (1 - Z_CERCA / Z_LEJOS);
const ESCALA_LATERAL = SEMIANCHO_EN_LA_BASE / SEMIVIA;
// The turn of a curve: an arc of 80 m radius, plus an extra shift towards the inside that grows with the square of the distance and is 0 at the first
// sleeper.
const RADIO_DEL_ADORNO = 80;
const CORRIMIENTO_FINAL = 0.22;
const TRAMOS_POR_CARRIL = 40;
// Thickness (px) and opacity of the nearest and the farthest.
const GROSOR_CARRIL = { cerca: 6.5, lejos: 1.6 };
const GROSOR_TRAVIESA = { cerca: 4, lejos: 0.8 };
const OPACIDAD_CARRIL = 0.85;
const OPACIDAD_TRAVIESA = 0.75;

/** Which part of the way between the first sleeper (0) and the last (1) is the distance z. */
const avance = (z: number): number => (z - Z_CERCA) / (Z_LEJOS - Z_CERCA);
const entre = (cerca: number, lejos: number, t: number): number => cerca + (lejos - cerca) * t;

/** A point of the track, at a distance z and with a lateral position x with respect to the axis, seen in perspective; in a curve, shifted to the right. */
function proyectar(x: number, z: number, curva: boolean): PuntoPlano {
  const eje = curva ? (z * z - Z_CERCA * Z_CERCA) / (2 * RADIO_DEL_ADORNO) : 0;
  const corrimiento = curva ? CORRIMIENTO_FINAL * avance(z) ** 2 : 0;
  return { x: (ESCALA_LATERAL * (x + eje) * Z_CERCA) / z + corrimiento, h: HORIZONTE - ((HORIZONTE - BASE) * Z_CERCA) / z };
}

/** The rails and sleepers of a straight track or a curve to the right. */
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
    // the two ends of a sleeper have the same z and therefore the same height: it is strictly horizontal
    traviesas.push({ desde: a, hasta: { x: b.x, h: a.h }, grosor: entre(GROSOR_TRAVIESA.cerca, GROSOR_TRAVIESA.lejos, t), opacidad: OPACIDAD_TRAVIESA * (1 - 0.6 * t) });
  }
  return { carriles, traviesas };
}

const espejo = (s: Segmento): Segmento => ({ ...s, desde: { x: -s.desde.x, h: s.desde.h }, hasta: { x: -s.hasta.x, h: s.hasta.h } });

/** The helper track. On a straight (`interior` null), symmetric. In a curve, bent towards the inside, and always with the same figure: it does not depend on the radius. */
export function carrilesDeAyuda(interior: LadoInterior | null): Carriles {
  const via = viaEnPerspectiva(interior !== null);
  return interior === 'izquierda' ? { carriles: via.carriles.map(espejo), traviesas: via.traviesas.map(espejo) } : via;
}
