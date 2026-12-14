import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CRITERIOS } from '../src/core/parametrosVia/catalogo';
import { prepararConsulta } from '../src/core/parametrosVia/consulta';
import { conExtensionColeccion, leerColeccion, serializarColeccion } from '../src/core/parametrosVia/fichero';
import type { ColeccionParametrosVia, GrupoParametrosVia, Nodo, Parametro, Tramificacion } from '../src/core/parametrosVia/modelo';
import { problemasColeccion, problemasGrupo } from '../src/core/parametrosVia/validacion';

const TEXTO_STANDARD = readFileSync(new URL('../datos/default.track.json', import.meta.url), 'utf8');

function coleccionStandard(): ColeccionParametrosVia {
  const l = leerColeccion(TEXTO_STANDARD);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const standard = (): GrupoParametrosVia => coleccionStandard().grupos[0]!;

/** A copy of the standard collection with another tree (and, if given, other branchings) for a parameter. */
function conArbol(id: string, arbol: Nodo, tramificaciones?: Tramificacion[], base = standard()): GrupoParametrosVia {
  const cambiar = (p: Parametro): Parametro => ({ ...p, arbol, tramificaciones: tramificaciones ?? p.tramificaciones });
  return { ...base, parametros: base.parametros.map((p) => (p.id === id ? cambiar(p) : p)) };
}

const codigos = (c: GrupoParametrosVia) => problemasGrupo(c).map((p) => p.codigo);

const V = (...tramos: [number | null, boolean][]): Tramificacion[] => [{ criterio: 'V', tramos: tramos.map(([hasta, incluido]) => ({ hasta, incluido })) }];
const porV = (...valores: number[]): Nodo => ({ criterio: 'V', tramos: valores.map((valor) => ({ valor })) });

// The starting table, row by row: track type, side, Vmax and the values of each parameter.
const COLUMNAS = ['T_voie', 'T_No', 'T_Nu_a', 'T_Nu_na', 'T_D', 'T_osc', 'T_osc_alfa', 'T_charge', 'T_susp'] as const;
const TABLA: [string, string, number, ...number[]][] = [
  ['sin_balasto', 'interior', 80, 0.005, 0.005, 0.005, 0.005, 0.005, 0.007, 0.1, 0.77, 0.23],
  ['sin_balasto', 'interior', 350, 0.005, 0.005, 0.005, 0.005, 0.005, 0.007, 0.1, 0.77, 0.23],
  ['sin_balasto', 'exterior', 80, 0.005, 0.005, 0.005, 0.005, 0.005, 0.039, 0.6, 0.77, 0.23],
  ['sin_balasto', 'exterior', 350, 0.005, 0.005, 0.005, 0.005, 0.005, 0.039, 0.6, 0.77, 0.23],
  ['balasto_mal', 'interior', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.013, 0.2, 0.77, 0.23],
  ['balasto_mal', 'interior', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.013, 0.2, 0.77, 0.23],
  ['balasto_mal', 'exterior', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.065, 1, 0.77, 0.23],
  ['balasto_mal', 'exterior', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.065, 1, 0.77, 0.23],
  ['balasto_bueno', 'interior', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.007, 0.1, 0.77, 0.23],
  ['balasto_bueno', 'interior', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.007, 0.1, 0.77, 0.23],
  ['balasto_bueno', 'exterior', 80, 0.025, 0.021, 0.005, 0.021, 0.02, 0.039, 0.6, 0.77, 0.23],
  ['balasto_bueno', 'exterior', 350, 0.025, 0.021, 0.005, 0.021, 0.015, 0.039, 0.6, 0.77, 0.23],
];

describe('standard collection', () => {
  it('it is read without errors or problems', () => {
    expect(problemasGrupo(standard())).toEqual([]);
  });

  it.each(TABLA)('reproduces row %s, %s, V = %d', (tipo_via, lado, V, ...esperados) => {
    const { valores, errores } = prepararConsulta(standard()).resolverEscenario({ tipo_via, lado, V });
    expect(errores).toEqual({});
    expect(COLUMNAS.map((p) => valores[p])).toEqual(esperados);
  });

  it('a parameter without criteria needs no scenario', () => {
    expect(prepararConsulta(standard()).resolver('T_charge', {})).toEqual({ ok: true, valor: 0.77, camino: [] });
  });

  it('a parameter only asks for the criteria of its branch: without ballast, T_D does not depend on the speed', () => {
    const consulta = prepararConsulta(standard());
    expect(consulta.resolver('T_D', { tipo_via: 'sin_balasto' })).toMatchObject({ ok: true, valor: 0.005 });
    expect(consulta.resolver('T_D', { tipo_via: 'balasto_bueno' })).toEqual({ ok: false, error: { codigo: 'falta_criterio', criterio: 'V' } });
  });

  it('returns the path the value comes from', () => {
    const r = prepararConsulta(standard()).resolver('T_D', { tipo_via: 'balasto_mal', V: 120 });
    expect(r).toEqual({ ok: true, valor: 0.015, camino: [{ criterio: 'tipo_via', rama: 0 }, { criterio: 'V', tramo: 1 }] });
  });
});

describe('speed segments, unique to each parameter', () => {
  const td = (V: number) => prepararConsulta(standard()).resolver('T_D', { tipo_via: 'balasto_mal', V });

  it('the included end belongs to the segment; just above it, to the next one', () => {
    expect(td(80)).toMatchObject({ valor: 0.02 });
    expect(td(80.001)).toMatchObject({ valor: 0.015 });
    expect(td(0)).toMatchObject({ valor: 0.02 });
  });

  it('a non-included end passes to the next segment', () => {
    const consulta = prepararConsulta(conArbol('T_D', porV(1, 2), V([80, false], [350, true])));
    expect(consulta.resolver('T_D', { V: 79.999 })).toMatchObject({ valor: 1 });
    expect(consulta.resolver('T_D', { V: 80 })).toMatchObject({ valor: 2 });
  });

  it('below the minimum there is no value; above, the last segment covers everything', () => {
    expect(td(1000)).toMatchObject({ ok: true });
    expect(td(-1)).toEqual({ ok: false, error: { codigo: 'fuera_de_rango', criterio: 'V', valor: -1 } });
  });

  it('an open last segment covers everything that remains above', () => {
    const coleccion = conArbol('T_D', porV(1, 2), V([80, true], [null, true]));
    expect(problemasGrupo(coleccion)).toEqual([]);
    expect(prepararConsulta(coleccion).resolver('T_D', { V: 1000 })).toMatchObject({ valor: 2 });
  });

  it('all the speed nodes of the parameter share the same segments', () => {
    const porTipo: Nodo = {
      criterio: 'tipo_via',
      ramas: [
        { valores: ['sin_balasto'], arbol: porV(1, 2) },
        { valores: ['balasto_mal', 'balasto_bueno'], arbol: porV(3, 4) },
      ],
    };
    const consulta = prepararConsulta(conArbol('T_D', porTipo, V([100, true], [null, true])));
    expect(consulta.resolver('T_D', { tipo_via: 'sin_balasto', V: 150 })).toMatchObject({ valor: 2 });
    expect(consulta.resolver('T_D', { tipo_via: 'balasto_bueno', V: 100 })).toMatchObject({ valor: 3 });
  });
});

describe('query errors', () => {
  const consulta = () => prepararConsulta(standard());

  it('an unexpected list value', () => {
    expect(consulta().resolver('T_voie', { tipo_via: 'placa' })).toEqual({ ok: false, error: { codigo: 'valor_no_previsto', criterio: 'tipo_via', valor: 'placa' } });
  });

  it('a number where a list value is expected, and vice versa', () => {
    expect(consulta().resolver('T_voie', { tipo_via: 3 })).toMatchObject({ ok: false, error: { codigo: 'valor_no_previsto' } });
    expect(consulta().resolver('T_D', { tipo_via: 'balasto_mal', V: 'rapido' })).toMatchObject({ ok: false, error: { codigo: 'valor_no_previsto' } });
  });

  it('a parameter that does not exist', () => {
    expect(consulta().resolver('K', {})).toEqual({ ok: false, error: { codigo: 'parametro_desconocido', parametro: 'K' } });
  });

  it('the resolved scenario separates values from errors', () => {
    const r = consulta().resolverEscenario({ tipo_via: 'balasto_mal' });
    expect(Object.keys(r.errores)).toEqual(['T_D', 'T_osc', 'T_osc_alfa']);
    expect(r.valores.T_voie).toBe(0.025);
  });
});

describe('problems of the branches', () => {
  it('a list value without a branch and another in two branches', () => {
    const c = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: ['balasto_mal', 'balasto_bueno'], arbol: { valor: 1 } },
        { valores: ['balasto_bueno'], arbol: { valor: 2 } },
      ],
    });
    expect(problemasGrupo(c)).toEqual([
      { codigo: 'valor_en_varias_ramas', donde: { parametro: 'T_voie', camino: [{ criterio: 'tipo_via', rama: 1 }] }, detalle: 'balasto_bueno' },
      { codigo: 'valor_sin_rama', donde: { parametro: 'T_voie', camino: [] }, detalle: 'sin_balasto' },
    ]);
  });

  it('a branch covers contiguous values in the order of the criterion, like a merged cell', () => {
    const saltada = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: ['sin_balasto', 'balasto_bueno'], arbol: { valor: 1 } },
        { valores: ['balasto_mal'], arbol: { valor: 2 } },
      ],
    });
    expect(codigos(saltada)).toEqual(['rama_no_contigua']);
    const desordenada = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: ['sin_balasto'], arbol: { valor: 1 } },
        { valores: ['balasto_bueno', 'balasto_mal'], arbol: { valor: 2 } },
      ],
    });
    expect(codigos(desordenada)).toEqual(['rama_no_contigua']);
  });

  it('an empty branch or one with a value that does not exist', () => {
    const c = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: [], arbol: { valor: 1 } },
        { valores: ['balasto_mal', 'balasto_bueno', 'sin_balasto', 'placa'], arbol: { valor: 2 } },
      ],
    });
    expect(codigos(c)).toEqual(['rama_vacia', 'valor_desconocido']);
  });

  it('the criteria go in catalogue order and only once per path', () => {
    const todos = ['balasto_mal', 'balasto_bueno', 'sin_balasto'];
    const lado: Nodo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: { valor: 1 } }] };
    const ladoAntesQueTipo: Nodo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: { criterio: 'tipo_via', ramas: [{ valores: todos, arbol: { valor: 1 } }] } }] };
    expect(codigos(conArbol('T_voie', ladoAntesQueTipo))).toEqual(['criterio_fuera_de_orden']);
    const ladoDosVeces: Nodo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: lado }] };
    expect(codigos(conArbol('T_voie', ladoDosVeces))).toEqual(['criterio_fuera_de_orden']);
  });

  it('a criterion that does not exist or of another type', () => {
    expect(codigos(conArbol('T_voie', { criterio: 'peralte', ramas: [] }))).toEqual(['criterio_desconocido']);
    expect(codigos(conArbol('T_voie', { criterio: 'V', ramas: [{ valores: ['x'], arbol: { valor: 1 } }] }))).toEqual(['criterio_de_otro_tipo']);
    expect(codigos(conArbol('T_voie', { criterio: 'lado', tramos: [] }))).toEqual(['criterio_de_otro_tipo']);
  });
});

