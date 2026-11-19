import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prepararConsulta } from '../src/core/parametrosVia/consulta';
import { leerColeccion, serializarColeccion } from '../src/core/parametrosVia/fichero';
import type { ColeccionParametrosVia, Nodo } from '../src/core/parametrosVia/modelo';
import { problemasColeccion } from '../src/core/parametrosVia/validacion';

const TEXTO_STANDARD = readFileSync(new URL('./datos/coleccion-standard.json', import.meta.url), 'utf8');

function standard(): ColeccionParametrosVia {
  const l = leerColeccion(TEXTO_STANDARD);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

/** Una copia de la colección standard con otro árbol para un parámetro, o con otros criterios. */
function conArbol(id: string, arbol: Nodo, base = standard()): ColeccionParametrosVia {
  return { ...base, parametros: base.parametros.map((p) => (p.id === id ? { ...p, arbol } : p)) };
}

const codigos = (c: ColeccionParametrosVia) => problemasColeccion(c).map((p) => p.codigo);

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
    expect(problemasColeccion(standard())).toEqual([]);
  });

  it.each(TABLA)('reproduce la fila %s, %s, V = %d', (tipo_via, lado, V, ...esperados) => {
    const { valores, errores } = prepararConsulta(standard()).resolverEscenario({ tipo_via, lado, V });
    expect(errores).toEqual({});
    expect(COLUMNAS.map((p) => valores[p])).toEqual(esperados);
  });

  it('un parámetro sin criterios no necesita escenario', () => {
    expect(prepararConsulta(standard()).resolver('T_charge', {})).toEqual({ ok: true, valor: 0.77, camino: [] });
  });

  it('un parámetro solo pide los criterios de su rama', () => {
    const consulta = prepararConsulta(standard());
    expect(consulta.resolver('T_D', { tipo_via: 'sin_balasto' })).toMatchObject({ ok: true, valor: 0.005 });
    expect(consulta.resolver('T_D', { tipo_via: 'balasto_bueno' })).toEqual({ ok: false, error: { codigo: 'falta_criterio', criterio: 'V' } });
  });

  it('devuelve el camino del que sale el valor', () => {
    const r = prepararConsulta(standard()).resolver('T_D', { tipo_via: 'balasto_mal', V: 120 });
    expect(r).toEqual({ ok: true, valor: 0.015, camino: [{ criterio: 'tipo_via', rama: 1 }, { criterio: 'V', tramo: 1 }] });
  });
});

