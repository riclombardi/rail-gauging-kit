import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prepararConsulta } from '../src/core/parametrosVia/consulta';
import {
  activarDependencia,
  cambiarHasta,
  cambiarIncluido,
  cambiarDescripcion,
  grupoNuevo,
  dividirTramo,
  ErrorEdicion,
  escribirK,
  escribirKPantografo,
  escribirValor,
  nodoEn,
  puedeUnirConSiguiente,
  quitarDependencia,
  quitarDependenciaPierdeValores,
  separarRama,
  unirRamaConSiguiente,
  unirTramoConAnterior,
} from '../src/core/parametrosVia/edicion';
import { leerColeccion } from '../src/core/parametrosVia/fichero';
import type { GrupoParametrosVia, NodoLista } from '../src/core/parametrosVia/modelo';
import { esValorValido, PROBLEMAS_EN_CELDA, problemasGrupo } from '../src/core/parametrosVia/validacion';

function standard(): GrupoParametrosVia {
  const l = leerColeccion(readFileSync(new URL('../datos/coleccion-standard.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion.grupos[0]!;
}

const parametro = (c: GrupoParametrosVia, id: string) => c.parametros.find((p) => p.id === id)!;
const valor = (c: GrupoParametrosVia, id: string, escenario: Record<string, string | number>) => {
  const r = prepararConsulta(c).resolver(id, escenario);
  return r.ok ? r.valor : r.error.codigo;
};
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

describe('escribir valores', () => {
  it('escribe en la hoja a la que lleva el camino y no toca la colección de partida', () => {
    const c = standard();
    const camino = [{ criterio: 'tipo_via', rama: 0 }, { criterio: 'V', tramo: 0 }];
    const nueva = escribirValor(c, 'T_D', camino, 0.03);
    expect(valor(nueva, 'T_D', { tipo_via: 'balasto_bueno', V: 50 })).toBe(0.03);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_bueno', V: 50 })).toBe(0.02);
  });

  it('rechaza un camino que no lleva a un valor, o un valor no numérico', () => {
    const c = standard();
    expect(codigoDe(() => escribirValor(c, 'T_D', [{ criterio: 'tipo_via', rama: 0 }], 1))).toBe('no_es_valor');
    expect(codigoDe(() => escribirValor(c, 'T_D', [{ criterio: 'lado', rama: 0 }], 1))).toBe('camino_no_valido');
    expect(codigoDe(() => escribirValor(c, 'T_charge', [], Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirValor(c, 'X', [], 1))).toBe('parametro_desconocido');
  });
});

describe('dependencias', () => {
  it('activar el lado divide cada celda en interior y exterior con el mismo valor', () => {
    const c = activarDependencia(standard(), 'T_voie', 'lado');
    sinProblemas(c);
    expect(valor(c, 'T_voie', { tipo_via: 'balasto_mal', lado: 'exterior' })).toBe(0.025);
    const balasto = nodoEn(parametro(c, 'T_voie').arbol, [{ criterio: 'tipo_via', rama: 0 }]) as NodoLista;
    expect(balasto.ramas.map((r) => r.valores)).toEqual([['interior'], ['exterior']]);
  });

  it('el nodo nuevo se coloca según el orden de los criterios de la colección', () => {
    const c = activarDependencia(standard(), 'T_osc', 'V');
    sinProblemas(c);
    expect(parametro(c, 'T_osc').tramificaciones).toEqual([{ criterio: 'V', tramos: [{ hasta: 80, incluido: true }, { hasta: null, incluido: true }] }]);
    const conTipo = activarDependencia(standard(), 'T_charge', 'tipo_via');
    sinProblemas(conTipo);
    expect(parametro(conTipo, 'T_charge').arbol).toMatchObject({ criterio: 'tipo_via' });
    // T_D ya depende de V por debajo del tipo de vía: el lado se inserta entre los dos.
    const td = activarDependencia(standard(), 'T_D', 'lado');
    sinProblemas(td);
    expect(nodoEn(parametro(td, 'T_D').arbol, [{ criterio: 'tipo_via', rama: 0 }, { criterio: 'lado', rama: 1 }])).toMatchObject({ criterio: 'V' });
    expect(valor(td, 'T_D', { tipo_via: 'balasto_mal', lado: 'interior', V: 300 })).toBe(0.015);
  });

  it('no se activa dos veces', () => {
    expect(codigoDe(() => activarDependencia(standard(), 'T_voie', 'tipo_via'))).toBe('ya_depende');
    expect(codigoDe(() => activarDependencia(standard(), 'T_voie', 'peralte'))).toBe('criterio_desconocido');
  });

  it('quitar una dependencia conserva el primer valor y avisa si se pierden otros', () => {
    const c = standard();
    expect(quitarDependenciaPierdeValores(c, 'T_voie', 'tipo_via')).toBe(true);
    const sin = quitarDependencia(c, 'T_voie', 'tipo_via');
    sinProblemas(sin);
    expect(parametro(sin, 'T_voie').arbol).toEqual({ valor: 0.025 });
    const igual = activarDependencia(c, 'T_charge', 'lado');
    expect(quitarDependenciaPierdeValores(igual, 'T_charge', 'lado')).toBe(false);
  });

  it('quitar la velocidad quita también sus tramos', () => {
    const c = quitarDependencia(standard(), 'T_D', 'V');
    sinProblemas(c);
    expect(parametro(c, 'T_D').tramificaciones).toEqual([]);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal' })).toBe(0.02);
    expect(codigoDe(() => quitarDependencia(c, 'T_D', 'V'))).toBe('no_depende');
  });
});

describe('celdas combinadas', () => {
  it('separar una celda da una por valor y unirla de nuevo conserva el valor de la izquierda', () => {
    const c = separarRama(standard(), 'T_voie', [], 0);
    sinProblemas(c);
    expect((parametro(c, 'T_voie').arbol as NodoLista).ramas.map((r) => r.valores)).toEqual([['balasto_mal'], ['balasto_bueno'], ['sin_balasto']]);
    const cambiada = escribirValor(c, 'T_voie', [{ criterio: 'tipo_via', rama: 1 }], 0.03);
    const unida = unirRamaConSiguiente(cambiada, 'T_voie', [], 0);
    sinProblemas(unida);
    expect(valor(unida, 'T_voie', { tipo_via: 'balasto_bueno' })).toBe(0.025);
  });

  it('las ramas siguen ordenadas de izquierda a derecha', () => {
    const separada = separarRama(standard(), 'T_voie', [], 0);
    const unida = unirRamaConSiguiente(separada, 'T_voie', [], 0);
    expect((parametro(unida, 'T_voie').arbol as NodoLista).ramas.map((r) => r.valores)).toEqual([['balasto_mal', 'balasto_bueno'], ['sin_balasto']]);
  });

  it('al unir todas las celdas de un criterio, la dependencia desaparece', () => {
    const unida = unirRamaConSiguiente(standard(), 'T_voie', [], 0);
    sinProblemas(unida);
    expect(parametro(unida, 'T_voie').arbol).toEqual({ valor: 0.025 });
  });

  it('al unir los dos lados en un tipo de vía, el lado desaparece solo ahí', () => {
    const c = unirRamaConSiguiente(standard(), 'T_osc', [{ criterio: 'tipo_via', rama: 0 }], 0);
    sinProblemas(c);
    const arbol = parametro(c, 'T_osc').arbol as NodoLista;
    expect(arbol.ramas[0]!.arbol).toEqual({ valor: 0.013 });
    expect(arbol.ramas[1]!.arbol).toMatchObject({ criterio: 'lado' });
  });

  it('no separa una celda de un solo valor ni une la última', () => {
    expect(codigoDe(() => separarRama(standard(), 'T_voie', [], 1))).toBe('rama_de_un_valor');
    expect(codigoDe(() => unirRamaConSiguiente(standard(), 'T_voie', [], 1))).toBe('sin_rama_siguiente');
    const arbol = parametro(standard(), 'T_voie').arbol as NodoLista;
    expect(puedeUnirConSiguiente(standard(), arbol, 0)).toBe(true);
    expect(puedeUnirConSiguiente(standard(), arbol, 1)).toBe(false);
  });
});

describe('tramos', () => {
  const tramos = (c: GrupoParametrosVia) => parametro(c, 'T_D').tramificaciones[0]!.tramos.map((t) => [t.hasta, t.incluido]);

  it('dividir un tramo lo parte por la mitad con el mismo valor en las dos partes', () => {
    const c = dividirTramo(standard(), 'T_D', 'V', 0);
    sinProblemas(c);
    expect(tramos(c)).toEqual([[40, true], [80, true], [null, true]]);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal', V: 30 })).toBe(0.02);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal', V: 60 })).toBe(0.02);
  });

  it('dividir el último tramo, que es abierto, añade 50 a su inicio', () => {
    const c = dividirTramo(standard(), 'T_D', 'V', 1);
    sinProblemas(c);
    expect(tramos(c)).toEqual([[80, true], [130, true], [null, true]]);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal', V: 300 })).toBe(0.015);
  });

  it('al quedar un único tramo, la dependencia de la velocidad desaparece', () => {
    const c = unirTramoConAnterior(standard(), 'T_D', 'V', 1);
    sinProblemas(c);
    expect(parametro(c, 'T_D').tramificaciones).toEqual([]);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal', V: 300 })).toBe(0.02);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal' })).toBe(0.02);
  });

  it('activar la velocidad crea dos tramos, hasta 80 y hasta el infinito', () => {
    const c = activarDependencia(unirTramoConAnterior(standard(), 'T_D', 'V', 1), 'T_D', 'V');
    sinProblemas(c);
    expect(tramos(c)).toEqual([[80, true], [null, true]]);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal', V: 300 })).toBe(0.02);
  });

  it('el final de un tramo queda entre su inicio y el final del siguiente, y el último no se cambia', () => {
    const c = dividirTramo(standard(), 'T_D', 'V', 1);
    expect(tramos(cambiarHasta(c, 'T_D', 'V', 0, 100))).toEqual([[100, true], [130, true], [null, true]]);
    expect(codigoDe(() => cambiarHasta(c, 'T_D', 'V', 0, 0))).toBe('hasta_no_valido');
    expect(codigoDe(() => cambiarHasta(c, 'T_D', 'V', 0, 130))).toBe('hasta_no_valido');
    expect(tramos(cambiarHasta(standard(), 'T_D', 'V', 0, 500))).toEqual([[500, true], [null, true]]);
    expect(codigoDe(() => cambiarHasta(c, 'T_D', 'V', 2, 400))).toBe('tramo_final_abierto');
    expect(codigoDe(() => cambiarHasta(c, 'T_D', 'V', 5, 400))).toBe('tramo_inexistente');
  });

  it('el extremo incluido decide a qué tramo pertenece', () => {
    const c = cambiarIncluido(standard(), 'T_D', 'V', 0, false);
    expect(valor(c, 'T_D', { tipo_via: 'balasto_mal', V: 80 })).toBe(0.015);
  });

  it('un parámetro sin velocidad no tiene tramos que editar', () => {
    expect(codigoDe(() => dividirTramo(standard(), 'T_voie', 'V', 0))).toBe('no_depende');
  });
});