describe('problems of the branchings', () => {
  it('empty, decreasing or open segments before the end', () => {
    expect(codigos(conArbol('T_D', porV(), [{ criterio: 'V', tramos: [] }]))).toEqual(['sin_tramos']);
    expect(codigos(conArbol('T_D', porV(1, 2, 3), V([100, true], [80, true], [null, true])))).toEqual(['tramo_no_creciente']);
    expect(codigos(conArbol('T_D', porV(1, 2), V([null, true], [80, true])))).toEqual(['ultimo_tramo_cerrado', 'tramo_abierto_no_final', 'tramo_no_creciente']);
    expect(codigos(conArbol('T_D', porV(1, 2), V([0, true], [null, true])))).toEqual(['tramo_no_creciente']);
  });

  it('the last segment always reaches infinity', () => {
    expect(problemasGrupo(conArbol('T_D', porV(1, 2), V([80, true], [350, true])))).toEqual([
      { codigo: 'ultimo_tramo_cerrado', donde: { parametro: 'T_D', camino: [{ criterio: 'V', tramo: 1 }] } },
    ]);
  });

  it('each speed node has as many subtrees as the parameter has segments', () => {
    expect(problemasGrupo(conArbol('T_D', porV(1, 2, 3), V([80, true], [null, true])))).toEqual([
      { codigo: 'numero_de_tramos', donde: { parametro: 'T_D', camino: [] }, detalle: '3/2' },
    ]);
  });

  it('a speed node without a branching in the parameter', () => {
    expect(codigos(conArbol('T_voie', porV(1, 2)))).toEqual(['tramificacion_ausente']);
  });

  it('a branching that the tree does not use, or a repeated one', () => {
    expect(codigos(conArbol('T_D', { valor: 1 }))).toEqual(['tramificacion_sin_uso']);
    const repetida = [...V([80, true], [null, true]), ...V([100, true], [null, true])];
    expect(codigos(conArbol('T_D', porV(1, 2), repetida))).toEqual(['tramificacion_repetida']);
  });

  it('a branching of a list criterion or an unknown one', () => {
    expect(codigos(conArbol('T_voie', { valor: 1 }, [{ criterio: 'lado', tramos: [{ hasta: 1, incluido: true }] }]))).toEqual(['criterio_de_otro_tipo', 'tramificacion_sin_uso']);
    expect(codigos(conArbol('T_voie', { valor: 1 }, [{ criterio: 'peralte', tramos: [{ hasta: 1, incluido: true }] }]))).toEqual(['criterio_desconocido', 'tramificacion_sin_uso']);
  });
});

