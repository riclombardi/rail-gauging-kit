import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo } from '../src/core/galibos/resuelto';
import { proyectoNuevo } from '../src/core/infraestructura/edicion';
import { OPCIONES_PROYECTO_NUEVO, leerOpcionesProyectoNuevo, serializarOpcionesProyectoNuevo, type OpcionesProyectoNuevo } from '../src/core/infraestructura/opcionesProyectoNuevo';
import { problemasProyecto } from '../src/core/infraestructura/validacion';

const l = leerColeccionGalibos(readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const galibos = l.coleccion.galibos.flatMap((_, i) => resolverGalibo(l.coleccion, i) ?? []);
const GRUPOS = ['standard', 'otro'];
const con = (cambio: Partial<OpcionesProyectoNuevo>) => proyectoNuevo(galibos, GRUPOS, 'S', { ...OPCIONES_PROYECTO_NUEVO, ...cambio });

describe('un proyecto nuevo con las opciones de la configuración', () => {
  it('sin opciones, o con las de partida: el primer grupo, el sobreancho máximo, sin combinación, T_osc como insuficiencia de peralte y obstáculos no solidarios', () => {
    const p = proyectoNuevo(galibos, GRUPOS, 'S');
    expect(p).toMatchObject({ grupo_parametros_via: 'standard', sobreancho: 30, combinacion_efectos: 'sin_combinacion', expresion_oscilaciones: 'peralte', obstaculos_solidarios: false });
    expect(con({})).toEqual(p);
  });

  it('cada opción se aplica al proyecto', () => {
    const p = con({ grupo_parametros_via: 'otro', sobreancho: 12, combinacion_efectos: 'en_15273_3_2025', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true });
    expect(p).toMatchObject({ grupo_parametros_via: 'otro', sobreancho: 12, combinacion_efectos: 'en_15273_3_2025', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true });
    expect(problemasProyecto(p, galibos, GRUPOS)).toEqual([]);
  });

  it('un grupo que ya no existe en la biblioteca deja el primero', () => {
    expect(con({ grupo_parametros_via: 'borrado' }).grupo_parametros_via).toBe('standard');
  });

  it('el sobreancho nunca pasa del máximo del gálibo de partes altas (30 mm en G1)', () => {
    expect(con({ sobreancho: 50 }).sobreancho).toBe(30);
    expect(con({ sobreancho: 0 }).sobreancho).toBe(0);
  });

  it('una sección nueva empieza recta, con los dos radios infinitos', () => {
    expect(con({}).secciones[0]).toMatchObject({ radio_horizontal: null, radio_vertical: null });
  });
});

describe('lectura y escritura de las opciones guardadas', () => {
  it('lo que se guarda se lee igual', () => {
    const o: OpcionesProyectoNuevo = { grupo_parametros_via: 'otro', sobreancho: 15.5, combinacion_efectos: 'en_15273_3_2014', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true };
    expect(leerOpcionesProyectoNuevo(serializarOpcionesProyectoNuevo(o))).toEqual(o);
    expect(leerOpcionesProyectoNuevo(serializarOpcionesProyectoNuevo(OPCIONES_PROYECTO_NUEVO))).toEqual(OPCIONES_PROYECTO_NUEVO);
  });

  it('sin nada guardado, o con un texto que no es JSON, valen las de partida', () => {
    expect(leerOpcionesProyectoNuevo(null)).toEqual(OPCIONES_PROYECTO_NUEVO);
    expect(leerOpcionesProyectoNuevo('esto no es JSON')).toEqual(OPCIONES_PROYECTO_NUEVO);
    expect(leerOpcionesProyectoNuevo('[1, 2]')).toEqual(OPCIONES_PROYECTO_NUEVO);
  });

  it('un valor no válido se queda con el de partida y no estropea los demás', () => {
    const leido = leerOpcionesProyectoNuevo(JSON.stringify({ grupo_parametros_via: 'otro', sobreancho: -5, combinacion_efectos: 'otra', expresion_oscilaciones: 'angulo', obstaculos_solidarios: 'si' }));
    expect(leido).toEqual({ grupo_parametros_via: 'otro', sobreancho: null, combinacion_efectos: 'sin_combinacion', expresion_oscilaciones: 'angulo', obstaculos_solidarios: false });
  });
});
