import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entradaDeSeccion } from '../src/core/infraestructura/entrada';
import {
  anadirSeccion,
  cambiarCombinacion,
  cambiarMetodo,
  cambiarPantografo,
  duplicarSeccion,
  elegirGaliboDePartesAltas,
  elegirGaliboDePartesBajas,
  ErrorEdicionInfraestructura,
  escribirNumero,
  escribirRadio,
  escribirTipoVia,
  nombreLibreDeSeccion,
  proyectoNuevo,
  quitarSeccion,
  renombrarSeccion,
  seccionNueva,
} from '../src/core/infraestructura/edicion';
import { conExtensionInfraestructura, leerProyecto, serializarProyecto } from '../src/core/infraestructura/fichero';
import { buscarGalibo, corregirGalibos, galibosDePartesAltas, galibosDePartesBajasCompatibles, sonCompatibles } from '../src/core/infraestructura/galibos';
import { TIPOS_VIA, type ProyectoInfraestructura } from '../src/core/infraestructura/modelo';
import { problemasProyecto } from '../src/core/infraestructura/validacion';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';

const TEXTO = readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8');
/** The gauges of the default collection, resolved. */
function galibos(): GaliboResuelto[] {
  const l = leerColeccionGalibos(TEXTO);
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion.galibos.flatMap((_, i) => resolverGalibo(l.coleccion, i) ?? []);
}
const GRUPOS = ['standard', 'otro'];
const nuevo = () => proyectoNuevo(galibos(), GRUPOS, 'Section 1');
const codigoDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErrorEdicionInfraestructura) return e.codigo;
    throw e;
  }
  return 'sin_error';
};

describe('section data for the calculation', () => {
  // a straight with infinite vertical radius, which is what results from deleting the two radii
  const s = { ...seccionNueva('S'), radio_horizontal: null, radio_vertical: null, velocidad: 120, peralte: 80, insuficiencia_peralte: 60 };

  it('a positive horizontal radius puts the inside on the right and a negative one on the left, and the rules only see the absolute value', () => {
    expect(entradaDeSeccion({ ...s, radio_horizontal: 400 })).toMatchObject({ radioHorizontal: 400, interior: 'derecha' });
    expect(entradaDeSeccion({ ...s, radio_horizontal: -400 })).toMatchObject({ radioHorizontal: 400, interior: 'izquierda' });
  });

  it('a straight, without radius, has infinite radius and no inside; the vertical radius is always an absolute value', () => {
    expect(entradaDeSeccion(s)).toMatchObject({ radioHorizontal: Number.POSITIVE_INFINITY, interior: null, radioVertical: Number.POSITIVE_INFINITY });
    expect(entradaDeSeccion({ ...s, radio_vertical: 2000 }).radioVertical).toBe(2000);
    expect(entradaDeSeccion({ ...s, radio_vertical: -2000 }).radioVertical).toBe(2000);
  });

  it('the rest of the data pass as they are, with the names of the calculation', () => {
    expect(entradaDeSeccion({ ...s, tipo_via: 'sin_balasto' })).toMatchObject({ tipoVia: 'sin_balasto', velocidad: 120, peralte: 80, insuficienciaPeralte: 60 });
  });
});

describe('choice of the gauges', () => {
  const c = galibos();
  const ancho = (nombre: string, tipo: 'partes_altas' | 'partes_bajas') => buscarGalibo(c, tipo, nombre)?.datos.lnom;

  it('the nominal width comes from the basic data, also by reference', () => {
    expect(ancho('G1', 'partes_altas')).toBe(1.435);
    expect(ancho('G2', 'partes_altas')).toBe(1.435); // by reference to G1
    expect(ancho('GEA16', 'partes_altas')).toBe(1.668);
    expect(ancho('GI1', 'partes_bajas')).toBe(1.435);
    expect(ancho('GEI2', 'partes_bajas')).toBe(1.668); // by reference to GEI1
    expect(ancho('GEE10', 'partes_bajas')).toBe(1);
  });

  it('the upper-parts ones, all of them; the lower-parts ones, only those of the same width, in collection order', () => {
    expect(galibosDePartesAltas(c)).toEqual(['G1', 'G2', 'GA', 'GB', 'GC', 'GEA16', 'GEB16', 'GEC16', 'GHE16', 'GEE10', 'GED10', 'BE1']);
    expect(galibosDePartesBajasCompatibles(c, 'G1')).toEqual(['GI1', 'GI2', 'GI3']);
    expect(galibosDePartesBajasCompatibles(c, 'GEA16')).toEqual(['GEI1', 'GEI2', 'GEI3']);
    expect(galibosDePartesBajasCompatibles(c, 'GED10')).toEqual(['GEE10']);
    expect(galibosDePartesBajasCompatibles(c, 'no existe')).toEqual([]);
  });

  it('two gauges are compatible if they have the same nominal width', () => {
    expect(sonCompatibles(c, 'G1', 'GI2')).toBe(true);
    expect(sonCompatibles(c, 'G1', 'GEI1')).toBe(false);
    expect(sonCompatibles(c, 'G1', 'no existe')).toBe(false);
  });
});