describe('parameter catalogue', () => {
  it('flags the parameters that are missing and those that are not in the catalogue', () => {
    const base = standard();
    const c: GrupoParametrosVia = { ...base, parametros: [...base.parametros.filter((p) => p.id !== 'T_susp'), { id: 'K', tramificaciones: [], arbol: { valor: 1 } }] };
    expect(problemasGrupo(c)).toEqual([
      { codigo: 'parametro_fuera_de_catalogo', donde: { camino: [] }, detalle: 'K' },
      { codigo: 'falta_parametro', donde: { camino: [] }, detalle: 'T_susp' },
    ]);
  });

  it('segment ends are integers', () => {
    expect(codigos(conArbol('T_D', porV(1, 2), V([80.5, true], [null, true])))).toEqual(['tramo_no_entero']);
  });
});

describe('problems of a group', () => {
  it('the parameters are those of the catalogue: not repeated, not unknown, not missing', () => {
    const base = standard();
    expect(codigos({ ...base, parametros: [...base.parametros, base.parametros[0]!] })).toEqual(['parametro_repetido']);
    expect(codigos({ ...base, parametros: [...base.parametros, { id: 'T_nuevo', tramificaciones: [], arbol: { valor: 1 } }] })).toEqual(['parametro_fuera_de_catalogo']);
    expect(codigos({ ...base, parametros: base.parametros.filter((p) => p.id !== 'T_susp') })).toEqual(['falta_parametro']);
  });
});

