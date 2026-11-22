// Gálibo de implantación de obstáculos, salientes horizontal y vertical (SPEC.md, sección 6): el contorno de referencia de un gálibo,
// ensanchado en cada punto por los salientes laterales (que dependen del radio horizontal), el saliente debido al sobreancho de vía y, en
// los puntos expuestos hacia arriba o hacia abajo, los salientes verticales (que dependen del radio vertical). Lateral y vertical ocurren
// a la vez: un punto expuesto se desplaza en diagonal. Las fórmulas de implantación se irán sumando a estas. Funciones puras: reciben
// el gálibo resuelto y los datos de la sección ya tratados (`entradaDeSeccion`: valores absolutos y lado del interior), sin signos ni
// colecciones.
import { salienteSobreancho } from '../galibos/cinematica';
import type { PuntoPlano } from '../galibos/geometria';
import type { GaliboResuelto } from '../galibos/resuelto';
import { reglasEnPuntos, type ReglasEnPunto } from '../galibos/reglasEnPuntos';
import type { Lado } from '../fenomenosAleatorios/modelo';
import type { EntradaCalculo, LadoInterior } from './entrada';
import { SIN_INCREMENTOS, type CalculoAleatorio, type DetalleAleatorio, type IncrementosAleatorios, type TerminoContado } from './aleatorios';
import { SIN_CUASIESTATICOS, type CalculoCuasiestatico, type IncrementosCuasiestaticos } from './cuasiestaticos';

/**
 * De qué se compone el desplazamiento de un vértice, en metros y con signo (en el sentido del eje b o del eje h, de modo que cada dirección suma
 * lo que se movió el vértice): lateral, el saliente debido al sobreancho de vía, el saliente por el radio, los efectos cuasiestáticos y los
 * fenómenos aleatorios; vertical, lo mismo menos el sobreancho.
 */
export interface DesgloseDesplazamiento {
  readonly lateral: { readonly sobreancho: number; readonly saliente: number; readonly cuasiestatico: number; readonly aleatorio: number };
  readonly vertical: { readonly saliente: number; readonly cuasiestatico: number; readonly aleatorio: number };
  /** Los valores de los que salen las fórmulas en ese vértice. */
  readonly datos: DatosDelVertice;
  /** De qué términos sale el incremento aleatorio de cada dirección (en vertical, los del sentido en que se desplaza el vértice); null si no se calculan. */
  readonly aleatorios: DetalleAleatorioDelVertice | null;
}

/** Los valores básicos en un vértice, en metros: la altura h_CR y la coordenada b del punto, k_h (null si el gálibo no tiene tabla), s₀, L, h_c0, D₀, I₀ del gálibo, y D e I de la sección. */
export interface DatosDelVertice {
  readonly h: number;
  readonly b: number;
  readonly kh: number | null;
  readonly s0: number;
  readonly L: number;
  readonly hc0: number;
  readonly D0: number;
  readonly I0: number;
  /** Exceso de peralte, el valor absoluto del peralte (vehículo parado). */
  readonly D: number;
  /** Insuficiencia de peralte (a la máxima velocidad). */
  readonly I: number;
}

export interface DetalleAleatorioDelVertice {
  readonly metodo: DetalleAleatorio['metodo'];
  readonly K: DetalleAleatorio['K'];
  readonly lateral: readonly TerminoContado[];
  /** Los términos verticales del sentido en que se desplaza este vértice (hacia arriba o hacia abajo); vacío si no se desplaza verticalmente. */
  readonly vertical: readonly TerminoContado[];
  readonly sentido: 'arriba' | 'abajo' | null;
}

/** Un vértice del contorno de referencia y el del contorno de implantación que sale de él (a la misma altura h), con el desglose de su desplazamiento. */
export interface VerticeImplantacion {
  referencia: PuntoPlano;
  implantacion: PuntoPlano;
  desglose: DesgloseDesplazamiento;
}

/**
 * Dos magnitudes que no hay que confundir: el **sobreancho de vía** es l − l_nom (cuánto más ancha que la nominal es la vía) y el **saliente
 * debido al sobreancho** es (l − l_nom) / 2 (lo que se ensancha el contorno a cada lado del eje, `salienteSobreancho`).
 * El sobreancho máximo, en milímetros: l_max − l_nom de los datos básicos del gálibo.
 */
export function sobreanchoMaximo(galibo: GaliboResuelto): number {
  return Math.round((galibo.datos.lmax - galibo.datos.lnom) * 1e6) / 1e3;
}

