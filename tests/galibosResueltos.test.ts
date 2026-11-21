import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolverDatos, resolverSalientes, resolverVerticales, valorKh, valorSaliente, valorSalienteVertical } from '../src/core/galibos/cinematica';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import type { ColeccionGalibos } from '../src/core/galibos/modelo';
import { crearBibliotecaGalibos, type IdGalibo } from '../src/core/galibos/resuelto';

const TEXTO = readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8');
function coleccion(): ColeccionGalibos {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}
const indice = (c: ColeccionGalibos, tipo: string, nombre: string) => c.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre);
const resuelto = (c: ColeccionGalibos, tipo: IdGalibo['tipo'], nombre: string) => crearBibliotecaGalibos(c).resolver({ tipo, nombre })!;

describe('gálibo resuelto', () => {
  it('un gálibo con todo propio se resuelve a sus propios datos, y lleva sus puntos y su tipo', () => {
    const c = coleccion();
    const g1 = resuelto(c, 'partes_altas', 'G1');
    expect(g1).toMatchObject({ nombre: 'G1', tipo: 'partes_altas' });
    expect(g1.datos.lnom).toBe(1.435);
    expect(g1.puntos).toBe(c.galibos[indice(c, 'partes_altas', 'G1')]!.puntos);
    expect(g1.kh).toBeUndefined();
  });

  it('las referencias de datos, de salientes y de salientes verticales se siguen: el resultado no tiene ninguna', () => {
    const c = coleccion();
    const g2 = resuelto(c, 'partes_altas', 'G2'); // todo por referencia a G1
    const g1 = resuelto(c, 'partes_altas', 'G1');
    expect(g2.datos).toBe(g1.datos);
    expect(g2.salientes).toBe(g1.salientes);
    expect(g2.salientes_verticales).toBe(g1.salientes_verticales);
    for (const g of crearBibliotecaGalibos(c).todos()) {
      expect('mismos_datos_que' in g.datos, g.nombre).toBe(false);
      expect('mismos_salientes_que' in g.salientes, g.nombre).toBe(false);
      if (g.salientes_verticales) expect('mismos_salientes_verticales_que' in g.salientes_verticales, g.nombre).toBe(false);
    }
  });

  it('cada referencia es independiente de las demás: GEI3 toma datos de GEI1, salientes de GI3 y sus propias k_h', () => {
    const c = coleccion();
    const gei3 = resuelto(c, 'partes_bajas', 'GEI3');
    expect(gei3.datos.lnom).toBe(1.668);
    expect(gei3.salientes).toBe(resuelto(c, 'partes_bajas', 'GI3').salientes);
    expect(gei3.salientes_verticales).toBe(resuelto(c, 'partes_bajas', 'GI1').salientes_verticales);
    expect(gei3.kh).toBe(c.galibos[indice(c, 'partes_bajas', 'GEI3')]!.reglas.kh); // la tabla de k_h es siempre la del propio gálibo
  });

  it('el pantógrafo no tiene salientes verticales, y los de partes bajas solo el inferior', () => {
    const base = { ...coleccion() };
    const conPantografo: ColeccionGalibos = { ...base, galibos: [...base.galibos, { ...base.galibos[0]!, nombre: 'P', tipo: 'pantografo', reglas: { datos: base.galibos[0]!.reglas.datos, salientes: base.galibos[0]!.reglas.salientes } }] };
    expect(crearBibliotecaGalibos(conPantografo).resolver({ tipo: 'pantografo', nombre: 'P' })!.salientes_verticales).toBeUndefined();
    expect(Object.keys(resuelto(coleccion(), 'partes_bajas', 'GI1').salientes_verticales!)).toEqual(['inferior']);
  });

  it('un gálibo que no existe, o con una referencia que no se resuelve, da null y se deja fuera de la lista', () => {
    const c = coleccion();
    expect(crearBibliotecaGalibos(c).resolver({ tipo: 'partes_altas', nombre: 'no existe' })).toBeNull();
    expect(crearBibliotecaGalibos(c).resolver({ tipo: 'partes_bajas', nombre: 'G1' })).toBeNull(); // G1 es de partes altas
    const sinG1: ColeccionGalibos = { ...c, galibos: c.galibos.filter((g) => !(g.tipo === 'partes_altas' && g.nombre === 'G1')) };
    expect(crearBibliotecaGalibos(sinG1).resolver({ tipo: 'partes_altas', nombre: 'G2' })).toBeNull(); // su G1 ya no existe
    // todos los de partes altas toman de G1 sus salientes verticales, así que ninguno se puede resolver sin él; los de partes bajas, sí
    expect(crearBibliotecaGalibos(sinG1).todos().filter((g) => g.tipo === 'partes_altas')).toEqual([]);
    expect(crearBibliotecaGalibos(sinG1).todos().filter((g) => g.tipo === 'partes_bajas')).toHaveLength(7);
    expect(crearBibliotecaGalibos(c).todos()).toHaveLength(c.galibos.length);
  });

  it('con una referencia a otra referencia (una cadena que solo un fichero puede traer), tampoco se resuelve', () => {
    const c = coleccion();
    const cadena: ColeccionGalibos = { ...c, galibos: c.galibos.map((g) => (g.tipo === 'partes_altas' && g.nombre === 'G1' ? { ...g, reglas: { ...g.reglas, datos: { mismos_datos_que: 'GA' } } } : g)) };
    const biblioteca = crearBibliotecaGalibos(cadena);
    expect(biblioteca.resolver({ tipo: 'partes_altas', nombre: 'G1' })!.datos.lnom).toBe(1.435); // G1 remite a GA, que tiene datos propios
    expect(biblioteca.resolver({ tipo: 'partes_altas', nombre: 'G2' })).toBeNull(); // G2 remite a G1, que ahora es una referencia
  });

  it('da los mismos resultados que resolver cada parte por separado: k_h, salientes laterales y verticales de GA y de un gálibo que le hace referencia', () => {
    const c = coleccion();
    for (const nombre of ['GA', 'GB', 'GEB16']) {
      const i = indice(c, 'partes_altas', nombre);
      const g = resuelto(c, 'partes_altas', nombre);
      const datos = resolverDatos(c, i);
      const laterales = resolverSalientes(c, i);
      const verticales = resolverVerticales(c, i);
      if (!datos.ok || !laterales.ok || !verticales.ok) throw new Error('no se resuelve');
      expect(g.datos).toEqual(datos.datos);
      for (const h of [0.4, 1.17, 3.25, 3.6, 3.88, 4.2]) {
        for (const R of [150, 249, 250, 1000]) {
          for (const curva of ['interior', 'exterior'] as const) expect(valorSaliente(g.salientes, g.kh, curva, R, h)).toBe(valorSaliente(laterales.tabla, c.galibos[i]!.reglas.kh, curva, R, h));
        }
        expect(valorSalienteVertical(g.salientes_verticales!, 'inferior', 800, h)).toBe(valorSalienteVertical(verticales.tabla, 'inferior', 800, h));
        if (g.kh) expect(valorKh(g.kh, h)).toBe(valorKh(c.galibos[i]!.reglas.kh!, h));
      }
    }
  });

  it('no modifica la colección: resolver no copia ni cambia ningún objeto', () => {
    const c = coleccion();
    const antes = JSON.stringify(c);
    crearBibliotecaGalibos(c).todos();
    expect(JSON.stringify(c)).toBe(antes);
  });

  it('la biblioteca resuelve cada gálibo una vez y recuerda el resultado; con un nombre repetido, que solo un fichero puede traer, manda el primero', () => {
    const c = coleccion();
    const biblioteca = crearBibliotecaGalibos(c);
    const id = { tipo: 'partes_altas', nombre: 'GA' } as const;
    expect(biblioteca.resolver(id)).toBe(biblioteca.resolver({ ...id }));
    expect(biblioteca.todos()).toBe(biblioteca.todos());
    expect(biblioteca.todos().find((g) => g.nombre === 'GA' && g.tipo === 'partes_altas')).toBe(biblioteca.resolver(id));
    const g = c.galibos[indice(c, 'partes_altas', 'GA')]!;
    const repetido: ColeccionGalibos = { ...c, galibos: [...c.galibos, { ...g, puntos: [] }] };
    expect(crearBibliotecaGalibos(repetido).resolver(id)!.puntos).toBe(g.puntos);
  });
});