describe('criterios fijos', () => {
  it('they are the track type, the side and the speed, in that order, with the values of the table from left to right', () => {
    expect(CRITERIOS.map((c) => c.id)).toEqual(['tipo_via', 'lado', 'V']);
    expect(CRITERIOS[0]).toEqual({ id: 'tipo_via', tipo: 'lista', valores: ['balasto_mal', 'balasto_bueno', 'sin_balasto'] });
    expect(CRITERIOS[1]).toEqual({ id: 'lado', tipo: 'lista', valores: ['interior', 'exterior'] });
    expect(CRITERIOS[2]).toEqual({ id: 'V', tipo: 'intervalos', unidad: 'km/h', minimo: 0 });
  });

  it('a group does not store them: a file with criteria is rejected', () => {
    expect(standard()).not.toHaveProperty('criterios');
  });
});

describe('problems of the collection', () => {
  it('the groups have a name, different in each one, and there is at least one', () => {
    const c = coleccionStandard();
    const g = c.grupos[0]!;
    expect(problemasColeccion(c)).toEqual([]);
    expect(problemasColeccion({ ...c, grupos: [] }).map((p) => p.codigo)).toEqual(['sin_grupos']);
    const mal = { ...c, grupos: [g, { ...g, nombre: ' ' }, { ...g, nombre: 'standard ' }] };
    expect(problemasColeccion(mal)).toEqual([
      { codigo: 'grupo_sin_nombre', donde: { camino: [] }, detalle: '2' },
      { codigo: 'grupo_repetido', donde: { camino: [] }, detalle: 'standard' },
    ]);
  });
});

