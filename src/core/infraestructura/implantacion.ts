// Installation gauge of obstacles, horizontal and vertical projections (SPEC.md, section 6): the reference contour of a gauge, widened at each point
// by the lateral projections (which depend on the horizontal radius), the projection due to track gauge widening and, at the points exposed upwards
// or downwards, the vertical projections (which depend on the vertical radius). Lateral and vertical happen at the same time: an exposed point moves
// diagonally. The installation formulas will be added to these. Pure functions: they receive the resolved gauge and the already processed section
// data (`entradaDeSeccion`: absolute values and side of the inside), without signs or collections.
import { salienteSobreancho } from '../galibos/cinematica';
import type { PuntoPlano } from '../galibos/geometria';
import type { GaliboResuelto } from '../galibos/resuelto';
import { reglasEnPuntos, type ReglasEnPunto } from '../galibos/reglasEnPuntos';
import type { Lado } from '../fenomenosAleatorios/modelo';
import type { EntradaCalculo, LadoInterior } from './entrada';
import { SIN_INCREMENTOS, type CalculoAleatorio, type DetalleAleatorio, type IncrementosAleatorios, type TerminoContado } from './aleatorios';
import { SIN_CUASIESTATICOS, type CalculoCuasiestatico, type IncrementosCuasiestaticos } from './cuasiestaticos';

/**
 * What the displacement of a vertex is made of, in metres and signed (in the direction of the b axis or the h axis, so that each direction adds up
 * what the vertex moved): lateral, the projection due to track gauge widening, the projection due to the radius, the quasi-static effects and the
 * random phenomena; vertical, the same minus the track gauge widening.
 */
export interface DesgloseDesplazamiento {
  readonly lateral: { readonly sobreancho: number; readonly saliente: number; readonly cuasiestatico: number; readonly aleatorio: number };
  readonly vertical: { readonly saliente: number; readonly cuasiestatico: number; readonly aleatorio: number };
  /** The values the formulas come from at that vertex. */
  readonly datos: DatosDelVertice;
  /** Which terms the random increment of each direction comes from (vertically, those of the direction in which the vertex moves); null if they are not calculated. */
  readonly aleatorios: DetalleAleatorioDelVertice | null;
}

/**
 * The basic values at a vertex, in metres: the height h_CR and the coordinate b of the point, k_h (null if the gauge has no table), s₀, L, h_c0, D₀,
 * I₀ of the gauge, and D and I of the section.
 */
export interface DatosDelVertice {
  readonly h: number;
  readonly b: number;
  readonly kh: number | null;
  readonly s0: number;
  readonly L: number;
  readonly hc0: number;
  readonly D0: number;
  readonly I0: number;
  /** Cant excess, the absolute value of the cant (vehicle stopped). */
  readonly D: number;
  /** Cant deficiency (at maximum speed). */
  readonly I: number;
}

export interface DetalleAleatorioDelVertice {
  readonly metodo: DetalleAleatorio['metodo'];
  readonly K: DetalleAleatorio['K'];
  readonly lateral: readonly TerminoContado[];
  /** The vertical terms of the direction in which this vertex moves (upwards or downwards); empty if it does not move vertically. */
  readonly vertical: readonly TerminoContado[];
  readonly sentido: 'arriba' | 'abajo' | null;
}

/** A vertex of the reference contour and that of the installation contour that comes from it (at the same height h), with the breakdown of its displacement. */
export interface VerticeImplantacion {
  referencia: PuntoPlano;
  implantacion: PuntoPlano;
  desglose: DesgloseDesplazamiento;
}

/**
 * Two quantities that must not be confused: the **track gauge widening** is l − l_nom (how much wider than the nominal one the track is) and the
 * **projection due to the widening** is (l − l_nom) / 2 (how much the contour widens on each side of the axis, `salienteSobreancho`). The maximum
 * track gauge widening, in millimetres: l_max − l_nom from the basic data of the gauge.
 */
export function sobreanchoMaximo(galibo: GaliboResuelto): number {
  return Math.round((galibo.datos.lmax - galibo.datos.lnom) * 1e6) / 1e3;
}

/**
 * The lateral projection by the curve on one side of the track axis: the inside one on the inside of the curve and the outside one on the other. On a
 * straight, which has no inside, the larger of the two.
 */
function salienteDelLado(reglas: ReglasEnPunto, lado: LadoInterior, interior: LadoInterior | null, radio: number): number {
  if (interior === null) return Math.max(reglas.lateral('interior', radio), reglas.lateral('exterior', radio));
  return reglas.lateral(lado === interior ? 'interior' : 'exterior', radio);
}

/** The side of the curve on which one side of the axis lies: the inside if it is the inside of the curve, and the outside if not; null on a straight. */
function ladoDeCurva(lado: LadoInterior, interior: LadoInterior | null): Lado | null {
  if (interior === null) return null;
  return lado === interior ? 'interior' : 'exterior';
}

/**
 * The installation vertices of a point of the contour on one of its sides (`signo` +1 on the right, −1 on the left), from bottom to top: the one
 * moved downwards, if it is exposed downwards, and the one moved upwards, if it is exposed upwards. A point that is not exposed gives a single
 * vertex, at its height; one exposed on both sides gives two. The axis points (b = 0) do not move laterally. The increments of the random phenomena
 * of the point (`aleatorios`) and its quasi-static effects (`cuasiestaticos`) are added to the projections.
 */
