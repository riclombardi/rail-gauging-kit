import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { activarDependencia } from '../src/core/parametrosVia/edicion';
import { leerColeccion } from '../src/core/parametrosVia/fichero';
import type { GrupoParametrosVia } from '../src/core/parametrosVia/modelo';
import { disposicion } from '../src/core/parametrosVia/rejilla';

function standard(): GrupoParametrosVia {
  const l = leerColeccion(readFileSync(new URL('../datos/default.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion.grupos[0]!;
}

const deParametro = (c: GrupoParametrosVia, id: string) => disposicion(c).parametros.find((p) => p.parametro.id === id)!;
/** Rectangles as [row, column, rows, columns, value]. */
const cajas = (c: GrupoParametrosVia, id: string) => deParametro(c, id).rectangulos.map((r) => [r.fila, r.columna, r.filas, r.columnas, r.valor]);

describe('columns and headers', () => {
  it('six columns: three track types times two sides', () => {
    const d = disposicion(standard());
    expect(d.columnas).toHaveLength(6);
    expect(d.columnas[3]).toEqual(['balasto_bueno', 'exterior']);
    expect(d.cabeceras[0]!.map((c) => [c.valor, c.columnas])).toEqual([['balasto_mal', 2], ['balasto_bueno', 2], ['sin_balasto', 2]]);
    expect(d.cabeceras[1]!.map((c) => c.valor)).toEqual(['interior', 'exterior', 'interior', 'exterior', 'interior', 'exterior']);
  });
});

describe('celdas combinadas', () => {
  it('a parameter without dependencies is one cell over the six columns', () => {
    expect(cajas(standard(), 'T_charge')).toEqual([[0, 0, 1, 6, 0.77]]);
    expect(deParametro(standard(), 'T_charge').depende).toEqual(new Set());
  });

  it('T_voie: one cell for the two kinds of ballast and another, on the right, for no ballast', () => {
    expect(cajas(standard(), 'T_voie')).toEqual([[0, 0, 1, 4, 0.025], [0, 4, 1, 2, 0.005]]);
  });

  it('T_osc: one cell per column', () => {
    expect(cajas(standard(), 'T_osc').map((c) => c[4])).toEqual([0.013, 0.065, 0.007, 0.039, 0.007, 0.039]);
  });

  it('T_D: two rows of segments and no ballast, on the right, merged vertically', () => {
    const d = deParametro(standard(), 'T_D');
    expect(d.filas).toBe(2);
    expect(d.criterioTramos).toBe('V');
    expect(d.tramos).toEqual([
      { desde: 0, desdeIncluido: true, hasta: 80, incluido: true },
      { desde: 80, desdeIncluido: false, hasta: null, incluido: true },
    ]);
    expect(cajas(standard(), 'T_D')).toEqual([[0, 0, 1, 4, 0.02], [0, 4, 2, 2, 0.005], [1, 0, 1, 4, 0.015]]);
    expect(d.depende).toEqual(new Set(['tipo_via', 'V']));
  });

  it('a parameter that only depends on the side repeats its value in each track type, with the same path', () => {
    const c = activarDependencia(standard(), 'T_charge', 'lado');
    const r = deParametro(c, 'T_charge').rectangulos;
    expect(r.map((x) => [x.columna, x.columnas])).toEqual([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]);
    expect(r[0]!.camino).toEqual(r[2]!.camino);
  });

  it('each rectangle carries the path of its leaf, to edit it', () => {
    expect(deParametro(standard(), 'T_D').rectangulos[2]!.camino).toEqual([{ criterio: 'tipo_via', rama: 0 }, { criterio: 'V', tramo: 1 }]);
  });
});

describe('trees that cannot be drawn', () => {
  it('a tree with gaps is not drawn and says so', () => {
    const c = standard();
    const roto: GrupoParametrosVia = {
      ...c,
      parametros: c.parametros.map((p) => (p.id === 'T_voie' ? { ...p, arbol: { criterio: 'tipo_via', ramas: [{ valores: ['sin_balasto'], arbol: { valor: 1 } }] } } : p)),
    };
    expect(deParametro(roto, 'T_voie')).toMatchObject({ problema: 'arbol_no_representable', rectangulos: [] });
  });
});
