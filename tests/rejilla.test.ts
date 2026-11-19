import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { activarDependencia } from '../src/core/parametrosVia/edicion';
import { leerColeccion } from '../src/core/parametrosVia/fichero';
import type { GrupoParametrosVia } from '../src/core/parametrosVia/modelo';
import { disposicion } from '../src/core/parametrosVia/rejilla';

function standard(): GrupoParametrosVia {
  const l = leerColeccion(readFileSync(new URL('../datos/coleccion-standard.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion.grupos[0]!;
}

const deParametro = (c: GrupoParametrosVia, id: string) => disposicion(c).parametros.find((p) => p.parametro.id === id)!;
/** Rectángulos como [fila, columna, filas, columnas, valor]. */
const cajas = (c: GrupoParametrosVia, id: string) => deParametro(c, id).rectangulos.map((r) => [r.fila, r.columna, r.filas, r.columnas, r.valor]);

describe('columnas y cabeceras', () => {
  it('seis columnas: tres tipos de vía por dos lados', () => {
    const d = disposicion(standard());
    expect(d.columnas).toHaveLength(6);
    expect(d.columnas[3]).toEqual(['balasto_bueno', 'exterior']);
    expect(d.cabeceras[0]!.map((c) => [c.nombre, c.columnas])).toEqual([['Balasto mal estado', 2], ['Balasto buen estado', 2], ['Sin balasto', 2]]);
    expect(d.cabeceras[1]!.map((c) => c.nombre)).toEqual(['Interior', 'Exterior', 'Interior', 'Exterior', 'Interior', 'Exterior']);
  });
});

describe('celdas combinadas', () => {
  it('un parámetro sin dependencias es una celda sobre las seis columnas', () => {
    expect(cajas(standard(), 'T_charge')).toEqual([[0, 0, 1, 6, 0.77]]);
    expect(deParametro(standard(), 'T_charge').depende).toEqual(new Set());
  });

  it('T_voie: una celda para las dos clases de balasto y otra, a la derecha, para sin balasto', () => {
    expect(cajas(standard(), 'T_voie')).toEqual([[0, 0, 1, 4, 0.025], [0, 4, 1, 2, 0.005]]);
  });

  it('T_osc: una celda por columna', () => {
    expect(cajas(standard(), 'T_osc').map((c) => c[4])).toEqual([0.013, 0.065, 0.007, 0.039, 0.007, 0.039]);
  });

  it('T_D: dos filas de tramos y sin balasto, a la derecha, combinado en vertical', () => {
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

  it('un parámetro que solo depende del lado repite su valor en cada tipo de vía, con el mismo camino', () => {
    const c = activarDependencia(standard(), 'T_charge', 'lado');
    const r = deParametro(c, 'T_charge').rectangulos;
    expect(r.map((x) => [x.columna, x.columnas])).toEqual([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]);
    expect(r[0]!.camino).toEqual(r[2]!.camino);
  });

  it('cada rectángulo lleva el camino de su hoja, para editarla', () => {
    expect(deParametro(standard(), 'T_D').rectangulos[2]!.camino).toEqual([{ criterio: 'tipo_via', rama: 0 }, { criterio: 'V', tramo: 1 }]);
  });
});

describe('árboles que no se pueden dibujar', () => {
  it('un árbol con huecos no se dibuja y lo indica', () => {
    const c = standard();
    const roto: GrupoParametrosVia = {
      ...c,
      parametros: c.parametros.map((p) => (p.id === 'T_voie' ? { ...p, arbol: { criterio: 'tipo_via', ramas: [{ valores: ['sin_balasto'], arbol: { valor: 1 } }] } } : p)),
    };
    expect(deParametro(roto, 'T_voie')).toMatchObject({ problema: 'arbol_no_representable', rectangulos: [] });
  });
});