describe('fichero', () => {
  /** The standard file with a change made to its JSON. */
  function standardCambiado(cambio: (json: any) => void): string {
    const json = JSON.parse(TEXTO_STANDARD);
    cambio(json);
    return JSON.stringify(json);
  }

  it('serializing and reading again gives the same collection', () => {
    const c = coleccionStandard();
    expect(leerColeccion(serializarColeccion(c))).toEqual({ ok: true, coleccion: c });
  });

  it('rejects badly written JSON and an unknown schema version', () => {
    expect(leerColeccion('{')).toEqual({ ok: false, errores: [{ codigo: 'json_no_valido' }] });
    expect(leerColeccion(standardCambiado((j) => (j.version_esquema = 5)))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: '5' }] });
  });

  it('only reads the current version: earlier ones stored the criteria', () => {
    for (const version of [1, 2, 3]) {
      expect(leerColeccion(standardCambiado((j) => (j.version_esquema = version)))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: String(version) }] });
    }
  });

  it('reads the safety factors of the standard collection: K per direction and point, and k\'', () => {
    expect(standard().seguridad).toEqual({
      K: { lateral: { pt: 1.2, otros_altos: 1.2, otros_bajos: 1 }, vertical: { pt: 1.2, otros_altos: 1, otros_bajos: 1 } },
      k_pantografo: 1,
    });
  });

  it('requires the safety factors and rejects whatever is not a number or an unknown key', () => {
    const sin = standardCambiado((j) => delete j.grupos[0].seguridad);
    expect(leerColeccion(sin)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].seguridad', esperado: 'objeto' }] });
    const texto = standardCambiado((j) => (j.grupos[0].seguridad.K.vertical.pt = '1,2'));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].seguridad.K.vertical.pt', esperado: 'número' }] });
    const extra = standardCambiado((j) => (j.grupos[0].seguridad.K.lateral.otros = 1));
    expect(leerColeccion(extra)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.grupos[0].seguridad.K.lateral.otros' }] });
  });

  it('rejects unknown keys, such as a calculated result stored by mistake', () => {
    const texto = standardCambiado((j) => (j.grupos[0].parametros[7].resultado = 0.77));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.grupos[0].parametros[7].resultado' }] });
  });

  it('rejects the criteria, which are no longer stored', () => {
    const texto = standardCambiado((j) => (j.grupos[0].criterios = []));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.grupos[0].criterios' }] });
  });

  it('requires the description of each group and the branching of each parameter, even if empty', () => {
    const sinDescripcion = standardCambiado((j) => delete j.grupos[0].descripcion);
    expect(leerColeccion(sinDescripcion)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].descripcion', esperado: 'texto' }] });
    const texto = standardCambiado((j) => delete j.grupos[0].parametros[0].tramificaciones);
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].parametros[0].tramificaciones', esperado: 'lista' }] });
  });

  it('indicates the path of a value with the wrong type', () => {
    const texto = standardCambiado((j) => (j.grupos[0].parametros[7].arbol.valor = '0,77'));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].parametros[7].arbol.valor', esperado: 'número' }] });
  });
});

describe('double extension of the collections', () => {
  it('it is added when saving if missing, and a bare .json becomes .track.json', () => {
    expect(conExtensionColeccion('C:\\obras\\standard')).toBe('C:\\obras\\standard.track.json');
    expect(conExtensionColeccion('C:\\obras\\standard.json')).toBe('C:\\obras\\standard.track.json');
    expect(conExtensionColeccion('C:\\obras\\standard.TRACK.json')).toBe('C:\\obras\\standard.TRACK.json');
    expect(conExtensionColeccion('C:\\obras\\v1.2')).toBe('C:\\obras\\v1.2.track.json');
  });
});