describe('proyecto nuevo', () => {
  it('it starts with the limit method, the first upper-parts gauge, the first compatible lower-parts one and the first group', () => {
    expect(nuevo()).toEqual({
      version_esquema: 1, metodo: 'limite', galibo_partes_altas: 'G1', galibo_partes_bajas: 'GI1', grupo_parametros_via: 'standard', sobreancho: 30, pantografo: false, expresion_oscilaciones: 'peralte', desplazamiento_via_manual: null, obstaculos_solidarios: false, combinacion_efectos: 'sin_combinacion',
      secciones: [{ nombre: 'Section 1', tipo_via: TIPOS_VIA[0], velocidad: 0, radio_horizontal: null, peralte: 0, insuficiencia_peralte: 0, radio_vertical: null }],
    });
  });

  it('no tiene problemas', () => {
    expect(problemasProyecto(nuevo(), galibos(), GRUPOS)).toEqual([]);
  });
});

describe('gauges of the project: the lower-parts one is always compatible', () => {
  const c = galibos();

  it('when changing the upper-parts one to another width, the lower-parts one moves to the first compatible one', () => {
    const p = elegirGaliboDePartesAltas(nuevo(), c, 'GEA16');
    expect(p).toMatchObject({ galibo_partes_altas: 'GEA16', galibo_partes_bajas: 'GEI1' });
    expect(elegirGaliboDePartesAltas(p, c, 'GED10')).toMatchObject({ galibo_partes_bajas: 'GEE10' });
    expect(elegirGaliboDePartesAltas(elegirGaliboDePartesAltas(nuevo(), c, 'GED10'), c, 'G1')).toMatchObject({ galibo_partes_bajas: 'GI1' });
  });

  it('if the width does not change, the chosen lower-parts one is kept', () => {
    const p = elegirGaliboDePartesBajas(nuevo(), c, 'GI3');
    expect(elegirGaliboDePartesAltas(p, c, 'GA')).toMatchObject({ galibo_partes_altas: 'GA', galibo_partes_bajas: 'GI3' });
  });

  it('only a compatible lower-parts gauge can be chosen, and an upper-parts one that exists', () => {
    expect(codigoDe(() => elegirGaliboDePartesBajas(nuevo(), c, 'GEI1'))).toBe('galibo_no_compatible');
    expect(codigoDe(() => elegirGaliboDePartesBajas(nuevo(), c, 'G1'))).toBe('galibo_no_compatible');
    expect(codigoDe(() => elegirGaliboDePartesAltas(nuevo(), c, 'GI1'))).toBe('galibo_inexistente');
    expect(codigoDe(() => elegirGaliboDePartesAltas(nuevo(), c, 'X'))).toBe('galibo_inexistente');
  });

  it('correcting leaves a consistent project as it is and fixes one that is not, also if a gauge disappears', () => {
    const p = nuevo();
    expect(corregirGalibos(p, c)).toBe(p);
    expect(corregirGalibos({ ...p, galibo_partes_bajas: 'GEI1' }, c).galibo_partes_bajas).toBe('GI1');
    expect(corregirGalibos({ ...p, galibo_partes_altas: 'borrado' }, c)).toMatchObject({ galibo_partes_altas: 'G1', galibo_partes_bajas: 'GI1' });
    const sinBajas = c.filter((g) => g.tipo !== 'partes_bajas');
    expect(corregirGalibos(p, sinBajas).galibo_partes_bajas).toBe('');
  });

  it('if no compatible lower-parts gauge remains, or no upper-parts one, it is said with its own warning', () => {
    const c = galibos();
    const sinBajas = corregirGalibos(nuevo(), c.filter((g) => g.tipo !== 'partes_bajas'));
    expect(problemasProyecto(sinBajas, c.filter((g) => g.tipo !== 'partes_bajas'), GRUPOS).map((p) => [p.codigo, p.detalle])).toEqual([['sin_galibo_bajas_compatible', 'G1']]);
    const sinAltas = corregirGalibos(nuevo(), []);
    expect(problemasProyecto(sinAltas, [], GRUPOS).map((p) => p.codigo)).toEqual(['sin_galibo_altas', 'sin_galibo_bajas_compatible']);
  });

  it('a project with incompatible gauges, which only a file can bring, is flagged and blocked', () => {
    const roto: ProyectoInfraestructura = { ...nuevo(), galibo_partes_bajas: 'GEI1' };
    expect(problemasProyecto(roto, c, GRUPOS).map((p) => [p.codigo, p.detalle])).toEqual([['galibos_no_compatibles', 'G1/GEI1']]);
    expect(problemasProyecto({ ...nuevo(), galibo_partes_altas: 'X' }, c, GRUPOS).map((p) => p.codigo)).toEqual(['galibo_altas_inexistente']);
    expect(problemasProyecto({ ...nuevo(), galibo_partes_bajas: 'X' }, c, GRUPOS).map((p) => p.codigo)).toEqual(['galibo_bajas_inexistente']);
  });
});

