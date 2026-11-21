import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { reglasEnPuntos } from '../src/core/galibos/reglasEnPuntos';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';

const l = leerColeccionGalibos(readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;
/** La exposición de cada punto como texto: `A` hacia arriba, `V` hacia abajo, `.` ninguna. */
const exposicion = (g: GaliboResuelto) => reglasEnPuntos(g).map((r) => (r.expuestoArriba ? 'A' : '') + (r.expuestoAbajo ? 'V' : '') || '.');
const conPuntos = (g: GaliboResuelto, puntos: readonly { b: number; h: number }[]): GaliboResuelto => ({ ...g, puntos });

describe('matriz de reglas por punto: exposición', () => {
  it('G1: el primer punto mira hacia abajo, los puntos 2 y 3 (la repisa) también, los demás y el del eje hacia arriba', () => {
    // puntos: 1 (1,62; 0,4), 2 (1,62; 1,17), 3 (1,645; 1,17), 4 (1,645; 3,25), 5, 6, 7 y el del eje (0; 4,31)
    expect(exposicion(galibo('partes_altas', 'G1'))).toEqual(['V', 'V', 'V', 'A', 'A', 'A', 'A', 'A']);
  });

  it('GHE16 tiene dos puntos más hacia abajo y GEE10, un solo punto hacia abajo y el resto hacia arriba', () => {
    expect(exposicion(galibo('partes_altas', 'GHE16'))).toEqual(['V', 'V', 'V', 'V', 'V', 'A', 'A', 'A', 'A', 'A']);
    expect(exposicion(galibo('partes_altas', 'GEE10'))).toEqual(['V', 'A', 'A', 'A', 'A']);
  });

  it('en las partes bajas todos los puntos están expuestos hacia abajo y ninguno hacia arriba', () => {
    for (const nombre of ['GI1', 'GI3', 'GEI1', 'GEE10']) {
      for (const r of reglasEnPuntos(galibo('partes_bajas', nombre))) expect([r.expuestoArriba, r.expuestoAbajo]).toEqual([false, true]);
    }
  });

  it('si b se reduce hacia los dos lados, el punto está expuesto hacia arriba y hacia abajo, y sigue siendo una sola entrada', () => {
    const punta = conPuntos(galibo('partes_altas', 'G1'), [{ b: 1, h: 0.4 }, { b: 1.5, h: 1 }, { b: 1, h: 2 }, { b: 0.5, h: 2.5 }]);
    const r = reglasEnPuntos(punta);
    expect(r).toHaveLength(5); // cuatro puntos y el del eje
    expect(exposicion(punta)).toEqual(['V', 'AV', 'A', 'A', 'A']);
  });

  it('si b es constante hacia un lado, solo está expuesto hacia él si por el contrario aumenta', () => {
    // 1 (1; 0,4) 2 (1; 1) 3 (1; 2) 4 (1,5; 2) 5 (1,5; 3): el 2 tiene b constante a los dos lados; el 3, constante hacia abajo y aumenta hacia arriba (queda hacia abajo);
    // el 4 tiene b constante hacia arriba y se reduce hacia abajo (no está hacia arriba)
    const g = conPuntos(galibo('partes_altas', 'G1'), [{ b: 1, h: 0.4 }, { b: 1, h: 1 }, { b: 1, h: 2 }, { b: 1.5, h: 2 }, { b: 1.5, h: 3 }]);
    expect(exposicion(g).slice(0, 5)).toEqual(['V', '.', 'V', 'V', 'A']); // el último punto guardado sube hasta el del eje (b = 0)
  });

  it('cada punto lleva las reglas de su altura: k_h de GA y su coordenada b', () => {
    const r = reglasEnPuntos(galibo('partes_altas', 'GA'));
    expect(r[1]!.b).toBe(1.62);
    expect(r[1]!.cota).toBe(1.17);
    expect(r[1]!.kh).toBe(0);
    expect(r.at(-1)!.b).toBe(0);
    expect(r.at(-1)!.kh).toBe(1);
  });
});
