import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo } from '../src/core/galibos/resuelto';
import { cambiarMetodoConSobreancho, proyectoNuevo, sobreanchoPorDefecto } from '../src/core/infraestructura/edicion';
import { OPCIONES_PROYECTO_NUEVO, leerOpcionesProyectoNuevo, serializarOpcionesProyectoNuevo, type OpcionesProyectoNuevo } from '../src/core/infraestructura/opcionesProyectoNuevo';
import { problemasProyecto } from '../src/core/infraestructura/validacion';

const l = leerColeccionGalibos(readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const galibos = l.coleccion.galibos.flatMap((_, i) => resolverGalibo(l.coleccion, i) ?? []);
const GRUPOS = ['standard', 'otro'];
const con = (cambio: Partial<OpcionesProyectoNuevo>) => proyectoNuevo(galibos, GRUPOS, 'S', { ...OPCIONES_PROYECTO_NUEVO, ...cambio });

describe('a new project with the settings options', () => {
  it('without options, or with the starting ones: the limit method, the first library group, the maximum track gauge widening, no combination, T_osc as cant deficiency and unattached obstacles', () => {
    const p = proyectoNuevo(galibos, GRUPOS, 'S');
    expect(p).toMatchObject({ metodo: 'limite', grupo_parametros_via: 'standard', sobreancho: 30, combinacion_efectos: 'sin_combinacion', expresion_oscilaciones: 'peralte', obstaculos_solidarios: false });
    expect(con({})).toEqual(p);
  });

  it('each option is applied to the project', () => {
    const p = con({ metodo: 'verificacion', combinacion_efectos: 'en_15273_3_2025', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true });
    expect(p).toMatchObject({ metodo: 'verificacion', sobreancho: 0, combinacion_efectos: 'en_15273_3_2025', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true });
    expect(problemasProyecto(p, galibos, GRUPOS)).toEqual([]);
  });

  it('the method can be any of the three', () => {
    for (const metodo of ['nominal', 'limite', 'verificacion'] as const) expect(con({ metodo }).metodo).toBe(metodo);
  });

  it('the track parameter group is always the first one of the default library', () => {
    expect(con({}).grupo_parametros_via).toBe('standard');
    expect(proyectoNuevo(galibos, ['otro', 'standard'], 'S').grupo_parametros_via).toBe('otro');
    expect(proyectoNuevo(galibos, [], 'S').grupo_parametros_via).toBe('');
  });

  it('the track gauge widening depends on the method: the maximum of the upper-parts gauge, l_max − l_nom (30 mm in G1), in the nominal and limit methods, and 0 in verification', () => {
    expect(con({ metodo: 'nominal' }).sobreancho).toBe(30);
    expect(con({ metodo: 'limite' }).sobreancho).toBe(30);
    expect(con({ metodo: 'verificacion' }).sobreancho).toBe(0);
    expect(sobreanchoPorDefecto('verificacion')).toBe(0);
  });

  it('when changing method in a project, the track gauge widening moves to the starting one of the new method', () => {
    const limite = con({ metodo: 'limite' });
    const verificacion = cambiarMetodoConSobreancho(limite, galibos, 'verificacion');
    expect(verificacion).toMatchObject({ metodo: 'verificacion', sobreancho: 0 });
    expect(cambiarMetodoConSobreancho(verificacion, galibos, 'nominal')).toMatchObject({ metodo: 'nominal', sobreancho: 30 });
  });

  it('a new section starts straight, with both radii infinite', () => {
    expect(con({}).secciones[0]).toMatchObject({ radio_horizontal: null, radio_vertical: null });
  });
});

describe('reading and writing of the stored options', () => {
  it('what is stored is read the same', () => {
    const o: OpcionesProyectoNuevo = { metodo: 'verificacion', combinacion_efectos: 'en_15273_3_2014', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true };
    expect(leerOpcionesProyectoNuevo(serializarOpcionesProyectoNuevo(o))).toEqual(o);
    expect(leerOpcionesProyectoNuevo(serializarOpcionesProyectoNuevo(OPCIONES_PROYECTO_NUEVO))).toEqual(OPCIONES_PROYECTO_NUEVO);
  });

  it('with nothing stored, or with a text that is not JSON, the starting ones apply', () => {
    expect(leerOpcionesProyectoNuevo(null)).toEqual(OPCIONES_PROYECTO_NUEVO);
    expect(leerOpcionesProyectoNuevo('this is not JSON')).toEqual(OPCIONES_PROYECTO_NUEVO);
    expect(leerOpcionesProyectoNuevo('[1, 2]')).toEqual(OPCIONES_PROYECTO_NUEVO);
  });

  it('an invalid value keeps the starting one and does not spoil the others', () => {
    const leido = leerOpcionesProyectoNuevo(JSON.stringify({ metodo: 'otro', combinacion_efectos: 'otra', expresion_oscilaciones: 'angulo', obstaculos_solidarios: 'si' }));
    expect(leido).toEqual({ metodo: 'limite', combinacion_efectos: 'sin_combinacion', expresion_oscilaciones: 'angulo', obstaculos_solidarios: false });
  });

  it('the old keys, the group and the track gauge widening, are ignored', () => {
    expect(leerOpcionesProyectoNuevo(JSON.stringify({ grupo_parametros_via: 'otro', sobreancho: 0, metodo: 'nominal' }))).toEqual({ ...OPCIONES_PROYECTO_NUEVO, metodo: 'nominal' });
  });
});