describe('tramos enteros', () => {
  it('el final de un tramo es un número entero', () => {
    expect(codigoDe(() => cambiarHasta(standard(), 'T_D', 'V', 0, 80.5))).toBe('hasta_no_entero');
  });

  it('dividir corta en un entero, y no divide un tramo de una sola unidad', () => {
    const tramos = (c: GrupoParametrosVia) => parametro(c, 'T_D').tramificaciones[0]!.tramos.map((t) => t.hasta);
    expect(tramos(dividirTramo(cambiarHasta(standard(), 'T_D', 'V', 0, 85), 'T_D', 'V', 0))).toEqual([43, 85, null]);
    const unidad = cambiarHasta(standard(), 'T_D', 'V', 0, 1);
    expect(codigoDe(() => dividirTramo(unidad, 'T_D', 'V', 0))).toBe('tramo_demasiado_corto');
  });
});

describe('grupo nuevo', () => {
  it('tiene todos los parámetros del catálogo, sin dependencias y a 0, que se señalan como problemas hasta escribirlos', () => {
    const nuevo = grupoNuevo(standard(), 'experimental');
    expect(nuevo.nombre).toBe('experimental');
    expect(nuevo.parametros.map((p) => p.id)).toEqual(standard().parametros.map((p) => p.id));
    expect(nuevo.parametros.every((p) => JSON.stringify(p.arbol) === '{"valor":0}')).toBe(true);
    const codigos = problemasGrupo(nuevo).map((p) => p.codigo);
    expect(codigos.filter((c) => c === 'valor_no_positivo')).toHaveLength(nuevo.parametros.length);
    expect(codigos.filter((c) => c === 'seguridad_no_positiva')).toHaveLength(7);
    expect(codigos).toHaveLength(nuevo.parametros.length + 7);
  });

  it('la descripción es texto libre, también vacía', () => {
    expect(cambiarDescripcion(standard(), '').descripcion).toBe('');
    sinProblemas(cambiarDescripcion(standard(), ''));
  });
});