describe('method and track parameter group', () => {
  it('the method is nominal or limit', () => {
    expect(cambiarMetodo(nuevo(), 'limite').metodo).toBe('limite');
    expect(cambiarMetodo(nuevo(), 'verificacion').metodo).toBe('verificacion');
    expect(codigoDe(() => cambiarMetodo(nuevo(), 'otro' as never))).toBe('metodo_desconocido');
  });

  it('a group that does not exist in the library is flagged', () => {
    expect(problemasProyecto({ ...nuevo(), grupo_parametros_via: 'x' }, galibos(), GRUPOS).map((p) => p.codigo)).toEqual(['grupo_via_inexistente']);
  });
});

describe('pantograph gauge', () => {
  it('a new project does not calculate it; it is switched on and off with a yes or a no, and anything else is not valid', () => {
    expect(nuevo().pantografo).toBe(false);
    expect(cambiarPantografo(nuevo(), true).pantografo).toBe(true);
    expect(codigoDe(() => cambiarPantografo(nuevo(), 'si' as never))).toBe('valor_no_valido');
  });

  it('the file stores and reads it, and rejects what is not a yes or a no', () => {
    const p = cambiarPantografo(nuevo(), true);
    expect(leerProyecto(serializarProyecto(p))).toEqual({ ok: true, proyecto: p });
    expect(leerProyecto(JSON.stringify({ ...JSON.parse(serializarProyecto(nuevo())), pantografo: 'si' })).ok).toBe(false);
    expect(problemasProyecto({ ...nuevo(), pantografo: 'si' as never }, galibos(), GRUPOS).map((q) => [q.codigo, q.donde.campo])).toEqual([['valor_no_valido', 'pantografo']]);
  });
});

describe('combination of quasi-static and random effects', () => {
  it('a new project does not combine; that of EN 15273-3:2025 or that of 2014 can be chosen, and no other exists', () => {
    expect(nuevo().combinacion_efectos).toBe('sin_combinacion');
    expect(cambiarCombinacion(nuevo(), 'en_15273_3_2025').combinacion_efectos).toBe('en_15273_3_2025');
    expect(cambiarCombinacion(nuevo(), 'en_15273_3_2014').combinacion_efectos).toBe('en_15273_3_2014');
    expect(codigoDe(() => cambiarCombinacion(nuevo(), 'otra' as never))).toBe('combinacion_desconocida');
  });

  it('the file stores and reads it, and rejects a value that is not in the list', () => {
    const p = cambiarCombinacion(nuevo(), 'en_15273_3_2014');
    expect(leerProyecto(serializarProyecto(p))).toEqual({ ok: true, proyecto: p });
    const mala = JSON.stringify({ ...JSON.parse(serializarProyecto(nuevo())), combinacion_efectos: 'otra' });
    expect(leerProyecto(mala).ok).toBe(false);
    expect(problemasProyecto({ ...nuevo(), combinacion_efectos: 'otra' as never }, galibos(), GRUPOS).map((q) => q.codigo)).toEqual(['combinacion_desconocida']);
  });
});

