import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CRITERIOS } from '../src/core/parametrosVia/catalogo';
import { prepararConsulta } from '../src/core/parametrosVia/consulta';
import { conExtensionColeccion, leerColeccion, serializarColeccion } from '../src/core/parametrosVia/fichero';
import type { ColeccionParametrosVia, GrupoParametrosVia, Nodo, Parametro, Tramificacion } from '../src/core/parametrosVia/modelo';
import { problemasColeccion, problemasGrupo } from '../src/core/parametrosVia/validacion';

const TEXTO_STANDARD = readFileSync(new URL('../datos/coleccion-standard.track.json', import.meta.url), 'utf8');

function coleccionStandard(): ColeccionParametrosVia {
  const l = leerColeccion(TEXTO_STANDARD);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const standard = (): GrupoParametrosVia => coleccionStandard().grupos[0]!;

/** Una copia de la colección standard con otro árbol (y, si se dan, otras tramificaciones) para un parámetro. */
function conArbol(id: string, arbol: Nodo, tramificaciones?: Tramificacion[], base = standard()): GrupoParametrosVia {
  const cambiar = (p: Parametro): Parametro => ({ ...p, arbol, tramificaciones: tramificaciones ?? p.tramificaciones });
  return { ...base, parametros: base.parametros.map((p) => (p.id === id ? cambiar(p) : p)) };
}

const codigos = (c: GrupoParametrosVia) => problemasGrupo(c).map((p) => p.codigo);

const V = (...tramos: [number | null, boolean][]): Tramificacion[] => [{ criterio: 'V', tramos: tramos.map(([hasta, incluido]) => ({ hasta, incluido })) }];
const porV = (...valores: number[]): Nodo => ({ criterio: 'V', tramos: valores.map((valor) => ({ valor })) });

// La tabla de partida, fila a fila: tipo de vía, lado, Vmax y los valores de cada parámetro.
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

describe('colección standard', () => {
  it('se lee sin errores ni problemas', () => {
    expect(problemasGrupo(standard())).toEqual([]);
  });

  it.each(TABLA)('reproduce la fila %s, %s, V = %d', (tipo_via, lado, V, ...esperados) => {
    const { valores, errores } = prepararConsulta(standard()).resolverEscenario({ tipo_via, lado, V });
    expect(errores).toEqual({});
    expect(COLUMNAS.map((p) => valores[p])).toEqual(esperados);
  });

  it('un parámetro sin criterios no necesita escenario', () => {
    expect(prepararConsulta(standard()).resolver('T_charge', {})).toEqual({ ok: true, valor: 0.77, camino: [] });
  });

  it('un parámetro solo pide los criterios de su rama: sin balasto, T_D no depende de la velocidad', () => {
    const consulta = prepararConsulta(standard());
    expect(consulta.resolver('T_D', { tipo_via: 'sin_balasto' })).toMatchObject({ ok: true, valor: 0.005 });
    expect(consulta.resolver('T_D', { tipo_via: 'balasto_bueno' })).toEqual({ ok: false, error: { codigo: 'falta_criterio', criterio: 'V' } });
  });

  it('devuelve el camino del que sale el valor', () => {
    const r = prepararConsulta(standard()).resolver('T_D', { tipo_via: 'balasto_mal', V: 120 });
    expect(r).toEqual({ ok: true, valor: 0.015, camino: [{ criterio: 'tipo_via', rama: 0 }, { criterio: 'V', tramo: 1 }] });
  });
});

describe('tramos de velocidad, únicos para cada parámetro', () => {
  const td = (V: number) => prepararConsulta(standard()).resolver('T_D', { tipo_via: 'balasto_mal', V });

  it('el extremo incluido pertenece al tramo; justo por encima, al siguiente', () => {
    expect(td(80)).toMatchObject({ valor: 0.02 });
    expect(td(80.001)).toMatchObject({ valor: 0.015 });
    expect(td(0)).toMatchObject({ valor: 0.02 });
  });

  it('un extremo no incluido pasa al tramo siguiente', () => {
    const consulta = prepararConsulta(conArbol('T_D', porV(1, 2), V([80, false], [350, true])));
    expect(consulta.resolver('T_D', { V: 79.999 })).toMatchObject({ valor: 1 });
    expect(consulta.resolver('T_D', { V: 80 })).toMatchObject({ valor: 2 });
  });

  it('por debajo del mínimo no hay valor; por encima, el último tramo lo abarca todo', () => {
    expect(td(1000)).toMatchObject({ ok: true });
    expect(td(-1)).toEqual({ ok: false, error: { codigo: 'fuera_de_rango', criterio: 'V', valor: -1 } });
  });

  it('un último tramo abierto abarca todo lo que queda por encima', () => {
    const coleccion = conArbol('T_D', porV(1, 2), V([80, true], [null, true]));
    expect(problemasGrupo(coleccion)).toEqual([]);
    expect(prepararConsulta(coleccion).resolver('T_D', { V: 1000 })).toMatchObject({ valor: 2 });
  });

  it('todos los nodos de velocidad del parámetro comparten los mismos tramos', () => {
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

describe('errores de consulta', () => {
  const consulta = () => prepararConsulta(standard());

  it('un valor de lista no previsto', () => {
    expect(consulta().resolver('T_voie', { tipo_via: 'placa' })).toEqual({ ok: false, error: { codigo: 'valor_no_previsto', criterio: 'tipo_via', valor: 'placa' } });
  });

  it('un número donde se espera un valor de lista, y al revés', () => {
    expect(consulta().resolver('T_voie', { tipo_via: 3 })).toMatchObject({ ok: false, error: { codigo: 'valor_no_previsto' } });
    expect(consulta().resolver('T_D', { tipo_via: 'balasto_mal', V: 'rapido' })).toMatchObject({ ok: false, error: { codigo: 'valor_no_previsto' } });
  });

  it('un parámetro que no existe', () => {
    expect(consulta().resolver('K', {})).toEqual({ ok: false, error: { codigo: 'parametro_desconocido', parametro: 'K' } });
  });

  it('el escenario resuelto separa los valores de los errores', () => {
    const r = consulta().resolverEscenario({ tipo_via: 'balasto_mal' });
    expect(Object.keys(r.errores)).toEqual(['T_D', 'T_osc', 'T_osc_alfa']);
    expect(r.valores.T_voie).toBe(0.025);
  });
});

describe('problemas de las ramas', () => {
  it('un valor de lista sin rama y otro en dos ramas', () => {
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

  it('una rama cubre valores contiguos y en el orden del criterio, como una celda combinada', () => {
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

  it('una rama vacía o con un valor que no existe', () => {
    const c = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: [], arbol: { valor: 1 } },
        { valores: ['balasto_mal', 'balasto_bueno', 'sin_balasto', 'placa'], arbol: { valor: 2 } },
      ],
    });
    expect(codigos(c)).toEqual(['rama_vacia', 'valor_desconocido']);
  });

  it('los criterios van en el orden del catálogo y una sola vez por camino', () => {
    const todos = ['balasto_mal', 'balasto_bueno', 'sin_balasto'];
    const lado: Nodo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: { valor: 1 } }] };
    const ladoAntesQueTipo: Nodo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: { criterio: 'tipo_via', ramas: [{ valores: todos, arbol: { valor: 1 } }] } }] };
    expect(codigos(conArbol('T_voie', ladoAntesQueTipo))).toEqual(['criterio_fuera_de_orden']);
    const ladoDosVeces: Nodo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: lado }] };
    expect(codigos(conArbol('T_voie', ladoDosVeces))).toEqual(['criterio_fuera_de_orden']);
  });

  it('un criterio que no existe o de otro tipo', () => {
    expect(codigos(conArbol('T_voie', { criterio: 'peralte', ramas: [] }))).toEqual(['criterio_desconocido']);
    expect(codigos(conArbol('T_voie', { criterio: 'V', ramas: [{ valores: ['x'], arbol: { valor: 1 } }] }))).toEqual(['criterio_de_otro_tipo']);
    expect(codigos(conArbol('T_voie', { criterio: 'lado', tramos: [] }))).toEqual(['criterio_de_otro_tipo']);
  });
});

