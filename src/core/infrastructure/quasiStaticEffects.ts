// Quasi-static effects in the installation gauge (SPEC.md, section 6): the wrapper of the formulas of `quasiStaticEffects`. It takes the cant and
// the cant deficiency of the section, in millimetres, and the data D₀ and I₀ of the gauge, and gives, for each point, the lateral and vertical
// increment (at the PT, upwards) that are added to the rest of the displacements, whether or not they are combined with the random ones
// (`effectsCombination`). Pure functions.
import { lateralEffect, verticalEffect, tilts, type Tilts, type CarbodySide } from '../quasiStaticEffects/effects';
import type { RulesAtPoint } from '../gauges/rulesAtPoints';
import type { ResolvedGauge } from '../gauges/resolved';
import type { CalculationInput } from './input';

export interface QuasiStaticIncrements {
  readonly lateral: number;
  readonly up: number;
}

export const NO_QUASI_STATIC: QuasiStaticIncrements = { lateral: 0, up: 0 };

/** Calculates the quasi-static effects of a point of the contour of a gauge, which is on one side of the track axis. */
export type QuasiStaticCalculation = (point: RulesAtPoint, gauge: ResolvedGauge, side: CarbodySide) => QuasiStaticIncrements;

export function quasiStaticCalculation(input: CalculationInput): QuasiStaticCalculation {
  const sides: Tilts = tilts(input.inside, input.cant);
  const D = Math.abs(input.cant) / 1000; // the cant excess with the vehicle stopped is the cant, in absolute value
  const I = input.cantDeficiency / 1000;
  return (point, gauge, side) => {
    const carbody = { L: gauge.data.L, s0: point.s0, hc0: gauge.data.hc0, D0: gauge.data.D0, I0: gauge.data.I0 };
    const e = { carbody, tilts: sides, side, D, I };
    return {
      lateral: point.b === 0 ? 0 : lateralEffect(e, point.elevation),
      // the vertical effects only count at the PT, at its upward-moving vertex
      up: point.isPT && point.exposedUp ? verticalEffect(e, Math.abs(point.b)) : 0,
    };
  };
}
