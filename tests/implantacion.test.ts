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

const l = leerColeccionGalibos(readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errores));
const coleccion = l.coleccion;
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => resolverGalibo(coleccion, coleccion.galibos.findIndex((g) => g.tipo === tipo && g.nombre === nombre))!;
const todos = coleccion.galibos.flatMap((_, i) => resolverGalibo(coleccion, i) ?? []);
const G1 = galibo('partes_altas', 'G1');
const GA = galibo('partes_altas', 'GA');

const seccion = (radio: number | null, radioVertical: number | null = null): SeccionInfraestructura => ({ nombre: 's', tipo_via: 'x', velocidad: 100, radio_horizontal: radio, peralte: 0, insuficiencia_peralte: 0, radio_vertical: radioVertical });
const desplazamientos = (g: GaliboResuelto, radio: number | null, sobreancho = 0, radioVertical: number | null = null) =>
  contornoImplantacion(g, entradaDeSeccion(seccion(radio, radioVertical)), sobreancho).map((v) => ({ x: v.referencia.x, h: v.referencia.h, dx: Math.sign(v.referencia.x) * (Math.abs(v.implantacion.x) - Math.abs(v.referencia.x)), dh: v.implantacion.h - v.referencia.h }));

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

describe('contorno de implantación: saliente vertical y desplazamiento diagonal', () => {
  const verticales = (g: GaliboResuelto, radio: number | null, radioVertical: number | null) => desplazamientos(g, radio, 0, radioVertical);

  it('con radio vertical infinito no hay desplazamiento vertical', () => {
    for (const p of verticales(G1, 200, null)) expect(p.dh).toBeCloseTo(0, 12);
  });

  it('en G1 con Rv = 500 m: los puntos expuestos hacia abajo bajan min(h; 50/Rv) = 0,1 m, y los expuestos hacia arriba suben 50/Rv = 0,1 m', () => {
    const d = verticales(G1, null, 500).filter((p) => p.x > 0); // lado derecho, de abajo arriba; el del eje aparte
    // puntos 1, 2 y 3 hacia abajo; 4, 5, 6 y 7 hacia arriba
    // el contorno baja por la derecha: primero los puntos 7, 6, 5 y 4, y después el 3, el 2 y el 1
    [0.1, 0.1, 0.1, 0.1, -0.1, -0.1, -0.1].forEach((esperado, k) => expect(d[k]!.dh).toBeCloseTo(esperado, 12));
    const eje = verticales(G1, null, 500).find((p) => p.x === 0)!;
    expect(eje.dh).toBeCloseTo(0.1, 12);
  });

  it('el desplazamiento vertical es el mismo a los dos lados del eje, y no depende del radio horizontal', () => {
    const derecha = verticales(G1, 200, 500).filter((p) => p.x > 0).map((p) => p.dh);
    const izquierda = verticales(G1, 200, 500).filter((p) => p.x < 0).map((p) => p.dh);
    izquierda.forEach((dh, k) => expect(dh).toBeCloseTo([...derecha].reverse()[k]!, 12));
  });

  it('el desplazamiento es diagonal: el punto 4 de G1 (1,645; 3,25) con R = 200 y Rv = 500 se mueve 0,065 hacia fuera y 0,1 hacia arriba', () => {
    const p4 = contornoImplantacion(G1, entradaDeSeccion(seccion(200, 500)), 0).find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!;
    expect(p4.implantacion.x).toBeCloseTo(1.645 + (50 / 200 - 0.185), 12);
    expect(p4.implantacion.h).toBeCloseTo(3.25 + 0.1, 12);
  });

  it('el saliente hacia abajo no baja de h = 0: en GI1 con Rv = 200 (50/Rv = 0,25), un punto a 0,13 m baja solo 0,13', () => {
    const GI1 = galibo('partes_bajas', 'GI1');
    for (const v of contornoImplantacion(GI1, entradaDeSeccion(seccion(null, 200)), 0)) {
      expect(v.implantacion.h).toBeGreaterThanOrEqual(-1e-12);
      expect(v.referencia.h - v.implantacion.h).toBeCloseTo(Math.min(v.referencia.h, 0.25), 12);
    }
  });

  it('un punto expuesto hacia arriba y hacia abajo se duplica: dos vértices con el mismo punto de referencia, ordenados según el recorrido', () => {
    const punta = { ...G1, puntos: [{ b: 1, h: 0.4 }, { b: 1.5, h: 1 }, { b: 1, h: 2 }, { b: 0.5, h: 2.5 }] };
    const v = contornoImplantacion(punta, entradaDeSeccion(seccion(null, 500)), 0);
    const delPunto = (lado: 1 | -1) => v.filter((q) => q.referencia.x === lado * 1.5 && q.referencia.h === 1);
    expect(delPunto(1)).toHaveLength(2);
    expect(delPunto(-1)).toHaveLength(2);
    // por la izquierda se sube (primero el que baja) y por la derecha se baja (primero el que sube)
    expect(delPunto(-1).map((q) => q.implantacion.h)).toEqual([1 - 0.1, 1 + 0.1]);
    expect(delPunto(1).map((q) => q.implantacion.h)).toEqual([1 + 0.1, 1 - 0.1]);
    expect(v).toHaveLength(11); // izquierda: 4 puntos, el duplicado y el del eje; derecha: 4 puntos y el duplicado
  });
});

