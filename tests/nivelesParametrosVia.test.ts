import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { activarDependencia, dependeDe, ErrorEdicion, escribirValor, separarLado, unirRamaConSiguiente } from '../src/core/parametrosVia/edicion';
import { leerColeccion } from '../src/core/parametrosVia/fichero';
import type { GrupoParametrosVia, Nodo } from '../src/core/parametrosVia/modelo';
import { fijarNivelCambiaValores, fijarNivelTipoVia, nivelTipoVia } from '../src/core/parametrosVia/niveles';
import { disposicion } from '../src/core/parametrosVia/rejilla';
import { problemasGrupo } from '../src/core/parametrosVia/validacion';

function standard(): GrupoParametrosVia {
  const l = leerColeccion(readFileSync(new URL('../datos/coleccion-standard.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion.grupos[0]!;
}

const parametro = (c: GrupoParametrosVia, id: string) => c.parametros.find((p) => p.id === id)!;
const sinProblemas = (c: GrupoParametrosVia) => expect(problemasGrupo(c)).toEqual([]);
const codigoDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErrorEdicion) return e.codigo;
    throw e;
  }
  return 'sin_error';
};
/** Los valores de las seis celdas de la primera fila de un parámetro, de izquierda a derecha. */
function fila(c: GrupoParametrosVia, id: string, f = 0): number[] {
  const dp = disposicion(c).parametros.find((x) => x.parametro.id === id)!;
  const celdas = Array.from({ length: 6 }, () => Number.NaN);
  for (const r of dp.rectangulos) if (f >= r.fila && f < r.fila + r.filas) for (let k = r.columna; k < r.columna + r.columnas; k++) celdas[k] = r.valor;
  return celdas;
}
const ramas = (n: Nodo) => ('ramas' in n ? n.ramas.map((r) => r.valores.join('+')) : []);

describe('nivel de un parámetro según el tipo de vía', () => {
  it('1 sin tipo de vía, 2 con balasto y sin balasto, 3 con un valor por tipo', () => {
    const c = standard();
    expect(nivelTipoVia(parametro(c, 'T_charge'))).toBe(1);
    expect(nivelTipoVia(parametro(c, 'T_Nu_a'))).toBe(1);
    expect(nivelTipoVia(parametro(c, 'T_voie'))).toBe(2);
    expect(nivelTipoVia(parametro(c, 'T_D'))).toBe(2);
    expect(nivelTipoVia(parametro(c, 'T_osc'))).toBe(3);
  });

  it('otra forma del árbol, como unir el buen estado con sin balasto, no es ningún nivel', () => {
    const tres = fijarNivelTipoVia(standard(), 'T_charge', 3);
    const raro = unirRamaConSiguiente(tres, 'T_charge', [], 1);
    expect(ramas(parametro(raro, 'T_charge').arbol)).toEqual(['balasto_mal', 'balasto_bueno+sin_balasto']);
    expect(nivelTipoVia(parametro(raro, 'T_charge'))).toBeNull();
    expect(fijarNivelTipoVia(raro, 'T_charge', 2).parametros.find((p) => p.id === 'T_charge')).toBeDefined();
    expect(ramas(parametro(fijarNivelTipoVia(raro, 'T_charge', 3), 'T_charge').arbol)).toEqual(['balasto_mal', 'balasto_bueno', 'sin_balasto']);
  });
});

describe('fijar el nivel', () => {
  it('subir de 1 a 2 y a 3 copia el valor, y de 2 a 3 separa el balasto en sus dos estados', () => {
    const c = standard();
    const dos = fijarNivelTipoVia(c, 'T_charge', 2);
    sinProblemas(dos);
    expect(ramas(parametro(dos, 'T_charge').arbol)).toEqual(['balasto_mal+balasto_bueno', 'sin_balasto']);
    expect(fila(dos, 'T_charge')).toEqual(Array(6).fill(fila(c, 'T_charge')[0]));
    const tres = fijarNivelTipoVia(dos, 'T_charge', 3);
    sinProblemas(tres);
    expect(ramas(parametro(tres, 'T_charge').arbol)).toEqual(['balasto_mal', 'balasto_bueno', 'sin_balasto']);
    expect(fila(tres, 'T_charge')).toEqual(fila(dos, 'T_charge'));
    expect(fijarNivelTipoVia(c, 'T_charge', 3).parametros).toEqual(tres.parametros);
  });

  it('de 2 a 3 los dos estados del balasto conservan el valor del balasto, y sin balasto el suyo', () => {
    const c = standard();
    const antes = fila(c, 'T_voie');
    const tres = fijarNivelTipoVia(c, 'T_voie', 3);
    sinProblemas(tres);
    expect(fila(tres, 'T_voie')).toEqual(antes);
    expect(antes[0]).not.toBe(antes[5]);
  });

  it('bajar de 3 a 2 une el balasto con el valor del mal estado, y a 1 deja el primer valor', () => {
    const c = standard();
    const t = fila(c, 'T_osc');
    const dos = fijarNivelTipoVia(c, 'T_osc', 2);
    sinProblemas(dos);
    expect(nivelTipoVia(parametro(dos, 'T_osc'))).toBe(2);
    expect(fila(dos, 'T_osc')).toEqual([t[0], t[1], t[0], t[1], t[4], t[5]]);
    const uno = fijarNivelTipoVia(c, 'T_osc', 1);
    sinProblemas(uno);
    expect(parametro(uno, 'T_osc').arbol).toEqual({ valor: t[0] });
    expect(dependeDe(parametro(uno, 'T_osc').arbol, 'lado')).toBe(false);
  });

  it('el nivel 1 también quita el lado, y conserva la velocidad', () => {
    const c = fijarNivelTipoVia(standard(), 'T_D', 1);
    sinProblemas(c);
    expect(nivelTipoVia(parametro(c, 'T_D'))).toBe(1);
    expect(parametro(c, 'T_D').tramificaciones).toHaveLength(1);
    expect(dependeDe(parametro(c, 'T_D').arbol, 'V')).toBe(true);
  });

  it('con velocidad, los niveles copian todos los tramos', () => {
    const c = standard();
    const tres = fijarNivelTipoVia(c, 'T_D', 3);
    sinProblemas(tres);
    expect(nivelTipoVia(parametro(tres, 'T_D'))).toBe(3);
    for (const f of [0, 1]) expect(fila(tres, 'T_D', f)).toEqual(fila(c, 'T_D', f));
  });

  it('si ya está en el nivel no cambia nada', () => {
    const c = standard();
    for (const [id, nivel] of [['T_voie', 2], ['T_osc', 3], ['T_Nu_a', 1]] as const) {
      const fijada = id === 'T_Nu_a' ? fijarNivelTipoVia(c, id, nivel) : c;
      expect(nivelTipoVia(parametro(fijada, id))).toBe(nivel);
      if (id !== 'T_Nu_a') expect(fijarNivelTipoVia(c, id, nivel)).toBe(c);
    }
  });
});