describe('factores de seguridad', () => {
  it('escribirK cambia solo el valor de esa dirección y ese punto, sin tocar el grupo original', () => {
    const original = standard();
    const c = escribirK(original, 'vertical', 'otros_altos', 1.1);
    expect(c.seguridad.K.vertical.otros_altos).toBe(1.1);
    expect(c.seguridad.K).toEqual({ ...original.seguridad.K, vertical: { ...original.seguridad.K.vertical, otros_altos: 1.1 } });
    expect(c.seguridad.k_pantografo).toBe(original.seguridad.k_pantografo);
    expect(original.seguridad.K.vertical.otros_altos).toBe(1);
  });

  it('escribirKPantografo cambia solo k\'', () => {
    const original = standard();
    const c = escribirKPantografo(original, 1.05);
    expect(c.seguridad).toEqual({ ...original.seguridad, k_pantografo: 1.05 });
  });

  it('rechaza valores que no son números', () => {
    expect(codigoDe(() => escribirK(standard(), 'lateral', 'pt', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirKPantografo(standard(), Number.POSITIVE_INFINITY))).toBe('valor_no_valido');
  });

  it('un grupo nuevo empieza con todos los factores a 0', () => {
    expect(grupoNuevo(standard(), 'experimental').seguridad).toEqual({
      K: { lateral: { pt: 0, otros_altos: 0, otros_bajos: 0 }, vertical: { pt: 0, otros_altos: 0, otros_bajos: 0 } },
      k_pantografo: 0,
    });
  });
});

describe('valores positivos', () => {
  it('escribirValor, escribirK y escribirKPantografo rechazan el cero y los negativos', () => {
    const c = standard();
    for (const valor of [0, -0.5]) {
      expect(codigoDe(() => escribirValor(c, 'T_charge', [], valor))).toBe('valor_no_positivo');
      expect(codigoDe(() => escribirK(c, 'lateral', 'pt', valor))).toBe('valor_no_positivo');
      expect(codigoDe(() => escribirKPantografo(c, valor))).toBe('valor_no_positivo');
    }
    expect(escribirValor(c, 'T_charge', [], 0.0001).parametros.find((p) => p.id === 'T_charge')!.arbol).toEqual({ valor: 0.0001 });
  });

  it('la validación señala los valores no positivos de parámetros y de factores de seguridad', () => {
    const c = standard();
    const mal = {
      ...c,
      parametros: c.parametros.map((p) => (p.id === 'T_charge' ? { ...p, arbol: { valor: -1 } } : p)),
      seguridad: { ...c.seguridad, K: { ...c.seguridad.K, vertical: { ...c.seguridad.K.vertical, pt: 0 } }, k_pantografo: -2 },
    };
    expect(problemasGrupo(mal)).toEqual([
      { codigo: 'valor_no_positivo', donde: { parametro: 'T_charge', camino: [] } },
      { codigo: 'seguridad_no_positiva', donde: { camino: [] }, detalle: 'K.vertical.pt' },
      { codigo: 'seguridad_no_positiva', donde: { camino: [] }, detalle: 'k_pantografo' },
    ]);
  });
});

describe('problemas que se señalan en la celda', () => {
  it('un valor es válido si es un número positivo', () => {
    expect([0.001, 1, 1e9].every(esValorValido)).toBe(true);
    expect([0, -1, Number.NaN, Number.POSITIVE_INFINITY].some(esValorValido)).toBe(false);
  });

  it('los problemas de valores no positivos y de tramos tienen celda; los demás van en la lista', () => {
    expect(PROBLEMAS_EN_CELDA.has('valor_no_positivo')).toBe(true);
    expect(PROBLEMAS_EN_CELDA.has('seguridad_no_positiva')).toBe(true);
    expect(PROBLEMAS_EN_CELDA.has('tramo_no_creciente')).toBe(true);
    expect(PROBLEMAS_EN_CELDA.has('valor_sin_rama')).toBe(false);
    expect(PROBLEMAS_EN_CELDA.has('falta_parametro')).toBe(false);
  });

  it('un grupo nuevo solo tiene problemas de celda hasta que se escriben los valores', () => {
    const nuevo = grupoNuevo(standard(), 'experimental');
    expect(problemasGrupo(nuevo).every((p) => PROBLEMAS_EN_CELDA.has(p.codigo))).toBe(true);
  });
});
