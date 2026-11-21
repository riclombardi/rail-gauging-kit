// Los efectos cuasiestáticos en el gálibo de implantación (SPEC.md, sección 6): el envoltorio de las fórmulas de `efectosCuasiestaticos`. Toma el
// peralte y la insuficiencia de peralte de la sección, en milímetros, y los datos D₀ e I₀ del gálibo, y da, para cada punto, el incremento lateral y el
// vertical (en el PT, hacia arriba) que se suman al resto de desplazamientos cuando no hay combinación de efectos cuasiestáticos y aleatorios.
// Funciones puras.
import { efectoLateral, efectoVertical, inclinaciones, type Inclinaciones, type LadoCaja } from '../efectosCuasiestaticos/efectos';
import type { ReglasEnPunto } from '../galibos/reglasEnPuntos';
import type { GaliboResuelto } from '../galibos/resuelto';
import type { EntradaCalculo } from './entrada';

export interface IncrementosCuasiestaticos {
  readonly lateral: number;
  readonly arriba: number;
}

export const SIN_CUASIESTATICOS: IncrementosCuasiestaticos = { lateral: 0, arriba: 0 };

/** Calcula los efectos cuasiestáticos de un punto del contorno de un gálibo, que está en un lado del eje de vía. */
export type CalculoCuasiestatico = (punto: ReglasEnPunto, galibo: GaliboResuelto, lado: LadoCaja) => IncrementosCuasiestaticos;

export function calculoCuasiestatico(entrada: EntradaCalculo): CalculoCuasiestatico {
  const lados: Inclinaciones = inclinaciones(entrada.interior, entrada.peralte);
  const D = Math.abs(entrada.peralte) / 1000; // el exceso de peralte con el vehículo parado es el peralte, en valor absoluto
  const I = entrada.insuficienciaPeralte / 1000;
  return (punto, galibo, lado) => {
    const caja = { L: galibo.datos.L, s0: punto.s0, hc0: galibo.datos.hc0, D0: galibo.datos.D0, I0: galibo.datos.I0 };
    const e = { caja, inclinaciones: lados, lado, D, I };
    return {
      lateral: punto.b === 0 ? 0 : efectoLateral(e, punto.cota),
      // los efectos verticales solo cuentan en el PT, en su vértice que sube
      arriba: punto.esPT && punto.expuestoArriba ? efectoVertical(e, Math.abs(punto.b)) : 0,
    };
  };
}
