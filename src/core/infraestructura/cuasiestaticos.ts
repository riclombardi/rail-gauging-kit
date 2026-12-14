// Quasi-static effects in the installation gauge (SPEC.md, section 6): the wrapper of the formulas of `efectosCuasiestaticos`. It takes the cant and
// the cant deficiency of the section, in millimetres, and the data D₀ and I₀ of the gauge, and gives, for each point, the lateral and vertical
// increment (at the PT, upwards) that are added to the rest of the displacements when there is no combination of quasi-static and random effects.
// Pure functions.
import { efectoLateral, efectoVertical, inclinaciones, type Inclinaciones, type LadoCaja } from '../efectosCuasiestaticos/efectos';
import type { ReglasEnPunto } from '../galibos/reglasEnPuntos';
import type { GaliboResuelto } from '../galibos/resuelto';
import type { EntradaCalculo } from './entrada';

export interface IncrementosCuasiestaticos {
  readonly lateral: number;
  readonly arriba: number;
}

export const SIN_CUASIESTATICOS: IncrementosCuasiestaticos = { lateral: 0, arriba: 0 };

/** Calculates the quasi-static effects of a point of the contour of a gauge, which is on one side of the track axis. */
export type CalculoCuasiestatico = (punto: ReglasEnPunto, galibo: GaliboResuelto, lado: LadoCaja) => IncrementosCuasiestaticos;

export function calculoCuasiestatico(entrada: EntradaCalculo): CalculoCuasiestatico {
  const lados: Inclinaciones = inclinaciones(entrada.interior, entrada.peralte);
  const D = Math.abs(entrada.peralte) / 1000; // the cant excess with the vehicle stopped is the cant, in absolute value
  const I = entrada.insuficienciaPeralte / 1000;
  return (punto, galibo, lado) => {
    const caja = { L: galibo.datos.L, s0: punto.s0, hc0: galibo.datos.hc0, D0: galibo.datos.D0, I0: galibo.datos.I0 };
    const e = { caja, inclinaciones: lados, lado, D, I };
    return {
      lateral: punto.b === 0 ? 0 : efectoLateral(e, punto.cota),
      // the vertical effects only count at the PT, at its upward-moving vertex
      arriba: punto.esPT && punto.expuestoArriba ? efectoVertical(e, Math.abs(punto.b)) : 0,
    };
  };
}
