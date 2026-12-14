import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGO_PARAMETROS_VIA } from '../src/core/parametrosVia/catalogo';
import { IDIOMAS, TRADUCCIONES, type ArbolTextos } from '../src/web/i18n/i18n';

/** All the keys of a text tree, with their text. */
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
  it.each(IDIOMAS)('%s has exactly the same keys as Spanish', (idioma) => {
    expect([...hojas(TRADUCCIONES[idioma]).keys()].sort()).toEqual([...PARTIDA.keys()].sort());
  });

  it.each(IDIOMAS)('%s uses the same placeholders between braces in each text', (idioma) => {
    const textos = hojas(TRADUCCIONES[idioma]);
    for (const [clave, texto] of PARTIDA) expect({ clave, datos: datosEntreLlaves(textos.get(clave) ?? '') }).toEqual({ clave, datos: datosEntreLlaves(texto) });
  });

  it.each(IDIOMAS)('%s leaves no empty texts', (idioma) => {
    expect([...hojas(TRADUCCIONES[idioma])].filter(([, texto]) => texto.trim() === '')).toEqual([]);
  });

  it('each parameter of the catalogue has a description, and each group its own', () => {
    for (const { id, grupo, unidad } of CATALOGO_PARAMETROS_VIA) {
      expect(PARTIDA.has(`parametrosVia.descripcion.${id}`)).toBe(true);
      expect(PARTIDA.has(`parametrosVia.unidades.${unidad}`)).toBe(true);
      if (grupo) expect(PARTIDA.has(`parametrosVia.grupos.${grupo}`)).toBe(true);
    }
  });

  it('each problem, edit and file code has a text', () => {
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