/**
 * El saliente lateral por la curva en un lado del eje de vía: el interior en el lado del interior de la curva y el exterior en el
 * otro. En una recta, que no tiene lado interior, el mayor de los dos.
 */
function salienteDelLado(reglas: ReglasEnPunto, lado: LadoInterior, interior: LadoInterior | null, radio: number): number {
  if (interior === null) return Math.max(reglas.lateral('interior', radio), reglas.lateral('exterior', radio));
  return reglas.lateral(lado === interior ? 'interior' : 'exterior', radio);
}

/** El lado de la curva en que está un lado del eje: el interior si es el lado del interior de la curva, y el exterior si no; null en una recta. */
function ladoDeCurva(lado: LadoInterior, interior: LadoInterior | null): Lado | null {
  if (interior === null) return null;
  return lado === interior ? 'interior' : 'exterior';
}

/**
 * Los vértices de implantación de un punto del contorno en uno de sus lados (`signo` +1 a la derecha, −1 a la izquierda), de abajo arriba:
 * el desplazado hacia abajo, si está expuesto hacia abajo, y el desplazado hacia arriba, si lo está hacia arriba. Un punto no expuesto
 * da un solo vértice, a su altura; uno expuesto por los dos lados da dos. Los puntos del eje (b = 0) no se apartan lateralmente.
 * A los salientes se suman los incrementos de los fenómenos aleatorios del punto (`aleatorios`) y sus efectos cuasiestáticos (`cuasiestaticos`).
 */
function verticesDelPunto(reglas: ReglasEnPunto, h: number, signo: 1 | -1, lateral: { sobreancho: number; saliente: number }, entrada: EntradaCalculo, aleatorios: IncrementosAleatorios, cuasiestaticos: IncrementosCuasiestaticos, galibo: GaliboResuelto): VerticeImplantacion[] {
  const referencia: PuntoPlano = { x: reglas.b === 0 ? 0 : signo * reglas.b, h };
  // los puntos del eje no se apartan lateralmente; en los demás, hacia fuera, con el signo del lado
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
 * El contorno de implantación del gálibo, recorrido como `contornoCompleto`: sube por la izquierda, llega al eje y baja por la derecha.
 * Cada punto del contorno de referencia se desplaza lateralmente (el saliente por el radio de su lado más el del sobreancho de vía,
 * S_l = [l − l_nom]₍>0₎ / 2, con `sobreancho` = l − l_nom, en metros) y verticalmente (el saliente hacia abajo o hacia arriba, según
 * esté expuesto, con su altura h_CR). Un punto expuesto por los dos lados se duplica. NaN si una fórmula no se puede evaluar.
 */
export function contornoImplantacion(galibo: GaliboResuelto, entrada: EntradaCalculo, sobreancho: number, aleatorio?: CalculoAleatorio, cuasiestatico?: CalculoCuasiestatico): VerticeImplantacion[] {
  const { lnom } = galibo.datos;
  const deSobreancho = salienteSobreancho(lnom + sobreancho, lnom); // (l − l_nom) / 2, con l = l_nom + sobreancho
  const puntos = reglasEnPuntos(galibo);
  const lateral = (lado: LadoInterior, r: ReglasEnPunto) => ({ sobreancho: deSobreancho, saliente: salienteDelLado(r, lado, entrada.interior, entrada.radioHorizontal) });
  const aleatorios = (r: ReglasEnPunto, lado: LadoInterior) => (aleatorio ? aleatorio(r, galibo, ladoDeCurva(lado, entrada.interior)) : SIN_INCREMENTOS);
  const cuasiestaticos = (r: ReglasEnPunto, lado: LadoInterior) => (cuasiestatico ? cuasiestatico(r, galibo, lado) : SIN_CUASIESTATICOS);
  const izquierda = puntos.flatMap((r) => verticesDelPunto(r, r.cota, -1, lateral('izquierda', r), entrada, aleatorios(r, 'izquierda'), cuasiestaticos(r, 'izquierda'), galibo));
  // el punto del eje, si lo hay, es el último y no se repite al bajar por la derecha
  const sinEje = puntos.at(-1)?.b === 0 ? puntos.slice(0, -1) : puntos;
  const derecha = [...sinEje].reverse().flatMap((r) => verticesDelPunto(r, r.cota, 1, lateral('derecha', r), entrada, aleatorios(r, 'derecha'), cuasiestaticos(r, 'derecha'), galibo).reverse());
  return [...izquierda, ...derecha];
}
