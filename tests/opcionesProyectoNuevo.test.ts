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

describe('un proyecto nuevo con las opciones de la configuración', () => {
  it('sin opciones, o con las de partida: el método límite, el primer grupo de la biblioteca, el sobreancho máximo, sin combinación, T_osc como insuficiencia de peralte y obstáculos no solidarios', () => {
    const p = proyectoNuevo(galibos, GRUPOS, 'S');
    expect(p).toMatchObject({ metodo: 'limite', grupo_parametros_via: 'standard', sobreancho: 30, combinacion_efectos: 'sin_combinacion', expresion_oscilaciones: 'peralte', obstaculos_solidarios: false });
    expect(con({})).toEqual(p);
  });

  it('cada opción se aplica al proyecto', () => {
    const p = con({ metodo: 'verificacion', combinacion_efectos: 'en_15273_3_2025', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true });
    expect(p).toMatchObject({ metodo: 'verificacion', sobreancho: 0, combinacion_efectos: 'en_15273_3_2025', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true });
    expect(problemasProyecto(p, galibos, GRUPOS)).toEqual([]);
  });

  it('el método puede ser cualquiera de los tres', () => {
    for (const metodo of ['nominal', 'limite', 'verificacion'] as const) expect(con({ metodo }).metodo).toBe(metodo);
  });

  it('el grupo de parámetros de vía es siempre el primero de la biblioteca por defecto', () => {
    expect(con({}).grupo_parametros_via).toBe('standard');
    expect(proyectoNuevo(galibos, ['otro', 'standard'], 'S').grupo_parametros_via).toBe('otro');
    expect(proyectoNuevo(galibos, [], 'S').grupo_parametros_via).toBe('');
  });

  it('el sobreancho depende del método: el máximo del gálibo de partes altas, l_max − l_nom (30 mm en G1), en el nominal y el límite, y 0 en la verificación', () => {
    expect(con({ metodo: 'nominal' }).sobreancho).toBe(30);
    expect(con({ metodo: 'limite' }).sobreancho).toBe(30);
    expect(con({ metodo: 'verificacion' }).sobreancho).toBe(0);
    expect(sobreanchoPorDefecto('verificacion')).toBe(0);
  });

  it('al cambiar de método en un proyecto, el sobreancho pasa al de partida del método nuevo', () => {
    const limite = con({ metodo: 'limite' });
    const verificacion = cambiarMetodoConSobreancho(limite, galibos, 'verificacion');
    expect(verificacion).toMatchObject({ metodo: 'verificacion', sobreancho: 0 });
    expect(cambiarMetodoConSobreancho(verificacion, galibos, 'nominal')).toMatchObject({ metodo: 'nominal', sobreancho: 30 });
  });

  it('una sección nueva empieza recta, con los dos radios infinitos', () => {
    expect(con({}).secciones[0]).toMatchObject({ radio_horizontal: null, radio_vertical: null });
  });
});

describe('lectura y escritura de las opciones guardadas', () => {
  it('lo que se guarda se lee igual', () => {
    const o: OpcionesProyectoNuevo = { metodo: 'verificacion', combinacion_efectos: 'en_15273_3_2014', expresion_oscilaciones: 'angulo', obstaculos_solidarios: true };
    expect(leerOpcionesProyectoNuevo(serializarOpcionesProyectoNuevo(o))).toEqual(o);
    expect(leerOpcionesProyectoNuevo(serializarOpcionesProyectoNuevo(OPCIONES_PROYECTO_NUEVO))).toEqual(OPCIONES_PROYECTO_NUEVO);
  });

  it('sin nada guardado, o con un texto que no es JSON, valen las de partida', () => {
    expect(leerOpcionesProyectoNuevo(null)).toEqual(OPCIONES_PROYECTO_NUEVO);
    expect(leerOpcionesProyectoNuevo('esto no es JSON')).toEqual(OPCIONES_PROYECTO_NUEVO);
    expect(leerOpcionesProyectoNuevo('[1, 2]')).toEqual(OPCIONES_PROYECTO_NUEVO);
  });

  it('un valor no válido se queda con el de partida y no estropea los demás', () => {
    const leido = leerOpcionesProyectoNuevo(JSON.stringify({ metodo: 'otro', combinacion_efectos: 'otra', expresion_oscilaciones: 'angulo', obstaculos_solidarios: 'si' }));
    expect(leido).toEqual({ metodo: 'limite', combinacion_efectos: 'sin_combinacion', expresion_oscilaciones: 'angulo', obstaculos_solidarios: false });
  });

  it('las claves de antes, el grupo y el sobreancho, se ignoran', () => {
    expect(leerOpcionesProyectoNuevo(JSON.stringify({ grupo_parametros_via: 'otro', sobreancho: 0, metodo: 'nominal' }))).toEqual({ ...OPCIONES_PROYECTO_NUEVO, metodo: 'nominal' });
  });
});