describe('problemas de las tramificaciones', () => {
  it('tramos vacíos, decrecientes o abiertos antes del final', () => {
    expect(codigos(conArbol('T_D', porV(), [{ criterio: 'V', tramos: [] }]))).toEqual(['sin_tramos']);
    expect(codigos(conArbol('T_D', porV(1, 2, 3), V([100, true], [80, true], [null, true])))).toEqual(['tramo_no_creciente']);
    expect(codigos(conArbol('T_D', porV(1, 2), V([null, true], [80, true])))).toEqual(['ultimo_tramo_cerrado', 'tramo_abierto_no_final', 'tramo_no_creciente']);
    expect(codigos(conArbol('T_D', porV(1, 2), V([0, true], [null, true])))).toEqual(['tramo_no_creciente']);
  });

  it('el último tramo llega siempre hasta el infinito', () => {
    expect(problemasGrupo(conArbol('T_D', porV(1, 2), V([80, true], [350, true])))).toEqual([
      { codigo: 'ultimo_tramo_cerrado', donde: { parametro: 'T_D', camino: [{ criterio: 'V', tramo: 1 }] } },
    ]);
  });

  it('cada nodo de velocidad tiene tantos subárboles como tramos tiene el parámetro', () => {
    expect(problemasGrupo(conArbol('T_D', porV(1, 2, 3), V([80, true], [null, true])))).toEqual([
      { codigo: 'numero_de_tramos', donde: { parametro: 'T_D', camino: [] }, detalle: '3/2' },
    ]);
  });

  it('un nodo de velocidad sin tramificación en el parámetro', () => {
    expect(codigos(conArbol('T_voie', porV(1, 2)))).toEqual(['tramificacion_ausente']);
  });

  it('una tramificación que el árbol no usa, o repetida', () => {
    expect(codigos(conArbol('T_D', { valor: 1 }))).toEqual(['tramificacion_sin_uso']);
    const repetida = [...V([80, true], [null, true]), ...V([100, true], [null, true])];
    expect(codigos(conArbol('T_D', porV(1, 2), repetida))).toEqual(['tramificacion_repetida']);
  });

  it('una tramificación de un criterio de lista o desconocido', () => {
    expect(codigos(conArbol('T_voie', { valor: 1 }, [{ criterio: 'lado', tramos: [{ hasta: 1, incluido: true }] }]))).toEqual(['criterio_de_otro_tipo', 'tramificacion_sin_uso']);
    expect(codigos(conArbol('T_voie', { valor: 1 }, [{ criterio: 'peralte', tramos: [{ hasta: 1, incluido: true }] }]))).toEqual(['criterio_desconocido', 'tramificacion_sin_uso']);
  });
});