describe('starting values of a section', () => {
  it('a new section starts straight, with both radii infinite', () => {
    expect(seccionNueva('S')).toMatchObject({ radio_horizontal: null, radio_vertical: null });
    const p = anadirSeccion(nuevo(), 'Otra');
    expect(p.secciones[1]).toMatchObject({ radio_horizontal: null, radio_vertical: null });
    expect(entradaDeSeccion(p.secciones[1]!)).toMatchObject({ radioHorizontal: Number.POSITIVE_INFINITY, interior: null, radioVertical: Number.POSITIVE_INFINITY });
  });
});

describe('secciones', () => {
  it('add, duplicate and remove: free names and always at least one', () => {
    const p = anadirSeccion(nuevo(), 'Section 1');
    expect(p.secciones.map((s) => s.nombre)).toEqual(['Section 1', 'Section 1 2']);
    const d = duplicarSeccion(escribirNumero(p, 0, 'velocidad', 120), 0);
    expect(d.secciones.map((s) => [s.nombre, s.velocidad])).toEqual([['Section 1', 120], ['Section 1 3', 120], ['Section 1 2', 0]]);
    expect(nombreLibreDeSeccion(d, 'Otra')).toBe('Otra');
    expect(quitarSeccion(d, 1).secciones).toHaveLength(2);
    expect(codigoDe(() => quitarSeccion(nuevo(), 0))).toBe('ultima_seccion');
    expect(codigoDe(() => quitarSeccion(nuevo(), 5))).toBe('seccion_inexistente');
  });

  it('renaming removes spaces and does not accept an empty or repeated name', () => {
    const p = anadirSeccion(nuevo(), 'B');
    expect(renombrarSeccion(p, 1, ' PK 12 ').secciones[1]!.nombre).toBe('PK 12');
    expect(codigoDe(() => renombrarSeccion(p, 1, '  '))).toBe('seccion_sin_nombre');
    expect(codigoDe(() => renombrarSeccion(p, 1, 'Section 1'))).toBe('seccion_repetida');
    expect(renombrarSeccion(p, 0, 'Section 1').secciones[0]!.nombre).toBe('Section 1');
  });

  it('each section has its track and dynamics data, and the others do not change', () => {
    const p = anadirSeccion(nuevo(), 'B');
    const q = escribirRadio(escribirNumero(escribirTipoVia(p, 1, 'sin_balasto'), 1, 'peralte', 100), 1, 'radio_horizontal', -300);
    expect(q.secciones[1]).toMatchObject({ tipo_via: 'sin_balasto', peralte: 100, radio_horizontal: -300 });
    expect(q.secciones[0]).toEqual(p.secciones[0]);
    expect(p.secciones[1]!.peralte).toBe(0); // the previous project does not change
  });

  it('radii accept null (infinity), and a radius of 0 becomes infinity; numbers, only finite values', () => {
    const p = nuevo();
    expect(escribirRadio(escribirRadio(p, 0, 'radio_vertical', 3000), 0, 'radio_vertical', null).secciones[0]!.radio_vertical).toBeNull();
    expect(escribirRadio(escribirRadio(p, 0, 'radio_horizontal', 400), 0, 'radio_horizontal', 0).secciones[0]!.radio_horizontal).toBeNull();
    expect(escribirRadio(escribirRadio(p, 0, 'radio_vertical', 3000), 0, 'radio_vertical', 0).secciones[0]!.radio_vertical).toBeNull();
    expect(escribirRadio(p, 0, 'radio_horizontal', -250).secciones[0]!.radio_horizontal).toBe(-250);
    expect(codigoDe(() => escribirRadio(p, 0, 'radio_horizontal', Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirNumero(p, 0, 'velocidad', Number.POSITIVE_INFINITY))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirTipoVia(p, 0, 'adoquines'))).toBe('tipo_via_desconocido');
    expect(codigoDe(() => escribirNumero(p, 0, 'radio_horizontal' as never, 1))).toBe('campo_desconocido');
  });
});

