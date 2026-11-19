import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGO_PARAMETROS_VIA } from '../src/core/parametrosVia/catalogo';
import { IDIOMAS, TRADUCCIONES, type ArbolTextos } from '../src/web/i18n/i18n';

/** Todas las claves de un árbol de textos, con su texto. */
function hojas(arbol: ArbolTextos, prefijo = ''): Map<string, string> {
  const resultado = new Map<string, string>();
  for (const [clave, valor] of Object.entries(arbol)) {
    const ruta = prefijo ? `${prefijo}.${clave}` : clave;
    if (typeof valor === 'string') resultado.set(ruta, valor);
    else for (const [k, v] of hojas(valor, ruta)) resultado.set(k, v);
  }
  return resultado;
}

const datosEntreLlaves = (texto: string) => [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const PARTIDA = hojas(TRADUCCIONES.es);

describe('traducciones', () => {
  it.each(IDIOMAS)('%s tiene exactamente las mismas claves que el español', (idioma) => {
    expect([...hojas(TRADUCCIONES[idioma]).keys()].sort()).toEqual([...PARTIDA.keys()].sort());
  });

  it.each(IDIOMAS)('%s usa los mismos datos entre llaves en cada texto', (idioma) => {
    const textos = hojas(TRADUCCIONES[idioma]);
    for (const [clave, texto] of PARTIDA) expect({ clave, datos: datosEntreLlaves(textos.get(clave) ?? '') }).toEqual({ clave, datos: datosEntreLlaves(texto) });
  });

  it.each(IDIOMAS)('%s no deja textos vacíos', (idioma) => {
    expect([...hojas(TRADUCCIONES[idioma])].filter(([, texto]) => texto.trim() === '')).toEqual([]);
  });

  it('cada parámetro del catálogo tiene descripción, y cada grupo la suya', () => {
    for (const { id, grupo, unidad } of CATALOGO_PARAMETROS_VIA) {
      expect(PARTIDA.has(`parametrosVia.descripcion.${id}`)).toBe(true);
      expect(PARTIDA.has(`parametrosVia.unidades.${unidad}`)).toBe(true);
      if (grupo) expect(PARTIDA.has(`parametrosVia.grupos.${grupo}`)).toBe(true);
    }
  });

  it('cada código de problema, de edición y de fichero tiene texto', () => {
    const codigos = (fichero: string, tipo: string) => {
      const fuente = readFileSync(new URL(`../src/core/parametrosVia/${fichero}`, import.meta.url), 'utf8');
      const bloque = new RegExp(`export type ${tipo} =([\\s\\S]*?);`).exec(fuente)?.[1] ?? '';
      return [...bloque.matchAll(/'(\w+)'/g)].map((m) => m[1]!);
    };
    const codigosFichero = [...readFileSync(new URL('../src/core/parametrosVia/fichero.ts', import.meta.url), 'utf8').matchAll(/codigo: '(\w+)'/g)].map((m) => m[1]!);
    const faltan = [
      ...codigos('validacion.ts', 'CodigoProblema').map((c) => `problemas.${c}`),
      ...codigos('edicion.ts', 'CodigoEdicion').map((c) => `edicion.${c}`),
      ...codigosFichero.map((c) => `fichero.${c}`),
    ].filter((clave) => !PARTIDA.has(clave));
    expect(faltan).toEqual([]);
  });
});