describe('catálogo de parámetros', () => {
  it('señala los parámetros que faltan y los que no están en el catálogo', () => {
    const base = standard();
    const c: GrupoParametrosVia = { ...base, parametros: [...base.parametros.filter((p) => p.id !== 'T_susp'), { id: 'K', tramificaciones: [], arbol: { valor: 1 } }] };
    expect(problemasGrupo(c)).toEqual([
      { codigo: 'parametro_fuera_de_catalogo', donde: { camino: [] }, detalle: 'K' },
      { codigo: 'falta_parametro', donde: { camino: [] }, detalle: 'T_susp' },
    ]);
  });

  it('los finales de tramo son enteros', () => {
    expect(codigos(conArbol('T_D', porV(1, 2), V([80.5, true], [null, true])))).toEqual(['tramo_no_entero']);
  });
});

describe('problemas de un grupo', () => {
  it('los parámetros son los del catálogo: ni repetidos, ni desconocidos, ni de menos', () => {
    const base = standard();
    expect(codigos({ ...base, parametros: [...base.parametros, base.parametros[0]!] })).toEqual(['parametro_repetido']);
    expect(codigos({ ...base, parametros: [...base.parametros, { id: 'T_nuevo', tramificaciones: [], arbol: { valor: 1 } }] })).toEqual(['parametro_fuera_de_catalogo']);
    expect(codigos({ ...base, parametros: base.parametros.filter((p) => p.id !== 'T_susp') })).toEqual(['falta_parametro']);
  });
});

describe('criterios fijos', () => {
  it('son el tipo de vía, el lado y la velocidad, en ese orden, con los valores de la tabla de izquierda a derecha', () => {
    expect(CRITERIOS.map((c) => c.id)).toEqual(['tipo_via', 'lado', 'V']);
    expect(CRITERIOS[0]).toEqual({ id: 'tipo_via', tipo: 'lista', valores: ['balasto_mal', 'balasto_bueno', 'sin_balasto'] });
    expect(CRITERIOS[1]).toEqual({ id: 'lado', tipo: 'lista', valores: ['interior', 'exterior'] });
    expect(CRITERIOS[2]).toEqual({ id: 'V', tipo: 'intervalos', unidad: 'km/h', minimo: 0 });
  });

  it('un grupo no los guarda: un fichero con criterios se rechaza', () => {
    expect(standard()).not.toHaveProperty('criterios');
  });
});