describe('validation of the sections', () => {
  // a curve: on a straight there can be no cant deficiency
  const con = (cambio: (p: ProyectoInfraestructura) => ProyectoInfraestructura) => problemasProyecto(cambio(escribirRadio(nuevo(), 0, 'radio_horizontal', 300)), galibos(), GRUPOS).map((p) => [p.codigo, p.donde.seccion, p.donde.campo]);

  it('flags a negative speed or cant deficiency, in its field, and accepts a negative cant (the body tilted towards the outside)', () => {
    expect(con((p) => escribirNumero(p, 0, 'peralte', -1))).toEqual([]);
    expect(con((p) => escribirNumero(p, 0, 'velocidad', -1))).toEqual([['valor_negativo', 0, 'velocidad']]);
    expect(con((p) => escribirNumero(p, 0, 'insuficiencia_peralte', -1))).toEqual([['valor_negativo', 0, 'insuficiencia_peralte']]);
  });

  it('flags empty or repeated names, a track type that does not exist and a radius of 0, which only a file can bring', () => {
    const p = anadirSeccion(nuevo(), 'B');
    const mal = { ...p, secciones: [{ ...p.secciones[0]!, nombre: ' ', tipo_via: 'x', radio_horizontal: 0 }, { ...p.secciones[1]!, nombre: 'Section 1' }, { ...p.secciones[1]!, nombre: 'Section 1' }] };
    expect(problemasProyecto(mal, galibos(), GRUPOS).map((q) => [q.codigo, q.donde.seccion, q.donde.campo])).toEqual([
      ['seccion_sin_nombre', 0, 'nombre'], ['tipo_via_desconocido', 0, 'tipo_via'], ['radio_nulo', 0, 'radio_horizontal'], ['seccion_repetida', 2, 'nombre'],
    ]);
  });

  it('a project without sections is flagged', () => {
    expect(problemasProyecto({ ...nuevo(), secciones: [] }, galibos(), GRUPOS).map((p) => p.codigo)).toEqual(['sin_secciones']);
  });

  it('a value that is not finite, which only a file can bring, is flagged', () => {
    const p = nuevo();
    const mal = { ...p, secciones: [{ ...p.secciones[0]!, velocidad: Number.NaN, radio_vertical: Number.POSITIVE_INFINITY }] };
    expect(problemasProyecto(mal, galibos(), GRUPOS).map((q) => [q.codigo, q.donde.campo])).toEqual([['valor_no_valido', 'velocidad'], ['valor_no_valido', 'radio_vertical']]);
  });
});

describe('project file', () => {
  const grande = (): ProyectoInfraestructura => {
    let p = elegirGaliboDePartesAltas(cambiarMetodo(nuevo(), 'limite'), galibos(), 'GEA16');
    p = escribirRadio(p, 0, 'radio_vertical', null); // the first section, with infinite vertical radius (null)
    for (let i = 2; i <= 100; i++) p = escribirRadio(escribirNumero(anadirSeccion(p, `Section ${i}`), i - 1, 'velocidad', i), i - 1, 'radio_horizontal', i % 2 ? i * 10 : -i * 10);
    return p;
  };

  it('it is read again the same, also with a hundred sections and with infinite radii (null)', () => {
    const p = grande();
    expect(p.secciones).toHaveLength(100);
    expect(leerProyecto(serializarProyecto(p))).toEqual({ ok: true, proyecto: p });
    expect(serializarProyecto(p)).toContain('"radio_vertical": null');
  });

  it('only the current version is read, and unknown keys and invalid shapes are rejected', () => {
    const json = JSON.parse(serializarProyecto(nuevo()));
    expect(leerProyecto('{').ok).toBe(false);
    expect(leerProyecto(JSON.stringify({ ...json, version_esquema: 2 }))).toEqual({ ok: false, errores: [{ codigo: 'version_no_admitida', detalle: '2' }] });
    expect(leerProyecto(JSON.stringify({ ...json, otra: 1 }))).toEqual({ ok: false, errores: [{ codigo: 'clave_desconocida', ruta: '$.otra' }] });
    expect(leerProyecto(JSON.stringify({ ...json, metodo: 'otro' })).ok).toBe(false);
    const rara = { ...json, secciones: [{ ...json.secciones[0], velocidad: 'rápido' }] };
    expect(leerProyecto(JSON.stringify(rara))).toEqual({ ok: false, errores: [{ codigo: 'forma_no_valida', ruta: '$.secciones[0].velocidad', esperado: 'número' }] });
  });

  it('the file stores only user data, without results', () => {
    expect(Object.keys(JSON.parse(serializarProyecto(nuevo())))).toEqual(['version_esquema', 'metodo', 'galibo_partes_altas', 'galibo_partes_bajas', 'grupo_parametros_via', 'sobreancho', 'pantografo', 'expresion_oscilaciones', 'desplazamiento_via_manual', 'obstaculos_solidarios', 'combinacion_efectos', 'secciones']);
  });

  it('the double extension is .infra.json', () => {
    expect(conExtensionInfraestructura('obra')).toBe('obra.infra.json');
    expect(conExtensionInfraestructura('obra.json')).toBe('obra.infra.json');
    expect(conExtensionInfraestructura('obra.infra.json')).toBe('obra.infra.json');
  });
});
