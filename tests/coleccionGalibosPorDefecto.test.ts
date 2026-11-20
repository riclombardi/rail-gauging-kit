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

  it('no tiene problemas: todos los gálibos tienen puntos, datos, salientes y tabla de k_h válidos', () => {
    expect(problemasColeccion(coleccion())).toEqual([]);
  });

  it('las referencias de datos y de salientes se resuelven en todos los gálibos', () => {
    const c = coleccion();
    c.galibos.forEach((g, i) => {
      expect(resolverDatos(c, i).ok, g.nombre).toBe(true);
      expect(resolverSalientes(c, i).ok, g.nombre).toBe(true);
    });
  });
});