describe('problemas de la colección', () => {
  it('los grupos tienen nombre, distinto en cada uno, y hay al menos uno', () => {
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
  /** El fichero standard con un cambio hecho sobre su JSON. */
  function standardCambiado(cambio: (json: any) => void): string {
    const json = JSON.parse(TEXTO_STANDARD);
    cambio(json);
    return JSON.stringify(json);
  }

  it('serializar y volver a leer da la misma colección', () => {
    const c = coleccionStandard();
    expect(leerColeccion(serializarColeccion(c))).toEqual({ ok: true, coleccion: c });
  });

  it('rechaza un JSON mal escrito y una versión de esquema desconocida', () => {
    expect(leerColeccion('{')).toEqual({ ok: false, errores: [{ codigo: 'json_no_valido' }] });
    expect(leerColeccion(standardCambiado((j) => (j.version_esquema = 5)))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: '5' }] });
  });

  it('solo lee la versión actual: las anteriores guardaban los criterios', () => {
    for (const version of [1, 2, 3]) {
      expect(leerColeccion(standardCambiado((j) => (j.version_esquema = version)))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: String(version) }] });
    }
  });

  it('lee los factores de seguridad de la colección standard: K por dirección y punto, y k\'', () => {
    expect(standard().seguridad).toEqual({
      K: { lateral: { pt: 1.2, otros_altos: 1.2, otros_bajos: 1 }, vertical: { pt: 1.2, otros_altos: 1, otros_bajos: 1 } },
      k_pantografo: 1,
    });
  });

  it('exige los factores de seguridad y rechaza lo que no sea un número o una clave desconocida', () => {
    const sin = standardCambiado((j) => delete j.grupos[0].seguridad);
    expect(leerColeccion(sin)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].seguridad', esperado: 'objeto' }] });
    const texto = standardCambiado((j) => (j.grupos[0].seguridad.K.vertical.pt = '1,2'));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].seguridad.K.vertical.pt', esperado: 'número' }] });
    const extra = standardCambiado((j) => (j.grupos[0].seguridad.K.lateral.otros = 1));
    expect(leerColeccion(extra)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.grupos[0].seguridad.K.lateral.otros' }] });
  });

  it('rechaza claves desconocidas, como un resultado calculado guardado por error', () => {
    const texto = standardCambiado((j) => (j.grupos[0].parametros[7].resultado = 0.77));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.grupos[0].parametros[7].resultado' }] });
  });

  it('rechaza los criterios, que ya no se guardan', () => {
    const texto = standardCambiado((j) => (j.grupos[0].criterios = []));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.grupos[0].criterios' }] });
  });

  it('exige la descripción de cada grupo y la tramificación de cada parámetro, aunque estén vacías', () => {
    const sinDescripcion = standardCambiado((j) => delete j.grupos[0].descripcion);
    expect(leerColeccion(sinDescripcion)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].descripcion', esperado: 'texto' }] });
    const texto = standardCambiado((j) => delete j.grupos[0].parametros[0].tramificaciones);
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].parametros[0].tramificaciones', esperado: 'lista' }] });
  });

  it('indica la ruta de un valor con el tipo equivocado', () => {
    const texto = standardCambiado((j) => (j.grupos[0].parametros[7].arbol.valor = '0,77'));
    expect(leerColeccion(texto)).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.grupos[0].parametros[7].arbol.valor', esperado: 'número' }] });
  });
});

describe('doble extensión de las colecciones', () => {
  it('se añade al guardar si falta, y un .json suelto pasa a .track.json', () => {
    expect(conExtensionColeccion('C:\\obras\\standard')).toBe('C:\\obras\\standard.track.json');
    expect(conExtensionColeccion('C:\\obras\\standard.json')).toBe('C:\\obras\\standard.track.json');
    expect(conExtensionColeccion('C:\\obras\\standard.TRACK.json')).toBe('C:\\obras\\standard.TRACK.json');
    expect(conExtensionColeccion('C:\\obras\\v1.2')).toBe('C:\\obras\\v1.2.track.json');
  });
});
