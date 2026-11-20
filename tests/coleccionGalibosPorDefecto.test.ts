import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolverDatos, resolverSalientes } from '../src/core/galibos/cinematica';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import { problemasColeccion } from '../src/core/galibos/validacion';

// La colección que abre la aplicación (`datos/coleccion-galibos.gauge.json`). Los valores concretos los edita la
// persona que mantiene la biblioteca, así que aquí solo se comprueba que es una colección válida y que se resuelve.
// Las pruebas de los cálculos y las ediciones usan su propia copia fija, en `tests/datos/`.
const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');

function coleccion() {
  const lectura = leerColeccionGalibos(TEXTO);
  if (!lectura.ok) throw new Error(JSON.stringify(lectura.errores));
  return lectura.coleccion;
}

describe('colección de gálibos que abre la aplicación', () => {
  it('se lee, y volver a guardarla da el mismo fichero', () => {
    expect(serializarColeccionGalibos(coleccion())).toBe(TEXTO);
  });

  it('los puntos de todos los gálibos son válidos, y los únicos problemas son los datos y salientes que aún faltan en los gálibos nuevos', () => {
    const c = coleccion();
    const pendientes = ['GEE10', 'GED10', 'GI1', 'GI2', 'GI3', 'GEI1', 'GEI2', 'GEI3'];
    const problemas = problemasColeccion(c);
    for (const p of problemas) {
      expect(pendientes, p.codigo).toContain(c.galibos[p.donde.galibo ?? -1]?.nombre);
      expect(['dato_no_positivo', 'salientes_limite_fuera_de_rango'], p.codigo).toContain(p.codigo);
    }
    // los gálibos que ya tenían todos sus datos (los de partes altas anteriores) no tienen ningún problema
    const conDatos = c.galibos.map((g, i) => [g, i] as const).filter(([g]) => !(pendientes.includes(g.nombre)));
    for (const [g, i] of conDatos) expect(problemas.filter((p) => p.donde.galibo === i), g.nombre).toEqual([]);
  });

  it('GEE10 existe dos veces, una de partes altas y otra de partes bajas, y no se cuenta como nombre repetido', () => {
    const c = coleccion();
    expect(c.galibos.filter((g) => g.nombre === 'GEE10').map((g) => g.tipo)).toEqual(['partes_altas', 'partes_bajas']);
    expect(problemasColeccion(c).filter((p) => p.codigo === 'galibo_repetido')).toEqual([]);
  });

  it('las referencias de datos y de salientes se resuelven en todos los gálibos', () => {
    const c = coleccion();
    c.galibos.forEach((g, i) => {
      expect(resolverDatos(c, i).ok, g.nombre).toBe(true);
      expect(resolverSalientes(c, i).ok, g.nombre).toBe(true);
    });
  });
});
