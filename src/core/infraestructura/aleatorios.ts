// Random phenomena in the installation gauge (SPEC.md, section 6): the wrapper of the formulas of `fenomenosAleatorios`. It obtains the values of the
// track parameters of a section, decides which terms count according to the project options and combines them according to the calculation method:
// arithmetic sum in the nominal one; quadratic sum multiplied by the safety coefficient K in the limit one; and like the limit one, without the track
// displacements (T_voie, T_N and T_D), in verification. Pure functions.
import { fenomenosLaterales } from '../fenomenosAleatorios/horizontales';
import type { ExpresionOscilacion, Lado, Termino } from '../fenomenosAleatorios/modelo';
import { fenomenosVerticales } from '../fenomenosAleatorios/verticales';
import type { ReglasEnPunto } from '../galibos/reglasEnPuntos';
import type { GaliboResuelto } from '../galibos/resuelto';
import { prepararConsulta } from '../parametrosVia/consulta';
import type { DireccionK, GrupoParametrosVia, PuntoK } from '../parametrosVia/modelo';
import type { Metodo, ProyectoInfraestructura, SeccionInfraestructura } from './modelo';

/** The track parameters used by the random phenomena. */
const PARAMETROS = ['T_voie', 'T_No', 'T_Nu_a', 'T_Nu_na', 'T_D', 'T_osc', 'T_osc_alfa', 'T_charge', 'T_susp'] as const;

export type ValoresVia = Readonly<Record<string, number>>;

/**
 * The track parameters resolved for a section, with the side of the curve on the inside and on the outside (only T_osc and T_osc_alfa depend on it in
 * the example groups).
 */
export interface ViaDeSeccion {
  readonly interior: ValoresVia;
  readonly exterior: ValoresVia;
}

export type ResolucionVia = { ok: true; via: ViaDeSeccion } | { ok: false; parametro: string };

/**
 * The track parameters of a section, according to its track type and its speed. Fails with the first parameter that does not resolve. If the project
 * overrides T_voie (`sustituyeTvoie`), the group does not have to provide it.
 */
export function resolverVia(grupo: GrupoParametrosVia, seccion: SeccionInfraestructura, sustituyeTvoie = false): ResolucionVia {
  const consulta = prepararConsulta(grupo);
  const resolver = (lado: Lado) => consulta.resolverEscenario({ tipo_via: seccion.tipo_via, V: seccion.velocidad, lado }).valores;
  const via = { interior: resolver('interior'), exterior: resolver('exterior') };
  const falta = PARAMETROS.find((p) => !(sustituyeTvoie && p === 'T_voie') && (via.interior[p] === undefined || via.exterior[p] === undefined));
  return falta === undefined ? { ok: true, via } : { ok: false, parametro: falta };
}

/** Everything the calculation of the random phenomena needs from a project and one of its sections. */
export interface ConfiguracionAleatoria {
  readonly metodo: Metodo;
  readonly expresionOscilacion: ExpresionOscilacion;
  /** T_voie in metres, if the project overrides it in all sections (whatever their track type), or null if it is taken from the track parameters. */
  readonly desplazamientoViaManual: number | null;
  readonly obstaculosSolidarios: boolean;
  /** Whether the cant of the section is negative (the body tilted towards the outside). */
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

/** Which terms enter the combination of each method: all of them, except in verification, which does not take track displacements into account. */
const CUENTA: Readonly<Record<Metodo, (t: Termino) => boolean>> = {
  nominal: () => true,
  limite: () => true,
  verificacion: (t) => !t.deVia,
};

/** How the terms that count in one direction are combined in each method, with the safety coefficient K of that direction and that point. */
const COMBINACION: Readonly<Record<Metodo, (terminos: readonly Termino[], K: number) => number>> = {
  nominal: (terminos) => suma(terminos),
  limite: (terminos, K) => K * sumaCuadratica(terminos),
  verificacion: (terminos, K) => K * sumaCuadratica(terminos),
};

/** A term with the flag of whether it counts in the combination of the method (in verification, track displacements do not count). */
export interface TerminoContado extends Termino {
  readonly cuenta: boolean;
}

/** What the random increment of a point comes from: the method, K in each direction (null in the nominal one, which does not use it) and the terms of each direction. */
export interface DetalleAleatorio {
  readonly metodo: Metodo;
  readonly K: { readonly lateral: number | null; readonly vertical: number | null };
  readonly lateral: readonly TerminoContado[];
  readonly arriba: readonly TerminoContado[];
  readonly abajo: readonly TerminoContado[];
}

/** The random increments of a point: the lateral one (outwards, on each side) and the vertical one upwards and downwards, in metres, with their detail if any. */
export interface IncrementosAleatorios {
  readonly lateral: number;
  readonly arriba: number;
  readonly abajo: number;
  readonly detalle?: DetalleAleatorio;
}

export const SIN_INCREMENTOS: IncrementosAleatorios = { lateral: 0, arriba: 0, abajo: 0 };

/** Calculates the random increments of a point of the contour of a gauge, on the given side of the curve (null on a straight). */
export type CalculoAleatorio = (punto: ReglasEnPunto, galibo: GaliboResuelto, lado: Lado | null) => IncrementosAleatorios;

/** The class of the point for K: the PT, the others with h > h_c0 and the others with h ≤ h_c0. */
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
      // if the project overrides T_voie, its value takes precedence over that of the track type
      Tvoie: c.desplazamientoViaManual ?? via.T_voie!, TD: via.T_D!, Tcharge: via.T_charge!, Tsusp: via.T_susp!,
    }));
    const vertical = fenomenosVerticales({
      caja, lado, expuestoArriba: punto.expuestoArriba, expuestoAbajo: punto.expuestoAbajo, esPT: punto.esPT, b: Math.abs(punto.b),
      peralteNegativo: c.peralteNegativo, expresionOscilacion: c.expresionOscilacion, oscilacion,
      TD: via.T_D!, Tcharge: via.T_charge!, Tsusp: via.T_susp!, TNo: via.T_No!,
      // obstacles attached to the track only exist in the lower parts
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
