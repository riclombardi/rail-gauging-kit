import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contornoCompleto } from '../src/core/galibos/geometria';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';
import { cambiarSobreancho, elegirGaliboDePartesAltas, ErrorEdicionInfraestructura, proyectoNuevo } from '../src/core/infraestructura/edicion';
import { entradaDeSeccion } from '../src/core/infraestructura/entrada';
import { contornoImplantacion, sobreanchoMaximo } from '../src/core/infraestructura/implantacion';
import { problemasProyecto } from '../src/core/infraestructura/validacion';
import type { SeccionInfraestructura } from '../src/core/infraestructura/modelo';

const l = leerColeccionGalibos(readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;
const todos = coleccion.galibos.flatMap((_, i) => resolverGalibo(coleccion, i) ?? []);
const G1 = galibo('partes_altas', 'G1');
const GA = galibo('partes_altas', 'GA');

const seccion = (radio: number | null): SeccionInfraestructura => ({ nombre: 's', tipo_via: 'x', velocidad: 100, radio_horizontal: radio, peralte: 0, insuficiencia_peralte: 0, radio_vertical: null });
const desplazamientos = (g: GaliboResuelto, radio: number | null, sobreancho = 0) =>
  contornoImplantacion(g, entradaDeSeccion(seccion(radio)), sobreancho).map((v) => ({ x: v.referencia.x, h: v.referencia.h, dx: Math.sign(v.referencia.x) * (Math.abs(v.implantacion.x) - Math.abs(v.referencia.x)), dh: v.implantacion.h - v.referencia.h }));

describe('contorno de implantación: saliente horizontal', () => {
  it('en G1, curva a la derecha de R = 200 m: el lado derecho (interior) se ensancha 50/R − 0,185 y el izquierdo (exterior) 60/R − 0,225', () => {
    const d = desplazamientos(G1, 200);
    for (const p of d.filter((q) => q.x > 0)) expect(p.dx).toBeCloseTo(50 / 200 - 0.185, 12);
    for (const p of d.filter((q) => q.x < 0)) expect(p.dx).toBeCloseTo(-(60 / 200 - 0.225), 12);
  });

  it('con curva a la izquierda, los lados se cambian', () => {
    const d = desplazamientos(G1, -200);
    for (const p of d.filter((q) => q.x > 0)) expect(p.dx).toBeCloseTo(60 / 200 - 0.225, 12);
    for (const p of d.filter((q) => q.x < 0)) expect(p.dx).toBeCloseTo(-(50 / 200 - 0.185), 12);
  });

  it('el radio se toma en valor absoluto: R y −R dan el mismo ensanche en el lado del interior', () => {
    const interiorDerecha = desplazamientos(G1, 300).find((p) => p.x > 0)!.dx;
    const interiorIzquierda = desplazamientos(G1, -300).find((p) => p.x < 0)!.dx;
    expect(interiorDerecha).toBe(-interiorIzquierda);
  });

  it('las alturas no cambian y el contorno tiene los mismos vértices que el de referencia', () => {
    const v = contornoImplantacion(G1, entradaDeSeccion(seccion(200)), 0);
    const referencia = contornoCompleto(G1.puntos, 'partes_altas');
    expect(v.map((q) => q.referencia)).toEqual(referencia);
    for (const q of v) expect(q.implantacion.h).toBe(q.referencia.h);
  });

  it('los vértices del eje (b = 0) no se mueven', () => {
    const v = contornoImplantacion(G1, entradaDeSeccion(seccion(200)), 0.01).filter((q) => q.referencia.x === 0);
    expect(v.length).toBeGreaterThan(0);
    for (const q of v) expect(q.implantacion).toEqual(q.referencia);
  });

  it('en una recta (radio infinito) el saliente por el radio es 0 con las fórmulas de G1', () => {
    for (const p of desplazamientos(G1, null)) expect(p.dx).toBeCloseTo(0, 12);
  });

  it('en GA el saliente depende de k_h, que cambia con la altura de cada punto', () => {
    const d = desplazamientos(GA, 200).filter((q) => q.x > 0);
    const bajo = d.find((q) => q.h === 1.17)!; // k_h = 0
    const alto = d.find((q) => q.h === 4.08)!; // k_h = 1
    expect(bajo.dx).toBeCloseTo(50 / 200 - 0.185, 12);
    expect(alto.dx).toBeCloseTo(50 / 200 - 0.185 + 0.065, 12);
    const medio = d.find((q) => q.h === 3.88)!; // k_h = 1
    expect(medio.dx).toBeCloseTo(0.065 + 0.065, 12);
  });
});

describe('sobreancho de vía (l − l_nom) y su saliente ((l − l_nom) / 2)', () => {
  // GA con l_max = 1,455 m: su sobreancho máximo es 20 mm, y el de G1, 30 mm
  const conGaMasEstrecho = todos.map((g) => (g.tipo === 'partes_altas' && g.nombre === 'GA' ? { ...g, datos: { ...g.datos, lmax: 1.455 } } : g));

  it('un proyecto nuevo empieza con el sobreancho máximo, l_max − l_nom del gálibo de partes altas', () => {
    expect(proyectoNuevo(todos, ['standard'], 'S').sobreancho).toBe(30);
    expect(sobreanchoMaximo(conGaMasEstrecho.find((g) => g.nombre === 'GA')!)).toBeCloseTo(20, 9);
  });

  it('al elegir otro gálibo de partes altas, el sobreancho se queda en lo que valía, salvo que supere el máximo del nuevo', () => {
    const p = { ...proyectoNuevo(todos, ['standard'], 'S'), sobreancho: 12 };
    expect(elegirGaliboDePartesAltas(p, conGaMasEstrecho, 'GA').sobreancho).toBe(12);
    const enMaximo = proyectoNuevo(todos, ['standard'], 'S'); // 30 mm
    expect(elegirGaliboDePartesAltas(enMaximo, conGaMasEstrecho, 'GA').sobreancho).toBeCloseTo(20, 9);
  });

  it('el saliente por el sobreancho es la mitad del sobreancho: con 30 mm de sobreancho, 15 mm a cada lado', () => {
    for (const p of desplazamientos(G1, null, 0.03).filter((q) => q.x !== 0)) expect(Math.abs(p.dx)).toBeCloseTo(0.015, 12);
  });

  it('suma a cada lado la mitad del sobreancho: S_l = (l − l_nom) / 2', () => {
    const sin = desplazamientos(G1, 200, 0);
    const con = desplazamientos(G1, 200, 0.02);
    con.forEach((p, k) => {
      if (p.x === 0) expect(p.dx).toBe(0);
      else expect(Math.abs(p.dx - sin[k]!.dx)).toBeCloseTo(0.01, 12);
    });
  });

  it('en una recta, el sobreancho es lo único que ensancha el contorno', () => {
    for (const p of desplazamientos(G1, null, 0.03).filter((q) => q.x !== 0)) expect(Math.abs(p.dx)).toBeCloseTo(0.015, 12);
  });

  it('el máximo es l_max − l_nom del gálibo, en milímetros: 30 mm en G1', () => {
    expect(sobreanchoMaximo(G1)).toBe(30);
  });

  it('se escribe de 0 al máximo; fuera de ese rango o sin ser un número, falla', () => {
    const p = proyectoNuevo(todos, ['standard'], 'S');
    expect(cambiarSobreancho(p, todos, 12.5).sobreancho).toBe(12.5);
    expect(cambiarSobreancho(p, todos, 30).sobreancho).toBe(30);
    for (const valor of [-1, 30.001, Number.NaN]) expect(() => cambiarSobreancho(p, todos, valor)).toThrow(ErrorEdicionInfraestructura);
  });

  it('un proyecto con un sobreancho fuera de rango (por ejemplo, al cambiar de gálibo) tiene un problema', () => {
    const p = proyectoNuevo(todos, ['standard'], 'S');
    expect(problemasProyecto({ ...p, sobreancho: 31 }, todos, ['standard']).map((q) => [q.codigo, q.detalle])).toEqual([['sobreancho_fuera_de_rango', '30']]);
    expect(problemasProyecto({ ...p, sobreancho: 30 }, todos, ['standard'])).toEqual([]);
  });
});
