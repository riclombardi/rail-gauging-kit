import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contornoCompleto } from '../src/core/galibos/geometria';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';
import { cambiarSobreancho, elegirGaliboDePartesAltas, ErrorEdicionInfraestructura, proyectoNuevo } from '../src/core/infraestructura/edicion';
import { entradaDeSeccion } from '../src/core/infraestructura/entrada';
import type { CalculoAleatorio } from '../src/core/infraestructura/aleatorios';
import { contornoImplantacion, sobreanchoMaximo } from '../src/core/infraestructura/implantacion';
import { problemasProyecto } from '../src/core/infraestructura/validacion';
import type { SeccionInfraestructura } from '../src/core/infraestructura/modelo';

const l = leerColeccionGalibos(readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;
const todos = coleccion.galibos.flatMap((_, i) => resolverGalibo(coleccion, i) ?? []);
const G1 = galibo('partes_altas', 'G1');
const GA = galibo('partes_altas', 'GA');

const seccion = (radio: number | null, radioVertical: number | null = null): SeccionInfraestructura => ({ nombre: 's', tipo_via: 'x', velocidad: 100, radio_horizontal: radio, peralte: 0, insuficiencia_peralte: 0, radio_vertical: radioVertical });
const desplazamientos = (g: GaliboResuelto, radio: number | null, sobreancho = 0, radioVertical: number | null = null) =>
  contornoImplantacion(g, entradaDeSeccion(seccion(radio, radioVertical)), sobreancho).map((v) => ({ x: v.referencia.x, h: v.referencia.h, dx: Math.sign(v.referencia.x) * (Math.abs(v.implantacion.x) - Math.abs(v.referencia.x)), dh: v.implantacion.h - v.referencia.h }));

describe('installation contour: horizontal projection', () => {
  it('in G1, curve to the right of R = 200 m: the right side (inside) widens by 50/R − 0,185 and the left (outside) by 60/R − 0,225', () => {
    const d = desplazamientos(G1, 200);
    for (const p of d.filter((q) => q.x > 0)) expect(p.dx).toBeCloseTo(50 / 200 - 0.185, 12);
    for (const p of d.filter((q) => q.x < 0)) expect(p.dx).toBeCloseTo(-(60 / 200 - 0.225), 12);
  });

  it('with a curve to the left, the sides swap', () => {
    const d = desplazamientos(G1, -200);
    for (const p of d.filter((q) => q.x > 0)) expect(p.dx).toBeCloseTo(60 / 200 - 0.225, 12);
    for (const p of d.filter((q) => q.x < 0)) expect(p.dx).toBeCloseTo(-(50 / 200 - 0.185), 12);
  });

  it('the radius is taken in absolute value: R and −R give the same widening on the inside', () => {
    const interiorDerecha = desplazamientos(G1, 300).find((p) => p.x > 0)!.dx;
    const interiorIzquierda = desplazamientos(G1, -300).find((p) => p.x < 0)!.dx;
    expect(interiorDerecha).toBe(-interiorIzquierda);
  });

  it('the heights do not change and the contour has the same vertices as the reference one', () => {
    const v = contornoImplantacion(G1, entradaDeSeccion(seccion(200)), 0);
    const referencia = contornoCompleto(G1.puntos, 'partes_altas');
    expect(v.map((q) => q.referencia)).toEqual(referencia);
    for (const q of v) expect(q.implantacion.h).toBe(q.referencia.h);
  });

  it('the axis vertices (b = 0) do not move', () => {
    const v = contornoImplantacion(G1, entradaDeSeccion(seccion(200)), 0.01).filter((q) => q.referencia.x === 0);
    expect(v.length).toBeGreaterThan(0);
    for (const q of v) expect(q.implantacion).toEqual(q.referencia);
  });

  it('on a straight (infinite radius) the projection by the radius is 0 with the G1 formulas', () => {
    for (const p of desplazamientos(G1, null)) expect(p.dx).toBeCloseTo(0, 12);
  });

  it('in GA the projection depends on k_h, which changes with the height of each point', () => {
    const d = desplazamientos(GA, 200).filter((q) => q.x > 0);
    const bajo = d.find((q) => q.h === 1.17)!; // k_h = 0
    const alto = d.find((q) => q.h === 4.08)!; // k_h = 1
    expect(bajo.dx).toBeCloseTo(50 / 200 - 0.185, 12);
    expect(alto.dx).toBeCloseTo(50 / 200 - 0.185 + 0.065, 12);
    const medio = d.find((q) => q.h === 3.88)!; // k_h = 1
    expect(medio.dx).toBeCloseTo(0.065 + 0.065, 12);
  });
});

describe('track gauge widening (l − l_nom) and its projection ((l − l_nom) / 2)', () => {
  // GA with l_max = 1,455 m: its maximum track gauge widening is 20 mm, and that of G1, 30 mm
  const conGaMasEstrecho = todos.map((g) => (g.tipo === 'partes_altas' && g.nombre === 'GA' ? { ...g, datos: { ...g.datos, lmax: 1.455 } } : g));

  it('a new project starts with the maximum track gauge widening, l_max − l_nom of the upper-parts gauge', () => {
    expect(proyectoNuevo(todos, ['standard'], 'S').sobreancho).toBe(30);
    expect(sobreanchoMaximo(conGaMasEstrecho.find((g) => g.nombre === 'GA')!)).toBeCloseTo(20, 9);
  });

  it('when choosing another upper-parts gauge, the widening stays at what it was, unless it exceeds the maximum of the new one', () => {
    const p = { ...proyectoNuevo(todos, ['standard'], 'S'), sobreancho: 12 };
    expect(elegirGaliboDePartesAltas(p, conGaMasEstrecho, 'GA').sobreancho).toBe(12);
    const enMaximo = proyectoNuevo(todos, ['standard'], 'S'); // 30 mm
    expect(elegirGaliboDePartesAltas(enMaximo, conGaMasEstrecho, 'GA').sobreancho).toBeCloseTo(20, 9);
  });

  it('the projection due to the widening is half the widening: with 30 mm of widening, 15 mm on each side', () => {
    for (const p of desplazamientos(G1, null, 0.03).filter((q) => q.x !== 0)) expect(Math.abs(p.dx)).toBeCloseTo(0.015, 12);
  });

  it('adds half the widening on each side: S_l = (l − l_nom) / 2', () => {
    const sin = desplazamientos(G1, 200, 0);
    const con = desplazamientos(G1, 200, 0.02);
    con.forEach((p, k) => {
      if (p.x === 0) expect(p.dx).toBe(0);
      else expect(Math.abs(p.dx - sin[k]!.dx)).toBeCloseTo(0.01, 12);
    });
  });

  it('on a straight, the track gauge widening is the only thing that widens the contour', () => {
    for (const p of desplazamientos(G1, null, 0.03).filter((q) => q.x !== 0)) expect(Math.abs(p.dx)).toBeCloseTo(0.015, 12);
  });

  it('the maximum is l_max − l_nom of the gauge, in millimetres: 30 mm in G1', () => {
    expect(sobreanchoMaximo(G1)).toBe(30);
  });

  it('it is written from 0 to the maximum; outside that range or without being a number, it fails', () => {
    const p = proyectoNuevo(todos, ['standard'], 'S');
    expect(cambiarSobreancho(p, todos, 12.5).sobreancho).toBe(12.5);
    expect(cambiarSobreancho(p, todos, 30).sobreancho).toBe(30);
    for (const valor of [-1, 30.001, Number.NaN]) expect(() => cambiarSobreancho(p, todos, valor)).toThrow(ErrorEdicionInfraestructura);
  });

  it('a project with a track gauge widening out of range (for example, when changing gauge) has a problem', () => {
    const p = proyectoNuevo(todos, ['standard'], 'S');
    expect(problemasProyecto({ ...p, sobreancho: 31 }, todos, ['standard']).map((q) => [q.codigo, q.detalle])).toEqual([['sobreancho_fuera_de_rango', '30']]);
    expect(problemasProyecto({ ...p, sobreancho: 30 }, todos, ['standard'])).toEqual([]);
  });
});

describe('installation contour: vertical projection and diagonal displacement', () => {
  const verticales = (g: GaliboResuelto, radio: number | null, radioVertical: number | null) => desplazamientos(g, radio, 0, radioVertical);

  it('with infinite vertical radius there is no vertical displacement', () => {
    for (const p of verticales(G1, 200, null)) expect(p.dh).toBeCloseTo(0, 12);
  });

  it('in G1 with Rv = 500 m: the points exposed downwards go down min(h; 50/Rv) = 0,1 m, and those exposed upwards go up 50/Rv = 0,1 m', () => {
    const d = verticales(G1, null, 500).filter((p) => p.x > 0); // right side, from bottom to top; the axis one separately
    // points 1, 2 and 3 downwards; 4, 5, 6 and 7 upwards the contour comes down the right side: first points 7, 6, 5 and 4, and then 3, 2 and 1
    [0.1, 0.1, 0.1, 0.1, -0.1, -0.1, -0.1].forEach((esperado, k) => expect(d[k]!.dh).toBeCloseTo(esperado, 12));
    const eje = verticales(G1, null, 500).find((p) => p.x === 0)!;
    expect(eje.dh).toBeCloseTo(0.1, 12);
  });

  it('the vertical displacement is the same on both sides of the axis, and does not depend on the horizontal radius', () => {
    const derecha = verticales(G1, 200, 500).filter((p) => p.x > 0).map((p) => p.dh);
    const izquierda = verticales(G1, 200, 500).filter((p) => p.x < 0).map((p) => p.dh);
    izquierda.forEach((dh, k) => expect(dh).toBeCloseTo([...derecha].reverse()[k]!, 12));
  });

  it('the displacement is diagonal: point 4 of G1 (1,645; 3,25) with R = 200 and Rv = 500 moves 0,065 outwards and 0,1 upwards', () => {
    const p4 = contornoImplantacion(G1, entradaDeSeccion(seccion(200, 500)), 0).find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!;
    expect(p4.implantacion.x).toBeCloseTo(1.645 + (50 / 200 - 0.185), 12);
    expect(p4.implantacion.h).toBeCloseTo(3.25 + 0.1, 12);
  });

  it('the downward projection does not go below h = 0: in GI1 with Rv = 200 (50/Rv = 0,25), a point at 0,13 m goes down only 0,13', () => {
    const GI1 = galibo('partes_bajas', 'GI1');
    for (const v of contornoImplantacion(GI1, entradaDeSeccion(seccion(null, 200)), 0)) {
      expect(v.implantacion.h).toBeGreaterThanOrEqual(-1e-12);
      expect(v.referencia.h - v.implantacion.h).toBeCloseTo(Math.min(v.referencia.h, 0.25), 12);
    }
  });

  it('a point exposed upwards and downwards is duplicated: two vertices with the same reference point, ordered along the path', () => {
    const punta = { ...G1, puntos: [{ b: 1, h: 0.4 }, { b: 1.5, h: 1 }, { b: 1, h: 2 }, { b: 0.5, h: 2.5 }] };
    const v = contornoImplantacion(punta, entradaDeSeccion(seccion(null, 500)), 0);
    const delPunto = (lado: 1 | -1) => v.filter((q) => q.referencia.x === lado * 1.5 && q.referencia.h === 1);
    expect(delPunto(1)).toHaveLength(2);
    expect(delPunto(-1)).toHaveLength(2);
    // on the left it goes up (the one that goes down first) and on the right it comes down (the one that goes up first)
    expect(delPunto(-1).map((q) => q.implantacion.h)).toEqual([1 - 0.1, 1 + 0.1]);
    expect(delPunto(1).map((q) => q.implantacion.h)).toEqual([1 + 0.1, 1 - 0.1]);
    expect(v).toHaveLength(11); // left: 4 points, the duplicate and the axis one; right: 4 points and the duplicate
  });
});

describe('breakdown of the displacement of each vertex', () => {
  const aleatorioFijo: CalculoAleatorio = (punto) => ({ lateral: 0.01, arriba: punto.expuestoArriba ? 0.02 : 0, abajo: punto.expuestoAbajo ? 0.03 : 0 });
  const cuasiestaticoFijo = (): { lateral: number; arriba: number } => ({ lateral: 0.004, arriba: 0.005 });
  const entradaCurva = entradaDeSeccion(seccion(200, 500));
  const vertices = contornoImplantacion(G1, entradaCurva, 0.03, aleatorioFijo, cuasiestaticoFijo);

  it('at each vertex, what each direction adds up is what the vertex moved, with sign', () => {
    for (const v of vertices) {
      const l = v.desglose.lateral;
      const vert = v.desglose.vertical;
      expect(v.implantacion.x - v.referencia.x).toBeCloseTo(l.sobreancho + l.saliente + l.cuasiestatico + l.aleatorio, 12);
      expect(v.implantacion.h - v.referencia.h).toBeCloseTo(vert.saliente + vert.cuasiestatico + vert.aleatorio, 12);
    }
  });

  it('point 4 of G1 (1,645; 3,25), on the right, which is the inside: widening 0,015, projection 50/200 − 0,185 = 0,065, qs and random, and upwards the projection 50/500 = 0,1', () => {
    const d = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose;
    expect(d.lateral.sobreancho).toBeCloseTo(0.015, 12);
    expect(d.lateral.saliente).toBeCloseTo(0.065, 12);
    expect(d.lateral.cuasiestatico).toBeCloseTo(0.004, 12);
    expect(d.lateral.aleatorio).toBeCloseTo(0.01, 12);
    expect(d.vertical.saliente).toBeCloseTo(0.1, 12);
    expect(d.vertical.cuasiestatico).toBeCloseTo(0.005, 12);
    expect(d.vertical.aleatorio).toBeCloseTo(0.02, 12);
  });

  it('on the left the lateral terms carry a negative sign (outwards), and the vertical ones are the same', () => {
    const der = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose;
    const izq = vertices.find((v) => v.referencia.x === -1.645 && v.referencia.h === 3.25)!.desglose;
    expect(izq.lateral.sobreancho).toBeCloseTo(-0.015, 12);
    expect(izq.lateral.cuasiestatico).toBeCloseTo(-0.004, 12);
    expect(izq.lateral.aleatorio).toBeCloseTo(-0.01, 12);
    expect(izq.vertical).toEqual(der.vertical);
  });

  it('a point exposed downwards goes down: its vertical terms carry a negative sign, and the vertical qs do not count', () => {
    const d = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 1.17)!.desglose;
    expect(d.vertical.saliente).toBeCloseTo(-0.1, 12); // min(h_CR; 50/Rv) with h = 1,17
    expect(d.vertical.cuasiestatico).toBe(0);
    expect(d.vertical.aleatorio).toBeCloseTo(-0.03, 12);
  });

  it('axis points have no lateral breakdown', () => {
    const eje = vertices.find((v) => v.referencia.x === 0)!.desglose;
    expect(Object.values(eje.lateral)).toEqual([0, 0, 0, 0]);
  });

  it('without quasi-static or random effects, those terms are 0', () => {
    const solo = contornoImplantacion(G1, entradaCurva, 0.03);
    for (const v of solo) {
      expect(v.desglose.lateral.cuasiestatico).toBeCloseTo(0, 12);
      expect(v.desglose.lateral.aleatorio).toBeCloseTo(0, 12);
      expect(v.desglose.vertical.cuasiestatico).toBeCloseTo(0, 12);
      expect(v.desglose.vertical.aleatorio).toBeCloseTo(0, 12);
    }
  });
});