describe('tramos de velocidad', () => {
  const td = (V: number) => prepararConsulta(standard()).resolver('T_D', { tipo_via: 'balasto_mal', V });

  it('el extremo incluido pertenece al tramo; justo por encima, al siguiente', () => {
    expect(td(80)).toMatchObject({ valor: 0.02 });
    expect(td(80.001)).toMatchObject({ valor: 0.015 });
    expect(td(0)).toMatchObject({ valor: 0.02 });
  });

  it('un extremo no incluido pasa al tramo siguiente', () => {
    const base = standard();
    const coleccion = conArbol('T_D', {
      criterio: 'V',
      tramos: [
        { hasta: 80, incluido: false, arbol: { valor: 1 } },
        { hasta: 350, incluido: true, arbol: { valor: 2 } },
      ],
    }, base);
    const consulta = prepararConsulta(coleccion);
    expect(consulta.resolver('T_D', { V: 79.999 })).toMatchObject({ valor: 1 });
    expect(consulta.resolver('T_D', { V: 80 })).toMatchObject({ valor: 2 });
  });

  it('fuera de los tramos declarados no hay valor', () => {
    expect(td(351)).toEqual({ ok: false, error: { codigo: 'fuera_de_rango', criterio: 'V', valor: 351 } });
    expect(td(-1)).toEqual({ ok: false, error: { codigo: 'fuera_de_rango', criterio: 'V', valor: -1 } });
  });

  it('un último tramo abierto abarca todo lo que queda por encima', () => {
    const coleccion = conArbol('T_D', { criterio: 'V', tramos: [{ hasta: 80, incluido: true, arbol: { valor: 1 } }, { hasta: null, incluido: true, arbol: { valor: 2 } }] });
    expect(problemasColeccion(coleccion)).toEqual([]);
    expect(prepararConsulta(coleccion).resolver('T_D', { V: 1000 })).toMatchObject({ valor: 2 });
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

describe('problemas de una colección', () => {
  it('un valor de lista sin rama y otro en dos ramas', () => {
    const c = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: ['sin_balasto', 'balasto_mal'], arbol: { valor: 1 } },
        { valores: ['balasto_mal'], arbol: { valor: 2 } },
      ],
    });
    expect(problemasColeccion(c)).toEqual([
      { codigo: 'valor_en_varias_ramas', donde: { parametro: 'T_voie', camino: [{ criterio: 'tipo_via', rama: 1 }] }, detalle: 'balasto_mal' },
      { codigo: 'valor_sin_rama', donde: { parametro: 'T_voie', camino: [] }, detalle: 'balasto_bueno' },
    ]);
  });

  it('una rama vacía o con un valor que no existe', () => {
    const c = conArbol('T_voie', {
      criterio: 'tipo_via',
      ramas: [
        { valores: [], arbol: { valor: 1 } },
        { valores: ['sin_balasto', 'balasto_mal', 'balasto_bueno', 'placa'], arbol: { valor: 2 } },
      ],
    });
    expect(codigos(c)).toEqual(['rama_vacia', 'valor_desconocido']);
  });

  it('los criterios van en el orden de la colección y una sola vez por camino', () => {
    const lado = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: { valor: 1 } }] };
    const ladoAntesQueTipo = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: { criterio: 'tipo_via', ramas: [{ valores: ['sin_balasto', 'balasto_mal', 'balasto_bueno'], arbol: { valor: 1 } }] } }] };
    expect(codigos(conArbol('T_voie', ladoAntesQueTipo))).toEqual(['criterio_fuera_de_orden']);
    const ladoDosVeces = { criterio: 'lado', ramas: [{ valores: ['interior', 'exterior'], arbol: lado }] };
    expect(codigos(conArbol('T_voie', ladoDosVeces))).toEqual(['criterio_fuera_de_orden']);
  });

  it('un criterio que no existe o de otro tipo', () => {
    expect(codigos(conArbol('T_voie', { criterio: 'peralte', ramas: [] }))).toEqual(['criterio_desconocido']);
    expect(codigos(conArbol('T_voie', { criterio: 'V', ramas: [{ valores: ['x'], arbol: { valor: 1 } }] }))).toEqual(['criterio_de_otro_tipo']);
    expect(codigos(conArbol('T_voie', { criterio: 'lado', tramos: [] }))).toEqual(['criterio_de_otro_tipo']);
  });

  it('tramos vacíos, decrecientes o abiertos antes del final', () => {
    expect(codigos(conArbol('T_D', { criterio: 'V', tramos: [] }))).toEqual(['sin_tramos']);
    const decrecientes = { criterio: 'V', tramos: [{ hasta: 100, incluido: true, arbol: { valor: 1 } }, { hasta: 80, incluido: true, arbol: { valor: 2 } }] };
    expect(codigos(conArbol('T_D', decrecientes))).toEqual(['tramo_no_creciente']);
    const abiertoEnMedio = { criterio: 'V', tramos: [{ hasta: null, incluido: true, arbol: { valor: 1 } }, { hasta: 80, incluido: true, arbol: { valor: 2 } }] };
    expect(codigos(conArbol('T_D', abiertoEnMedio))).toEqual(['tramo_abierto_no_final', 'tramo_no_creciente']);
    const desdeElMinimo = { criterio: 'V', tramos: [{ hasta: 0, incluido: true, arbol: { valor: 1 } }] };
    expect(codigos(conArbol('T_D', desdeElMinimo))).toEqual(['tramo_no_creciente']);
  });

  it('identificadores repetidos, criterios sin valores y nombre vacío', () => {
    const base = standard();
    const c: ColeccionParametrosVia = {
      ...base,
      nombre: ' ',
      criterios: [...base.criterios, { id: 'lado', nombre: 'Lado', tipo: 'lista', valores: [] }],
      parametros: [...base.parametros, base.parametros[0]!],
    };
    expect(codigos(c)).toEqual(['nombre_vacio', 'criterio_repetido', 'criterio_sin_valores', 'parametro_repetido']);
  });
});

describe('fichero', () => {
  it('serializar y volver a leer da la misma colección', () => {
    const c = standard();
    expect(leerColeccion(serializarColeccion(c))).toEqual({ ok: true, coleccion: c });
  });

  it('rechaza un JSON mal escrito y una versión de esquema desconocida', () => {
    expect(leerColeccion('{')).toEqual({ ok: false, errores: [{ codigo: 'json_no_valido' }] });
    const otraVersion = TEXTO_STANDARD.replace('"version_esquema": 1', '"version_esquema": 2');
    expect(leerColeccion(otraVersion)).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: '2' }] });
  });

  it('rechaza claves desconocidas, como un resultado calculado guardado por error', () => {
    const conCalculado = TEXTO_STANDARD.replace('"arbol": { "valor": 0.77 }', '"arbol": { "valor": 0.77 }, "resultado": 0.77');
    expect(leerColeccion(conCalculado)).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.parametros[7].resultado' }] });
  });

  it('rechaza claves de otro tipo de criterio', () => {
    const lado = TEXTO_STANDARD.replace('"id": "lado",', '"id": "lado", "minimo": 0,');
    expect(leerColeccion(lado)).toMatchObject({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.criterios[1].minimo' }] });
  });

  it('indica la ruta de un valor con el tipo equivocado', () => {
    const textoEnLugarDeNumero = TEXTO_STANDARD.replace('"arbol": { "valor": 0.77 }', '"arbol": { "valor": "0,77" }');
    expect(leerColeccion(textoEnLugarDeNumero)).toEqual({
      ok: false,
      errores: [{ codigo: 'forma_no_valida', ruta: '$.parametros[7].arbol.valor', esperado: 'número' }],
    });
  });
});