describe('desglose del desplazamiento de cada vértice', () => {
  const aleatorioFijo: CalculoAleatorio = (punto) => ({ lateral: 0.01, arriba: punto.expuestoArriba ? 0.02 : 0, abajo: punto.expuestoAbajo ? 0.03 : 0 });
  const cuasiestaticoFijo = (): { lateral: number; arriba: number } => ({ lateral: 0.004, arriba: 0.005 });
  const entradaCurva = entradaDeSeccion(seccion(200, 500));
  const vertices = contornoImplantacion(G1, entradaCurva, 0.03, aleatorioFijo, cuasiestaticoFijo);

  it('en cada vértice, lo que suma cada dirección es lo que se movió el vértice, con signo', () => {
    for (const v of vertices) {
      const l = v.desglose.lateral;
      const vert = v.desglose.vertical;
      expect(v.implantacion.x - v.referencia.x).toBeCloseTo(l.sobreancho + l.saliente + l.cuasiestatico + l.aleatorio, 12);
      expect(v.implantacion.h - v.referencia.h).toBeCloseTo(vert.saliente + vert.cuasiestatico + vert.aleatorio, 12);
    }
  });

  it('el punto 4 de G1 (1,645; 3,25), a la derecha, que es el interior: sobreancho 0,015, saliente 50/200 − 0,185 = 0,065, qs y aleatorios, y hacia arriba el saliente 50/500 = 0,1', () => {
    const d = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose;
    expect(d.lateral.sobreancho).toBeCloseTo(0.015, 12);
    expect(d.lateral.saliente).toBeCloseTo(0.065, 12);
    expect(d.lateral.cuasiestatico).toBeCloseTo(0.004, 12);
    expect(d.lateral.aleatorio).toBeCloseTo(0.01, 12);
    expect(d.vertical.saliente).toBeCloseTo(0.1, 12);
    expect(d.vertical.cuasiestatico).toBeCloseTo(0.005, 12);
    expect(d.vertical.aleatorio).toBeCloseTo(0.02, 12);
  });

  it('a la izquierda los términos laterales van con signo negativo (hacia fuera), y los verticales son los mismos', () => {
    const der = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose;
    const izq = vertices.find((v) => v.referencia.x === -1.645 && v.referencia.h === 3.25)!.desglose;
    expect(izq.lateral.sobreancho).toBeCloseTo(-0.015, 12);
    expect(izq.lateral.cuasiestatico).toBeCloseTo(-0.004, 12);
    expect(izq.lateral.aleatorio).toBeCloseTo(-0.01, 12);
    expect(izq.vertical).toEqual(der.vertical);
  });

  it('un punto expuesto hacia abajo baja: sus términos verticales van con signo negativo, y los qs verticales no cuentan', () => {
    const d = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 1.17)!.desglose;
    expect(d.vertical.saliente).toBeCloseTo(-0.1, 12); // min(h_CR; 50/Rv) con h = 1,17
    expect(d.vertical.cuasiestatico).toBe(0);
    expect(d.vertical.aleatorio).toBeCloseTo(-0.03, 12);
  });

  it('los puntos del eje no tienen desglose lateral', () => {
    const eje = vertices.find((v) => v.referencia.x === 0)!.desglose;
    expect(Object.values(eje.lateral)).toEqual([0, 0, 0, 0]);
  });

  it('sin efectos cuasiestáticos ni aleatorios, esos términos valen 0', () => {
    const solo = contornoImplantacion(G1, entradaCurva, 0.03);
    for (const v of solo) {
      expect(v.desglose.lateral.cuasiestatico).toBeCloseTo(0, 12);
      expect(v.desglose.lateral.aleatorio).toBeCloseTo(0, 12);
      expect(v.desglose.vertical.cuasiestatico).toBeCloseTo(0, 12);
      expect(v.desglose.vertical.aleatorio).toBeCloseTo(0, 12);
    }
  });
});

