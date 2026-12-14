import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { reglasEnPuntos } from '../src/core/galibos/reglasEnPuntos';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';

const l = leerColeccionGalibos(readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;
/** The exposure of each point as text: `A` upwards, `V` downwards, `.` none. */
const exposicion = (g: GaliboResuelto) => reglasEnPuntos(g).map((r) => (r.expuestoArriba ? 'A' : '') + (r.expuestoAbajo ? 'V' : '') || '.');
const conPuntos = (g: GaliboResuelto, puntos: readonly { b: number; h: number }[]): GaliboResuelto => ({ ...g, puntos });

describe('rules matrix per point: exposure', () => {
  it('G1: the first point faces downwards, points 2 and 3 (the ledge) too, the others and the axis one upwards', () => {
    // points: 1 (1,62; 0,4), 2 (1,62; 1,17), 3 (1,645; 1,17), 4 (1,645; 3,25), 5, 6, 7 and the axis one (0; 4,31)
    expect(exposicion(galibo('partes_altas', 'G1'))).toEqual(['V', 'V', 'V', 'A', 'A', 'A', 'A', 'A']);
  });

  it('GHE16 has two more points facing downwards and GEE10, a single point facing downwards and the rest upwards', () => {
    expect(exposicion(galibo('partes_altas', 'GHE16'))).toEqual(['V', 'V', 'V', 'V', 'V', 'A', 'A', 'A', 'A', 'A']);
    expect(exposicion(galibo('partes_altas', 'GEE10'))).toEqual(['V', 'A', 'A', 'A', 'A']);
  });

  it('in the lower parts all the points are exposed downwards and none upwards', () => {
    for (const nombre of ['GI1', 'GI3', 'GEI1', 'GEE10']) {
      for (const r of reglasEnPuntos(galibo('partes_bajas', nombre))) expect([r.expuestoArriba, r.expuestoAbajo]).toEqual([false, true]);
    }
  });

  it('if b decreases towards both sides, the point is exposed upwards and downwards, and is still a single entry', () => {
    const punta = conPuntos(galibo('partes_altas', 'G1'), [{ b: 1, h: 0.4 }, { b: 1.5, h: 1 }, { b: 1, h: 2 }, { b: 0.5, h: 2.5 }]);
    const r = reglasEnPuntos(punta);
    expect(r).toHaveLength(5); // four points and the axis one
    expect(exposicion(punta)).toEqual(['V', 'AV', 'A', 'A', 'A']);
  });

  it('if b is constant towards one side, it is only exposed towards it if on the opposite one it increases', () => {
    // 1 (1; 0,4) 2 (1; 1) 3 (1; 2) 4 (1,5; 2) 5 (1,5; 3): point 2 has constant b on both sides; point 3, constant downwards and increasing upwards
    // (it stays downwards); point 4 has constant b upwards and decreases downwards (it is not upwards)
    const g = conPuntos(galibo('partes_altas', 'G1'), [{ b: 1, h: 0.4 }, { b: 1, h: 1 }, { b: 1, h: 2 }, { b: 1.5, h: 2 }, { b: 1.5, h: 3 }]);
    expect(exposicion(g).slice(0, 5)).toEqual(['V', '.', 'V', 'V', 'A']); // the last stored point goes up to the axis one (b = 0)
  });

  it('each point carries the rules of its height: k_h of GA and its coordinate b', () => {
    const r = reglasEnPuntos(galibo('partes_altas', 'GA'));
    expect(r[1]!.b).toBe(1.62);
    expect(r[1]!.cota).toBe(1.17);
    expect(r[1]!.kh).toBe(0);
    expect(r.at(-1)!.b).toBe(0);
    expect(r.at(-1)!.kh).toBe(1);
  });
});
