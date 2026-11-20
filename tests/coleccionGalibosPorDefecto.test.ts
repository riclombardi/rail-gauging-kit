import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolverDatos, resolverSalientes, valorKh, valorSaliente } from '../src/core/galibos/cinematica';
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

  it('todos los gálibos de partes altas tienen Ic, propio o por referencia, y ninguno es opcional ahí', () => {
    const c = coleccion();
    c.galibos.forEach((g, i) => {
      if (g.tipo !== 'partes_altas') return;
      const d = resolverDatos(c, i);
      expect(d.ok && typeof d.datos.Ic === 'number' && d.datos.Ic > 0, g.nombre).toBe(true);
    });
  });

  it('no tiene problemas: puntos, datos básicos, salientes y tablas de k_h de todos los gálibos son válidos', () => {
    expect(problemasColeccion(coleccion())).toEqual([]);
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

  it('GI1 (tablas 25 y 26) y GI3 (tablas 28 y 29) son de partes bajas, sin Ic; GI2 hace referencia a GI1 y GI3 toma sus datos', () => {
    const c = coleccion();
    const i = (n: string) => c.galibos.findIndex((g) => g.tipo === 'partes_bajas' && g.nombre === n);
    const gi1 = resolverDatos(c, i('GI1'));
    expect(gi1.ok && gi1.datos).toEqual({ L: 1.5, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.2, Imax: 0.2, lnom: 1.435, lmax: 1.465, Rmin: 150, Rvmin: 500 });
    expect(c.galibos[i('GI2')]!.reglas).toEqual({ datos: { mismos_datos_que: 'GI1' }, salientes: { mismos_salientes_que: 'GI1' }, salientes_verticales: { mismos_salientes_verticales_que: 'GI1' } });
    expect(c.galibos[i('GI3')]!.reglas.datos).toEqual({ mismos_datos_que: 'GI1' });
    const t1 = resolverSalientes(c, i('GI1'));
    const t2 = resolverSalientes(c, i('GI2'));
    expect(t1.ok && t2.ok && t1.tabla === t2.tabla).toBe(true);
    if (!t1.ok) return;
    expect(valorSaliente(t1.tabla, undefined, 'interior', 1000, 0.2)).toBeCloseTo(0.0025, 12);
    expect(valorSaliente(t1.tabla, undefined, 'interior', 200, 0.2)).toBeCloseTo(0.06, 12);
    expect(valorSaliente(t1.tabla, undefined, 'exterior', 200, 0.2)).toBeCloseTo(0.07, 12);
  });

  it('GI3: k_h vale 1 por debajo de 0,25 m, (0,4 − h_CR)/0,15 hasta 0,4 m, donde vale 0, y los salientes lo llevan', () => {
    const c = coleccion();
    const i = c.galibos.findIndex((g) => g.tipo === 'partes_bajas' && g.nombre === 'GI3');
    const { kh } = c.galibos[i]!.reglas;
    const tabla = resolverSalientes(c, i);
    expect(kh && tabla.ok).toBeTruthy();
    if (!kh || !tabla.ok) return;
    expect(valorKh(kh, 0.1)).toBe(1);
    expect(valorKh(kh, 0.25)).toBeCloseTo(1, 12);
    expect(valorKh(kh, 0.325)).toBeCloseTo(0.5, 12);
    expect(valorKh(kh, 0.4)).toBeCloseTo(0, 12);
    // con kh = 1 (h_CR ≤ 0,25): 2,5/R − 2,5/R = 0 por fuera, y 50/R − 0,19 + 0,05 − 12,5/R por dentro
    expect(valorSaliente(tabla.tabla, kh, 'exterior', 1000, 0.2)).toBeCloseTo(0, 12);
    expect(valorSaliente(tabla.tabla, kh, 'interior', 200, 0.2)).toBeCloseTo(50 / 200 - 0.19 + 0.05 - 12.5 / 200, 12);
    expect(valorSaliente(tabla.tabla, kh, 'exterior', 200, 0.2)).toBeCloseTo(60 / 200 - 0.23 + 0.07 - 20 / 200, 12);
    // con kh = 0 (h_CR = 0,4): las fórmulas de GI1
    expect(valorSaliente(tabla.tabla, kh, 'exterior', 1000, 0.4)).toBeCloseTo(0.0025, 12);
  });

  it('GEI1 (tabla 30) tiene Ic y los salientes de GI1; GEI2 toma sus datos y GEI3, sus datos y los salientes de GI3', () => {
    const c = coleccion();
    const i = (n: string) => c.galibos.findIndex((g) => g.tipo === 'partes_bajas' && g.nombre === n);
    const gei1 = resolverDatos(c, i('GEI1'));
    expect(gei1.ok && gei1.datos).toEqual({ L: 1.733, D0: 0.05, I0: 0.05, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.16, Imax: 0.16, Ic: 0.175, lnom: 1.668, lmax: 1.698, Rmin: 150, Rvmin: 500 });
    expect(c.galibos[i('GEI1')]!.reglas.salientes).toEqual({ mismos_salientes_que: 'GI1' });
    expect(c.galibos[i('GEI2')]!.reglas).toEqual({ datos: { mismos_datos_que: 'GEI1' }, salientes: { mismos_salientes_que: 'GI1' }, salientes_verticales: { mismos_salientes_verticales_que: 'GI1' } });
    expect(c.galibos[i('GEI3')]!.reglas.datos).toEqual({ mismos_datos_que: 'GEI1' });
    expect(c.galibos[i('GEI3')]!.reglas.salientes).toEqual({ mismos_salientes_que: 'GI3' });
    expect(c.galibos[i('GEI3')]!.reglas.kh).toEqual(c.galibos[i('GI3')]!.reglas.kh); // la tabla de k_h no se comparte por referencia: GEI3 tiene su copia
  });

  it('GEE10 de partes bajas (tablas 32 y 33, sin Ic) y de partes altas (tablas 56 y 57, con Ic de 0,108) tienen los mismos demás datos y salientes distintos; GED10 hace referencia a GEE10 de partes altas', () => {
    const c = coleccion();
    const i = (tipo: string, n: string) => c.galibos.findIndex((g) => g.tipo === tipo && g.nombre === n);
    const datos = { L: 1.055, D0: 0.07, I0: 0.07, hc0: 0.5, s0: 0.4, eta0r: 1, Dmax: 0.12, Imax: 0.12, lnom: 1, lmax: 1.03, Rmin: 80, Rvmin: 500 };
    const bajos = resolverDatos(c, i('partes_bajas', 'GEE10'));
    const altos = resolverDatos(c, i('partes_altas', 'GEE10'));
    expect(bajos.ok && bajos.datos).toEqual(datos);
    expect(altos.ok && altos.datos).toEqual({ ...datos, Ic: 0.108 });
    const ged10 = resolverDatos(c, i('partes_altas', 'GED10'));
    expect(ged10.ok && ged10.datos.Ic).toBe(0.108);
    const baja = resolverSalientes(c, i('partes_bajas', 'GEE10'));
    const alta = resolverSalientes(c, i('partes_altas', 'GEE10'));
    if (!baja.ok || !alta.ok) throw new Error('no se resuelven');
    expect(valorSaliente(baja.tabla, undefined, 'interior', 90, 0.2)).toBeCloseTo(20 / 90 - 0.19, 12);
    expect(valorSaliente(baja.tabla, undefined, 'exterior', 90, 0.2)).toBeCloseTo(24 / 90 - 0.23, 12);
    expect(valorSaliente(baja.tabla, undefined, 'interior', 200, 0.2)).toBeCloseTo(1 / 200, 12);
    expect(valorSaliente(alta.tabla, undefined, 'interior', 90, 4)).toBeCloseTo(20 / 90 - 0.185, 12);
    expect(valorSaliente(alta.tabla, undefined, 'exterior', 90, 4)).toBeCloseTo(24 / 90 - 0.225, 12);
    expect(valorSaliente(alta.tabla, undefined, 'exterior', 200, 4)).toBeCloseTo(1.5 / 200, 12);
    expect(c.galibos[i('partes_altas', 'GED10')]!.reglas).toMatchObject({ datos: { mismos_datos_que: 'GEE10' }, salientes: { mismos_salientes_que: 'GEE10' } });
    expect(resolverSalientes(c, i('partes_altas', 'GED10'))).toEqual(alta);
  });
});
