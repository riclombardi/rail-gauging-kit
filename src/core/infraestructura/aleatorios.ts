// Los fenómenos aleatorios en el gálibo de implantación (SPEC.md, sección 6): el envoltorio de las fórmulas de `fenomenosAleatorios`. Obtiene los
// valores de los parámetros de vía de una sección, decide qué términos cuentan según las opciones del proyecto y los combina según el método de
// cálculo: suma aritmética en el nominal; suma cuadrática multiplicada por el coeficiente de seguridad K en el límite; y como el límite, sin los
// desplazamientos de la vía (T_voie, T_N y T_D), en la verificación. Funciones puras.
import { fenomenosLaterales } from '../fenomenosAleatorios/horizontales';
import type { ExpresionOscilacion, Lado, Termino } from '../fenomenosAleatorios/modelo';
import { fenomenosVerticales } from '../fenomenosAleatorios/verticales';
import type { ReglasEnPunto } from '../galibos/reglasEnPuntos';
import type { GaliboResuelto } from '../galibos/resuelto';
import { prepararConsulta } from '../parametrosVia/consulta';
import type { DireccionK, GrupoParametrosVia, PuntoK } from '../parametrosVia/modelo';
import type { Metodo, ProyectoInfraestructura, SeccionInfraestructura } from './modelo';

/** Los parámetros de vía que usan los fenómenos aleatorios. */
const PARAMETROS = ['T_voie', 'T_No', 'T_Nu_a', 'T_Nu_na', 'T_D', 'T_osc', 'T_osc_alfa', 'T_charge', 'T_susp'] as const;

export type ValoresVia = Readonly<Record<string, number>>;

/** Los parámetros de vía resueltos para una sección, con el lado de la curva en el interior y en el exterior (solo T_osc y T_osc_alfa dependen de él en los grupos de ejemplo). */
export interface ViaDeSeccion {
  readonly interior: ValoresVia;
  readonly exterior: ValoresVia;
}

export type ResolucionVia = { ok: true; via: ViaDeSeccion } | { ok: false; parametro: string };

/**
 * Los parámetros de vía de una sección, según su tipo de vía y su velocidad. Falla con el primer parámetro que no se resuelve. Si el proyecto
 * sustituye T_voie (`sustituyeTvoie`), el grupo no tiene por qué darlo.
 */
export function resolverVia(grupo: GrupoParametrosVia, seccion: SeccionInfraestructura, sustituyeTvoie = false): ResolucionVia {
  const consulta = prepararConsulta(grupo);
  const resolver = (lado: Lado) => consulta.resolverEscenario({ tipo_via: seccion.tipo_via, V: seccion.velocidad, lado }).valores;
  const via = { interior: resolver('interior'), exterior: resolver('exterior') };
  const falta = PARAMETROS.find((p) => !(sustituyeTvoie && p === 'T_voie') && (via.interior[p] === undefined || via.exterior[p] === undefined));
  return falta === undefined ? { ok: true, via } : { ok: false, parametro: falta };
}

/** Todo lo que el cálculo de los fenómenos aleatorios necesita de un proyecto y de una de sus secciones. */
export interface ConfiguracionAleatoria {
  readonly metodo: Metodo;
  readonly expresionOscilacion: ExpresionOscilacion;
  /** T_voie en metros, si el proyecto lo sustituye en todas las secciones (sea cual sea su tipo de vía), o null si se toma de los parámetros de vía. */
  readonly desplazamientoViaManual: number | null;
  readonly obstaculosSolidarios: boolean;
  /** Si el peralte de la sección es negativo (la caja inclinada hacia el exterior). */
  readonly peralteNegativo: boolean;
  readonly via: ViaDeSeccion;
  readonly K: GrupoParametrosVia['seguridad']['K'];
}

export function configuracionAleatoria(p: ProyectoInfraestructura, grupo: GrupoParametrosVia, seccion: SeccionInfraestructura): { ok: true; configuracion: ConfiguracionAleatoria } | { ok: false; parametro: string } {
  const via = resolverVia(grupo, seccion, p.desplazamiento_via_manual !== null);
  if (!via.ok) return via;
  return {
    ok: true,
    configuracion: {
      metodo: p.metodo,
      expresionOscilacion: p.expresion_oscilaciones,
      desplazamientoViaManual: p.desplazamiento_via_manual === null ? null : p.desplazamiento_via_manual / 1000,
      obstaculosSolidarios: p.obstaculos_solidarios,
      peralteNegativo: seccion.peralte < 0,
      via: via.via,
      K: grupo.seguridad.K,
    },
  };
}

const suma = (terminos: readonly Termino[]): number => terminos.reduce((total, t) => total + t.valor, 0);
const sumaCuadratica = (terminos: readonly Termino[]): number => Math.sqrt(terminos.reduce((total, t) => total + t.valor * t.valor, 0));

/** Qué términos entran en la combinación de cada método: todos, salvo en la verificación, que no tiene en cuenta los desplazamientos de la vía. */
const CUENTA: Readonly<Record<Metodo, (t: Termino) => boolean>> = {
  nominal: () => true,
  limite: () => true,
  verificacion: (t) => !t.deVia,
};