describe('basic values and detail of the vertices', () => {
  const entradaCurva = entradaDeSeccion({ ...seccion(200, 500), peralte: 100, insuficiencia_peralte: 80 });
  const fijo: CalculoAleatorio = () => ({ lateral: 0.01, arriba: 0.02, abajo: 0.03, detalle: { metodo: 'nominal', K: { lateral: null, vertical: null }, lateral: [{ fenomeno: 'T_osc', valor: 0.01, deVia: false, cuenta: true }], arriba: [{ fenomeno: 'T_No', valor: 0.02, deVia: true, cuenta: true }], abajo: [{ fenomeno: 'T_Nu', valor: 0.03, deVia: true, cuenta: true }] } });
  const vertices = contornoImplantacion(G1, entradaCurva, 0.03, fijo);

  it('each vertex carries h, b, k_h, s0, L, h_c0, D0 and I0 of the gauge and D (the cant in absolute value) and I (the deficiency) of the section, in metres', () => {
    const d = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose.datos;
    expect(d).toEqual({ h: 3.25, b: 1.645, kh: null, s0: 0.4, L: 1.5, hc0: 0.5, D0: 0.05, I0: 0.05, D: 0.1, I: 0.08 });
  });

  it('the cant enters in absolute value', () => {
    const e = entradaDeSeccion({ ...seccion(200, 500), peralte: -100, insuficiencia_peralte: 80 });
    expect(contornoImplantacion(G1, e, 0)[0]!.desglose.datos.D).toBeCloseTo(0.1, 12);
  });

  it('in GA, k_h and s0 are those of the height of the point', () => {
    const ga = galibo('partes_altas', 'GA');
    const v = contornoImplantacion(ga, entradaCurva, 0).find((q) => q.referencia.x === 1.36 && q.referencia.h === 3.88)!;
    expect(v.desglose.datos.kh).toBeCloseTo(1, 12);
    expect(v.desglose.datos.s0).toBeCloseTo(0.3, 12);
  });

  it('the vertex carries the lateral random terms and the vertical ones of the direction in which it moves', () => {
    const arriba = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose.aleatorios!;
    expect(arriba.sentido).toBe('arriba');
    expect(arriba.vertical.map((t) => t.fenomeno)).toEqual(['T_No']);
    expect(arriba.lateral.map((t) => t.fenomeno)).toEqual(['T_osc']);
    const abajo = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 1.17)!.desglose.aleatorios!;
    expect(abajo.sentido).toBe('abajo');
    expect(abajo.vertical.map((t) => t.fenomeno)).toEqual(['T_Nu']);
  });

  it('without a random phenomena calculation there is no detail', () => {
    expect(contornoImplantacion(G1, entradaCurva, 0)[0]!.desglose.aleatorios).toBeNull();
  });
});