function verticesDelPunto(reglas: ReglasEnPunto, h: number, signo: 1 | -1, lateral: { sobreancho: number; saliente: number }, entrada: EntradaCalculo, aleatorios: IncrementosAleatorios, cuasiestaticos: IncrementosCuasiestaticos, galibo: GaliboResuelto): VerticeImplantacion[] {
  const referencia: PuntoPlano = { x: reglas.b === 0 ? 0 : signo * reglas.b, h };
  // the axis points do not move laterally; the others move outwards, with the sign of the side
  const fuera = reglas.b === 0 ? 0 : signo;
  const desgloseLateral = { sobreancho: fuera * lateral.sobreancho, saliente: fuera * lateral.saliente, cuasiestatico: fuera * cuasiestaticos.lateral, aleatorio: fuera * aleatorios.lateral };
  const desplazamientoLateral = desgloseLateral.sobreancho + desgloseLateral.saliente + desgloseLateral.cuasiestatico + desgloseLateral.aleatorio;
  const copias: { vertical: DesgloseDesplazamiento['vertical']; sentido: 'arriba' | 'abajo' | null }[] = [];
  if (reglas.expuestoAbajo) copias.push({ vertical: { saliente: -reglas.vertical('inferior', entrada.radioVertical), cuasiestatico: 0, aleatorio: -aleatorios.abajo }, sentido: 'abajo' });
  if (reglas.expuestoArriba) copias.push({ vertical: { saliente: reglas.vertical('superior', entrada.radioVertical), cuasiestatico: cuasiestaticos.arriba, aleatorio: aleatorios.arriba }, sentido: 'arriba' });
  if (copias.length === 0) copias.push({ vertical: { saliente: 0, cuasiestatico: 0, aleatorio: 0 }, sentido: null });
  const datos: DatosDelVertice = {
    h, b: Math.abs(reglas.b), kh: reglas.kh, s0: reglas.s0, L: galibo.datos.L, hc0: galibo.datos.hc0, D0: galibo.datos.D0, I0: galibo.datos.I0,
    D: Math.abs(entrada.peralte) / 1000, I: entrada.insuficienciaPeralte / 1000,
  };
  const detalle = aleatorios.detalle;
  return copias.map(({ vertical, sentido }) => ({
    referencia,
    implantacion: { x: referencia.x + desplazamientoLateral, h: h + vertical.saliente + vertical.cuasiestatico + vertical.aleatorio },
    desglose: {
      lateral: desgloseLateral,
      vertical,
      datos,
      aleatorios: detalle ? { metodo: detalle.metodo, K: detalle.K, lateral: detalle.lateral, vertical: sentido === null ? [] : detalle[sentido], sentido } : null,
    },
  }));
}

/**
 * The installation contour of the gauge, traversed like `contornoCompleto`: it goes up the left side, reaches the axis and comes down the right side.
 * Each point of the reference contour moves laterally (the projection by the radius of its side plus that of the track gauge widening, S_l = [l −
 * l_nom]₍>0₎ / 2, with `sobreancho` = l − l_nom, in metres) and vertically (the downward or upward projection, according to whether it is exposed,
 * with its height h_CR). A point exposed on both sides is duplicated. NaN if a formula cannot be evaluated.
 */
export function contornoImplantacion(galibo: GaliboResuelto, entrada: EntradaCalculo, sobreancho: number, aleatorio?: CalculoAleatorio, cuasiestatico?: CalculoCuasiestatico): VerticeImplantacion[] {
  const { lnom } = galibo.datos;
  const deSobreancho = salienteSobreancho(lnom + sobreancho, lnom); // (l − l_nom) / 2, with l = l_nom + sobreancho
  const puntos = reglasEnPuntos(galibo);
  const lateral = (lado: LadoInterior, r: ReglasEnPunto) => ({ sobreancho: deSobreancho, saliente: salienteDelLado(r, lado, entrada.interior, entrada.radioHorizontal) });
  const aleatorios = (r: ReglasEnPunto, lado: LadoInterior) => (aleatorio ? aleatorio(r, galibo, ladoDeCurva(lado, entrada.interior)) : SIN_INCREMENTOS);
  const cuasiestaticos = (r: ReglasEnPunto, lado: LadoInterior) => (cuasiestatico ? cuasiestatico(r, galibo, lado) : SIN_CUASIESTATICOS);
  const izquierda = puntos.flatMap((r) => verticesDelPunto(r, r.cota, -1, lateral('izquierda', r), entrada, aleatorios(r, 'izquierda'), cuasiestaticos(r, 'izquierda'), galibo));
  // the axis point, if there is one, is the last one and is not repeated when coming down the right side
  const sinEje = puntos.at(-1)?.b === 0 ? puntos.slice(0, -1) : puntos;
  const derecha = [...sinEje].reverse().flatMap((r) => verticesDelPunto(r, r.cota, 1, lateral('derecha', r), entrada, aleatorios(r, 'derecha'), cuasiestaticos(r, 'derecha'), galibo).reverse());
  return [...izquierda, ...derecha];
}