/** Cómo se combinan los términos que cuentan de una dirección en cada método, con el coeficiente de seguridad K de esa dirección y de ese punto. */
const COMBINACION: Readonly<Record<Metodo, (terminos: readonly Termino[], K: number) => number>> = {
  nominal: (terminos) => suma(terminos),
  limite: (terminos, K) => K * sumaCuadratica(terminos),
  verificacion: (terminos, K) => K * sumaCuadratica(terminos),
};

/** Un término con la marca de si cuenta en la combinación del método (en la verificación, los desplazamientos de la vía no cuentan). */
export interface TerminoContado extends Termino {
  readonly cuenta: boolean;
}

/** De qué sale el incremento aleatorio de un punto: el método, K en cada dirección (null en el nominal, que no lo usa) y los términos de cada dirección. */
export interface DetalleAleatorio {
  readonly metodo: Metodo;
  readonly K: { readonly lateral: number | null; readonly vertical: number | null };
  readonly lateral: readonly TerminoContado[];
  readonly arriba: readonly TerminoContado[];
  readonly abajo: readonly TerminoContado[];
}

/** Los incrementos aleatorios de un punto: el lateral (hacia fuera, a cada lado) y el vertical hacia arriba y hacia abajo, en metros, con su detalle si lo hay. */
export interface IncrementosAleatorios {
  readonly lateral: number;
  readonly arriba: number;
  readonly abajo: number;
  readonly detalle?: DetalleAleatorio;
}

export const SIN_INCREMENTOS: IncrementosAleatorios = { lateral: 0, arriba: 0, abajo: 0 };

/** Calcula los incrementos aleatorios de un punto del contorno de un gálibo, en el lado de la curva dado (null en una recta). */
export type CalculoAleatorio = (punto: ReglasEnPunto, galibo: GaliboResuelto, lado: Lado | null) => IncrementosAleatorios;

/** La clase del punto para K: el PT, los demás con h > h_c0 y los demás con h ≤ h_c0. */
function clasePuntoK(punto: ReglasEnPunto, hc0: number): PuntoK {
  if (punto.esPT) return 'pt';
  return punto.cota > hc0 ? 'otros_altos' : 'otros_bajos';
}

export function calculoAleatorio(c: ConfiguracionAleatoria): CalculoAleatorio {
  const parametroOscilacion = c.expresionOscilacion === 'peralte' ? 'T_osc' : 'T_osc_alfa';
  const oscilacion = { a: c.via.exterior[parametroOscilacion]!, i: c.via.interior[parametroOscilacion]! };

  return (punto, galibo, lado) => {
    const caja = { L: galibo.datos.L, s0: punto.s0, hc0: galibo.datos.hc0 };
    const via = c.via[lado ?? 'exterior'];
    const clase = clasePuntoK(punto, caja.hc0);
    const K = (direccion: DireccionK) => c.K[direccion][clase];
    const contados = (terminos: readonly Termino[]): TerminoContado[] => terminos.map((t) => ({ ...t, cuenta: CUENTA[c.metodo](t) }));
    const combinar = (direccion: DireccionK, terminos: readonly TerminoContado[]) => COMBINACION[c.metodo](terminos.filter((t) => t.cuenta), K(direccion));
    const terminosLaterales = punto.b === 0 ? [] : contados(fenomenosLaterales({
      h: punto.cota, caja, lado, expresionOscilacion: c.expresionOscilacion, oscilacion,
      // si el proyecto sustituye T_voie, su valor manda sobre el del tipo de vía
      Tvoie: c.desplazamientoViaManual ?? via.T_voie!, TD: via.T_D!, Tcharge: via.T_charge!, Tsusp: via.T_susp!,
    }));
    const vertical = fenomenosVerticales({
      caja, lado, expuestoArriba: punto.expuestoArriba, expuestoAbajo: punto.expuestoAbajo, esPT: punto.esPT, b: Math.abs(punto.b),
      peralteNegativo: c.peralteNegativo, expresionOscilacion: c.expresionOscilacion, oscilacion,
      TD: via.T_D!, Tcharge: via.T_charge!, Tsusp: via.T_susp!, TNo: via.T_No!,
      // los obstáculos solidarios a la vía solo los hay en las partes bajas
      TNu: galibo.tipo === 'partes_bajas' && c.obstaculosSolidarios ? via.T_Nu_a! : via.T_Nu_na!,
    });
    const arriba = contados(vertical.arriba);
    const abajo = contados(vertical.abajo);
    return {
      lateral: combinar('lateral', terminosLaterales),
      arriba: combinar('vertical', arriba),
      abajo: combinar('vertical', abajo),
      detalle: { metodo: c.metodo, K: c.metodo === 'nominal' ? { lateral: null, vertical: null } : { lateral: K('lateral'), vertical: K('vertical') }, lateral: terminosLaterales, arriba, abajo },
    };
  };
}