describe('aviso de valores que cambian', () => {
  it('bajar de nivel cambia valores si las celdas que se unen eran distintas, y subir no', () => {
    const c = standard();
    expect(fijarNivelCambiaValores(c, 'T_voie', 1)).toBe(true); // el balasto y sin balasto tenían valores distintos
    expect(fijarNivelCambiaValores(c, 'T_voie', 3)).toBe(false);
    expect(fijarNivelCambiaValores(c, 'T_voie', 2)).toBe(false);
    expect(fijarNivelCambiaValores(c, 'T_charge', 1)).toBe(false);
    expect(fijarNivelCambiaValores(c, 'T_charge', 3)).toBe(false);
    const tres = fijarNivelTipoVia(c, 'T_voie', 3);
    expect(fijarNivelCambiaValores(tres, 'T_voie', 2)).toBe(false); // mal y buen estado tienen el mismo valor
    const distinto = escribirValor(tres, 'T_voie', [{ criterio: 'tipo_via', rama: 1 }], 0.9);
    expect(fijarNivelCambiaValores(distinto, 'T_voie', 2)).toBe(true);
  });

  it('el interior y el exterior del nivel 1 distintos también cuentan: bajar al 1 pierde el segundo', () => {
    const c = standard();
    expect(fijarNivelCambiaValores(c, 'T_osc', 1)).toBe(true);
    const mismos = activarDependencia(c, 'T_charge', 'lado');
    expect(fijarNivelCambiaValores(mismos, 'T_charge', 1)).toBe(false);
  });
});

describe('desvincular el interior y el exterior de una celda', () => {
  it('en una celda de un tipo de vía solo cambia ese tipo, con una copia del valor en cada lado', () => {
    const c = standard();
    const camino = [{ criterio: 'tipo_via', rama: 1 }] as const; // sin balasto de T_voie
    const sep = separarLado(c, 'T_voie', camino);
    sinProblemas(sep);
    const antes = fila(c, 'T_voie');
    expect(fila(sep, 'T_voie')).toEqual(antes);
    expect(ramas(parametro(sep, 'T_voie').arbol)).toEqual(['balasto_mal+balasto_bueno', 'sin_balasto']);
    const rama = (parametro(sep, 'T_voie').arbol as Extract<Nodo, { ramas: unknown }>).ramas;
    expect('ramas' in rama[0]!.arbol).toBe(false); // el balasto sigue con un valor
    expect(ramas(rama[1]!.arbol)).toEqual(['interior', 'exterior']);
    // y se puede escribir un valor distinto en cada lado
    const dist = escribirValor(sep, 'T_voie', [{ criterio: 'tipo_via', rama: 1 }, { criterio: 'lado', rama: 1 }], 0.5);
    expect(fila(dist, 'T_voie').slice(4)).toEqual([antes[4], 0.5]);
  });

  it('con velocidad, el lado queda por encima de los tramos, con todos los tramos copiados', () => {
    const c = standard();
    const sep = separarLado(c, 'T_D', [{ criterio: 'tipo_via', rama: 0 }, { criterio: 'V', tramo: 0 }]);
    sinProblemas(sep);
    for (const f of [0, 1]) expect(fila(sep, 'T_D', f)).toEqual(fila(c, 'T_D', f));
    const rama = (parametro(sep, 'T_D').arbol as Extract<Nodo, { ramas: unknown }>).ramas[0]!.arbol;
    expect('ramas' in rama && rama.criterio).toBe('lado');
  });

  it('sin tipo de vía, separa el lado de todo el parámetro; y se vuelve a vincular con unirRamaConSiguiente', () => {
    const c = standard();
    const sep = separarLado(c, 'T_charge', []);
    sinProblemas(sep);
    expect(ramas(parametro(sep, 'T_charge').arbol)).toEqual(['interior', 'exterior']);
    const vinculada = unirRamaConSiguiente(sep, 'T_charge', [], 0);
    expect(parametro(vinculada, 'T_charge').arbol).toEqual(parametro(c, 'T_charge').arbol);
  });

  it('una celda que ya distingue interior y exterior no se puede separar otra vez', () => {
    const c = standard();
    expect(codigoDe(() => separarLado(c, 'T_osc', [{ criterio: 'tipo_via', rama: 0 }]))).toBe('ya_depende');
    expect(codigoDe(() => separarLado(c, 'X', []))).toBe('parametro_desconocido');
  });
});