describe('valores básicos y detalle de los vértices', () => {
  const entradaCurva = entradaDeSeccion({ ...seccion(200, 500), peralte: 100, insuficiencia_peralte: 80 });
  const fijo: CalculoAleatorio = () => ({ lateral: 0.01, arriba: 0.02, abajo: 0.03, detalle: { metodo: 'nominal', K: { lateral: null, vertical: null }, lateral: [{ fenomeno: 'T_osc', valor: 0.01, deVia: false, cuenta: true }], arriba: [{ fenomeno: 'T_No', valor: 0.02, deVia: true, cuenta: true }], abajo: [{ fenomeno: 'T_Nu', valor: 0.03, deVia: true, cuenta: true }] } });
  const vertices = contornoImplantacion(G1, entradaCurva, 0.03, fijo);

  it('cada vértice lleva h, b, k_h, s0, L, h_c0, D0 e I0 del gálibo y D (el peralte en valor absoluto) e I (la insuficiencia) de la sección, en metros', () => {
    const d = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose.datos;
    expect(d).toEqual({ h: 3.25, b: 1.645, kh: null, s0: 0.4, L: 1.5, hc0: 0.5, D0: 0.05, I0: 0.05, D: 0.1, I: 0.08 });
  });

  it('el peralte entra en valor absoluto', () => {
    const e = entradaDeSeccion({ ...seccion(200, 500), peralte: -100, insuficiencia_peralte: 80 });
    expect(contornoImplantacion(G1, e, 0)[0]!.desglose.datos.D).toBeCloseTo(0.1, 12);
  });

  it('en GA, k_h y s0 son los de la altura del punto', () => {
    const ga = galibo('partes_altas', 'GA');
    const v = contornoImplantacion(ga, entradaCurva, 0).find((q) => q.referencia.x === 1.36 && q.referencia.h === 3.88)!;
    expect(v.desglose.datos.kh).toBeCloseTo(1, 12);
    expect(v.desglose.datos.s0).toBeCloseTo(0.3, 12);
  });

  it('el vértice lleva los términos aleatorios laterales y los verticales del sentido en que se desplaza', () => {
    const arriba = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 3.25)!.desglose.aleatorios!;
    expect(arriba.sentido).toBe('arriba');
    expect(arriba.vertical.map((t) => t.fenomeno)).toEqual(['T_No']);
    expect(arriba.lateral.map((t) => t.fenomeno)).toEqual(['T_osc']);
    const abajo = vertices.find((v) => v.referencia.x === 1.645 && v.referencia.h === 1.17)!.desglose.aleatorios!;
    expect(abajo.sentido).toBe('abajo');
    expect(abajo.vertical.map((t) => t.fenomeno)).toEqual(['T_Nu']);
  });

  it('sin cálculo de fenómenos aleatorios no hay detalle', () => {
    expect(contornoImplantacion(G1, entradaCurva, 0)[0]!.desglose.aleatorios).toBeNull();
  });
});
