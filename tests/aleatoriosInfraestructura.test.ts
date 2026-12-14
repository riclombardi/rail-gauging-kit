import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerColeccionGalibos } from '../src/core/galibos/fichero';
import { reglasEnPuntos } from '../src/core/galibos/reglasEnPuntos';
import { resolverGalibo, type GaliboResuelto } from '../src/core/galibos/resuelto';
import { calculoAleatorio, configuracionAleatoria, resolverVia, type CalculoAleatorio } from '../src/core/infraestructura/aleatorios';
import {
  anadirSeccion,
  cambiarDesplazamientoVia,
  cambiarExpresionOscilaciones,
  cambiarMetodo,
  cambiarObstaculosSolidarios,
  ErrorEdicionInfraestructura,
  escribirNumero,
  escribirRadio,
  proyectoNuevo,
} from '../src/core/infraestructura/edicion';
import { entradaDeSeccion } from '../src/core/infraestructura/entrada';
import { leerProyecto, serializarProyecto } from '../src/core/infraestructura/fichero';
import { contornoImplantacion } from '../src/core/infraestructura/implantacion';
import { problemasProyecto } from '../src/core/infraestructura/validacion';
import { leerColeccion } from '../src/core/parametrosVia/fichero';

const g = leerColeccionGalibos(readFileSync(new URL('../datos/default.gauge.json', import.meta.url), 'utf8'));
const v = leerColeccion(readFileSync(new URL('../datos/default.track.json', import.meta.url), 'utf8'));
if (!g.ok || !v.ok) throw new Error('invalid example libraries');
const galibos = g.coleccion.galibos.flatMap((_, i) => resolverGalibo(g.coleccion, i) ?? []);
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => galibos.find((x) => x.tipo === tipo && x.nombre === nombre)!;
const G1 = galibo('partes_altas', 'G1');
const GI1 = galibo('partes_bajas', 'GI1');
const grupo = v.coleccion.grupos[0]!;
const grado = Math.PI / 180;

/** A nominal project of G1 and GI1 with a section of 120 km/h, a curve to the right of 200 m (the inside is on the right) and no cant. */
const proyecto = (cambio: (p: ReturnType<typeof proyectoNuevo>) => ReturnType<typeof proyectoNuevo> = (p) => p) => {
  let p = cambiarMetodo(proyectoNuevo(galibos, [grupo.nombre], 'S'), 'nominal'); // the starting method of a new project is the limit one
  p = escribirNumero(escribirRadio(p, 0, 'radio_horizontal', 200), 0, 'velocidad', 120);
  return cambio(p);
};
const calculo = (p: ReturnType<typeof proyectoNuevo>): CalculoAleatorio => {
  const c = configuracionAleatoria(p, grupo, p.secciones[0]!);
  if (!c.ok) throw new Error(c.parametro);
  return calculoAleatorio(c.configuracion);
};
const puntos = (g1: GaliboResuelto) => reglasEnPuntos(g1);
// G1: points 1 to 7 and the axis one (indices 0 to 7); point 3 (index 2) is exposed downwards, point 4 (index 3) upwards and point 7 (index 6) is the
// PT
const P3 = () => puntos(G1)[2]!;
const P4 = () => puntos(G1)[3]!;
const PT = () => puntos(G1)[6]!;

// Values of group `standard` for 120 km/h and ballast in poor condition
const T = { voie: 0.025, No: 0.021, Nu_na: 0.021, Nu_a: 0.005, D: 0.015, oscA: 0.065, oscI: 0.013, oscAlfaA: 1, oscAlfaI: 0.2, charge: 0.77, susp: 0.23 };
const L = 1.5, s0 = 0.4, hc0 = 0.5;
// vertical dissymmetries at the PT (b_PT = 0,525), formulas (14) and (15)
const disimetriasPT = { charge: 0.525 * Math.tan(T.charge * grado), susp: 0.525 * Math.tan(T.susp * grado) };

describe('track parameters of a section', () => {
  it('they are resolved by track type and speed, with T_osc different on the inside and on the outside', () => {
    const r = resolverVia(grupo, proyecto().secciones[0]!);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.via.exterior).toMatchObject({ T_voie: T.voie, T_No: T.No, T_D: T.D, T_osc: T.oscA, T_osc_alfa: T.oscAlfaA, T_charge: T.charge, T_susp: T.susp });
    expect(r.via.interior).toMatchObject({ T_osc: T.oscI, T_osc_alfa: T.oscAlfaI });
  });

  it('if the group does not give a parameter, it says which one', () => {
    expect(resolverVia({ ...grupo, parametros: grupo.parametros.filter((p) => p.id !== 'T_D') }, proyecto().secciones[0]!)).toEqual({ ok: false, parametro: 'T_D' });
  });
});

describe('combination of the random phenomena according to the method', () => {
  // point 4 of G1 (h = 3,25 m), on the right side, which is the inside of the curve
  const h = 3.25;
  const lateral = {
    osc: (s0 / L) * T.oscI * (h - hc0),
    voie: T.voie,
    D: (T.D / L) * h + (s0 / L) * T.D * (h - hc0),
    charge: Math.tan(T.charge * grado) * (h - hc0),
    susp: Math.tan(T.susp * grado) * (h - hc0),
  };
  const sumaCuadratica = (x: number[]) => Math.sqrt(x.reduce((t, y) => t + y * y, 0));

  it('nominal: arithmetic sum of all the lateral increments', () => {
    const r = calculo(proyecto())(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(Object.values(lateral).reduce((a, b) => a + b, 0), 12);
  });

  it('limit: quadratic sum times K (lateral, other points with h > h_c0: 1,2)', () => {
    const r = calculo(proyecto((p) => cambiarMetodo(p, 'limite')))(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(1.2 * sumaCuadratica(Object.values(lateral)), 12);
  });

  it('verification: like the limit one, without the track displacements (T_voie and T_D)', () => {
    const r = calculo(proyecto((p) => cambiarMetodo(p, 'verificacion')))(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(1.2 * sumaCuadratica([lateral.osc, lateral.charge, lateral.susp]), 12);
  });

  it('overriding T_voie with 0, that term does not count', () => {
    const r = calculo(proyecto((p) => cambiarDesplazamientoVia(p, 0)))(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(lateral.osc + lateral.D + lateral.charge + lateral.susp, 12);
  });

  it('overriding T_voie with 40 mm, that value is used (instead of that of the track parameters, 25 mm) whatever the track type: the difference with overriding it with 0 is always 0,04 m', () => {
    for (const tipo of ['balasto_mal', 'balasto_bueno', 'sin_balasto']) {
      const con = (mm: number) => proyecto((x) => ({ ...cambiarDesplazamientoVia(x, mm), secciones: [{ ...x.secciones[0]!, tipo_via: tipo }] }));
      expect(calculo(con(40))(P4(), G1, 'interior').lateral - calculo(con(0))(P4(), G1, 'interior').lateral).toBeCloseTo(0.04, 12);
    }
  });

  it('the overridden value enters the quadratic sum of the limit method and does not count in verification, like the T_voie of the track parameters', () => {
    const p = proyecto((x) => cambiarMetodo(cambiarDesplazamientoVia(x, 40), 'limite'));
    expect(calculo(p)(P4(), G1, 'interior').lateral).toBeCloseTo(1.2 * sumaCuadratica([lateral.osc, 0.04, lateral.D, lateral.charge, lateral.susp]), 12);
    const v = proyecto((x) => cambiarMetodo(cambiarDesplazamientoVia(x, 40), 'verificacion'));
    expect(calculo(v)(P4(), G1, 'interior').lateral).toBeCloseTo(1.2 * sumaCuadratica([lateral.osc, lateral.charge, lateral.susp]), 12);
  });

  it('if T_voie is overridden, the track parameter group does not have to provide it', () => {
    const sinTvoie = { ...grupo, parametros: grupo.parametros.filter((q) => q.id !== 'T_voie') };
    expect(resolverVia(sinTvoie, proyecto().secciones[0]!)).toEqual({ ok: false, parametro: 'T_voie' });
    expect(resolverVia(sinTvoie, proyecto().secciones[0]!, true).ok).toBe(true);
    const p = proyecto((x) => cambiarDesplazamientoVia(x, 40));
    expect(configuracionAleatoria(p, sinTvoie, p.secciones[0]!).ok).toBe(true);
  });

  it('T_osc as an angle: tan(T_osc_alfa) · (h − h_c0) instead of (s0 / L) · T_osc · (h − h_c0)', () => {
    const r = calculo(proyecto((p) => cambiarExpresionOscilaciones(p, 'angulo')))(P4(), G1, 'interior');
    const esperado = Math.tan(T.oscAlfaI * grado) * (h - hc0) + lateral.voie + lateral.D + lateral.charge + lateral.susp;
    expect(r.lateral).toBeCloseTo(esperado, 12);
  });

  it('the outside uses T_osc,a laterally: more widening than the inside', () => {
    const c = calculo(proyecto());
    expect(c(P4(), G1, 'exterior').lateral).toBeCloseTo(c(P4(), G1, 'interior').lateral + (s0 / L) * (T.oscA - T.oscI) * (h - hc0), 12);
  });

  it('the axis points receive no lateral increment', () => {
    expect(calculo(proyecto())(puntos(G1)[7]!, G1, 'interior').lateral).toBe(0);
  });

  it('vertical, nominal: point 4 (exposed upwards) only receives T_N,o, and point 3 (downwards), T_N,u(na)', () => {
    const c = calculo(proyecto());
    expect(c(P4(), G1, 'interior')).toMatchObject({ arriba: T.No, abajo: 0 });
    expect(c(P3(), G1, 'interior')).toMatchObject({ arriba: 0, abajo: T.Nu_na });
  });

  it('vertical at the PT, nominal and inside: T_N,o, oscillations with T_osc,a, T_D (the geometric part is limited to 0) and the dissymmetries', () => {
    const b = 0.525;
    const esperado = T.No + b * (s0 / L) * T.oscA + (0 + s0 * b * (T.D / L)) + disimetriasPT.charge + disimetriasPT.susp;
    expect(calculo(proyecto())(PT(), G1, 'interior').arriba).toBeCloseTo(esperado, 12);
  });

  it('vertical at the PT, limit: quadratic sum times K of the PT (1,2); the geometric part of T_D on the outside is no longer limited', () => {
    const b = 0.525;
    const terminos = [T.No, b * (s0 / L) * T.oscI, (b + L / 2) * (T.D / L) + s0 * b * (T.D / L), disimetriasPT.charge, disimetriasPT.susp];
    expect(calculo(proyecto((p) => cambiarMetodo(p, 'limite')))(PT(), G1, 'exterior').arriba).toBeCloseTo(1.2 * sumaCuadratica(terminos), 12);
  });

  it('vertical at the PT, verification: only T_osc and the two dissymmetries, without T_N,o or T_D, with the vertical K of the PT (1,2)', () => {
    const b = 0.525;
    const v = calculo(proyecto((p) => cambiarMetodo(p, 'verificacion')))(PT(), G1, 'interior');
    expect(v.arriba).toBeCloseTo(1.2 * sumaCuadratica([b * (s0 / L) * T.oscA, disimetriasPT.charge, disimetriasPT.susp]), 12);
  });

  it('with negative cant, the inside of the PT receives the formula with + L/2', () => {
    const b = 0.525;
    const p = proyecto((x) => escribirNumero(x, 0, 'peralte', -80));
    const esperado = T.No + b * (s0 / L) * T.oscA + (b + L / 2) * (T.D / L) + s0 * b * (T.D / L) + disimetriasPT.charge + disimetriasPT.susp;
    expect(calculo(p)(PT(), G1, 'interior').arriba).toBeCloseTo(esperado, 12);
  });

  it('on a straight (no side), T_osc,a and the maximum of the T_D formulas, on both sides', () => {
    const b = 0.525;
    const esperado = T.No + b * (s0 / L) * T.oscA + (b + L / 2) * (T.D / L) + s0 * b * (T.D / L) + disimetriasPT.charge + disimetriasPT.susp;
    expect(calculo(proyecto())(PT(), G1, null).arriba).toBeCloseTo(esperado, 12);
  });

  it('in the lower parts, obstacles attached to the track use T_N,u(a), and in the upper ones always T_N,u(na)', () => {
    const bajo = reglasEnPuntos(GI1)[0]!;
    expect(calculo(proyecto())(bajo, GI1, 'interior').abajo).toBeCloseTo(T.Nu_na, 12);
    const solidarios = proyecto((p) => cambiarObstaculosSolidarios(p, true));
    expect(calculo(solidarios)(bajo, GI1, 'interior').abajo).toBeCloseTo(T.Nu_a, 12);
    expect(calculo(solidarios)(P3(), G1, 'interior').abajo).toBeCloseTo(T.Nu_na, 12);
  });
});

describe('installation contour with random phenomena', () => {
  const entrada = (radio: number | null) => entradaDeSeccion({ ...proyecto().secciones[0]!, radio_horizontal: radio, radio_vertical: null });
  const sin = contornoImplantacion(G1, entrada(null), 0);

  it('the random increments are added to the projections: lateral outwards on each side, upwards in those exposed upwards and downwards in the others', () => {
    const fijo: CalculoAleatorio = (punto) => ({ lateral: 0.01, arriba: punto.expuestoArriba ? 0.02 : 0, abajo: punto.expuestoAbajo ? 0.03 : 0 });
    const con = contornoImplantacion(G1, entrada(null), 0, fijo);
    expect(con).toHaveLength(sin.length);
    con.forEach((c, k) => {
      const s = sin[k]!;
      expect(Math.abs(c.implantacion.x) - Math.abs(s.implantacion.x)).toBeCloseTo(s.referencia.x === 0 ? 0 : 0.01, 12);
    });
    const derecha = con.filter((c) => c.referencia.x > 0);
    expect(derecha.find((c) => c.referencia.h === 3.25)!.implantacion.h).toBeCloseTo(3.25 + 0.02, 12);
    expect(derecha.find((c) => c.referencia.h === 1.17 && c.referencia.x === 1.645)!.implantacion.h).toBeCloseTo(1.17 - 0.03, 12);
  });

  it('with the parameters of group `standard`, the nominal contour is wider and taller than without random phenomena', () => {
    const p = proyecto();
    const con = contornoImplantacion(G1, entrada(null), 0, calculo(p));
    con.forEach((c, k) => {
      expect(Math.abs(c.implantacion.x)).toBeGreaterThanOrEqual(Math.abs(sin[k]!.implantacion.x) - 1e-12);
    });
    const apice = (xs: typeof con) => Math.max(...xs.map((c) => c.implantacion.h));
    expect(apice(con)).toBeGreaterThan(apice(sin));
  });
});

describe('project options', () => {
  const nuevo = () => proyectoNuevo(galibos, [grupo.nombre], 'S');

  it('a new project expresses T_osc as cant deficiency, does not override T_voie and has no attached obstacles', () => {
    expect(nuevo()).toMatchObject({ expresion_oscilaciones: 'peralte', desplazamiento_via_manual: null, obstaculos_solidarios: false });
  });

  it('they are changed, and what is not in the list is not valid', () => {
    expect(cambiarExpresionOscilaciones(nuevo(), 'angulo').expresion_oscilaciones).toBe('angulo');
    expect(cambiarDesplazamientoVia(nuevo(), 40).desplazamiento_via_manual).toBe(40);
    expect(cambiarDesplazamientoVia(cambiarDesplazamientoVia(nuevo(), 40), null).desplazamiento_via_manual).toBeNull();
    expect(cambiarObstaculosSolidarios(nuevo(), true).obstaculos_solidarios).toBe(true);
    expect(() => cambiarExpresionOscilaciones(nuevo(), 'otra' as never)).toThrow(ErrorEdicionInfraestructura);
    expect(() => cambiarDesplazamientoVia(nuevo(), 'si' as never)).toThrow(ErrorEdicionInfraestructura);
    expect(() => cambiarDesplazamientoVia(nuevo(), -1)).toThrow(ErrorEdicionInfraestructura);
    expect(() => cambiarDesplazamientoVia(nuevo(), Number.NaN)).toThrow(ErrorEdicionInfraestructura);
    expect(() => cambiarObstaculosSolidarios(nuevo(), 1 as never)).toThrow(ErrorEdicionInfraestructura);
  });

  it('the file stores and reads them, and the validation flags values that are not in the list', () => {
    const p = cambiarObstaculosSolidarios(cambiarDesplazamientoVia(cambiarExpresionOscilaciones(nuevo(), 'angulo'), 25), true);
    expect(leerProyecto(serializarProyecto(p))).toEqual({ ok: true, proyecto: p });
    const mal = { ...p, expresion_oscilaciones: 'otra' as never, desplazamiento_via_manual: 'no' as never };
    expect(problemasProyecto(mal, galibos, [grupo.nombre]).map((q) => q.codigo)).toEqual(['expresion_desconocida', 'valor_no_valido']);
  });

  it('the validation flags an overridden T_voie that is negative, and the file stores it with its value or with null', () => {
    const p = cambiarDesplazamientoVia(nuevo(), 40);
    expect(problemasProyecto({ ...p, desplazamiento_via_manual: -5 }, galibos, [grupo.nombre]).map((q) => [q.codigo, q.donde.campo])).toEqual([['valor_negativo', 'desplazamiento_via']]);
    expect(serializarProyecto(p)).toContain('"desplazamiento_via_manual": 40');
    expect(serializarProyecto(nuevo())).toContain('"desplazamiento_via_manual": null');
    expect(leerProyecto(serializarProyecto(nuevo()))).toEqual({ ok: true, proyecto: nuevo() });
  });

  it('the radius and the cant of a section go through the edit: a negative cant is valid', () => {
    const p = escribirRadio(anadirSeccion(nuevo(), 'B'), 1, 'radio_horizontal', -300);
    expect(problemasProyecto(escribirNumero(p, 1, 'peralte', -60), galibos, [grupo.nombre])).toEqual([]);
  });
});

describe('scale of the rotation angles with s₀ at a point', () => {
  const GA = galibo('partes_altas', 'GA');
  // GA: s₀ = 0,4 − 0,1·k_h; at 3,88 m, k_h = 1 and s₀ = 0,3 (the point with coordinates 1,36; 3,88)
  const punto = reglasEnPuntos(GA).find((r) => r.b === 1.36 && r.cota === 3.88)!;

  it('the dissymmetries in GA at 3,88 m are worth 75 % of what they give with s₀ = 0,4: tan(T) · (h − h_c0) · 0,3 / 0,4', () => {
    expect(punto.s0).toBeCloseTo(0.3, 12);
    const lateral = calculo(proyecto())(punto, GA, 'interior').detalle!.lateral;
    const h = 3.88;
    const hc0 = GA.datos.hc0;
    expect(lateral.find((t) => t.fenomeno === 'T_charge')!.valor).toBeCloseTo(0.75 * Math.tan(T.charge * grado) * (h - hc0), 12);
    expect(lateral.find((t) => t.fenomeno === 'T_susp')!.valor).toBeCloseTo(0.75 * Math.tan(T.susp * grado) * (h - hc0), 12);
  });

  it('T_osc as an angle is also scaled; as cant deficiency, it uses its own s₀ / L', () => {
    const h = 3.88;
    const hc0 = GA.datos.hc0;
    const angulo = calculo(proyecto((p) => cambiarExpresionOscilaciones(p, 'angulo')))(punto, GA, 'interior').detalle!.lateral.find((t) => t.fenomeno === 'T_osc')!;
    expect(angulo.valor).toBeCloseTo(0.75 * Math.tan(T.oscAlfaI * grado) * (h - hc0), 12);
    const peralte = calculo(proyecto())(punto, GA, 'interior').detalle!.lateral.find((t) => t.fenomeno === 'T_osc')!;
    expect(peralte.valor).toBeCloseTo((0.3 / GA.datos.L) * T.oscI * (h - hc0), 12);
  });
});

describe('detail of the random phenomena of a point', () => {
  const pt4 = () => calculo(proyecto())(P4(), G1, 'interior');

  it('it gives the lateral terms with their value, and their sum is the lateral increment', () => {
    const d = pt4().detalle!;
    expect(d.lateral.map((t) => t.fenomeno)).toEqual(['T_osc', 'T_voie', 'T_D', 'T_charge', 'T_susp']);
    expect(d.lateral.every((t) => t.cuenta)).toBe(true);
    expect(d.lateral.reduce((total, t) => total + t.valor, 0)).toBeCloseTo(pt4().lateral, 12);
  });

  it('the nominal one does not use K; the limit one gives the K of each direction for the class of the point', () => {
    expect(pt4().detalle!.K).toEqual({ lateral: null, vertical: null });
    const l = calculo(proyecto((p) => cambiarMetodo(p, 'limite')))(P4(), G1, 'interior').detalle!;
    expect(l.metodo).toBe('limite');
    expect(l.K).toEqual({ lateral: 1.2, vertical: 1 }); // other points with h > h_c0
  });

  it('in verification, the track displacements (T_voie and T_D) are in the detail but do not count', () => {
    const d = calculo(proyecto((p) => cambiarMetodo(p, 'verificacion')))(P4(), G1, 'interior').detalle!;
    expect(d.lateral.map((t) => [t.fenomeno, t.cuenta])).toEqual([['T_osc', true], ['T_voie', false], ['T_D', false], ['T_charge', true], ['T_susp', true]]);
  });

  it('the vertical terms are those of each direction: the PT goes up with T_N,o, T_osc, T_D and the two dissymmetries, and point 3 goes down with T_N,u', () => {
    const c = calculo(proyecto());
    expect(c(PT(), G1, 'interior').detalle!.arriba.map((t) => t.fenomeno)).toEqual(['T_No', 'T_osc', 'T_D', 'T_charge', 'T_susp']);
    expect(c(P3(), G1, 'interior').detalle!.abajo.map((t) => [t.fenomeno, t.valor])).toEqual([['T_Nu', T.Nu_na]]);
  });

  it('an axis point has no lateral terms', () => {
    expect(calculo(proyecto())(puntos(G1)[7]!, G1, 'interior').detalle!.lateral).toEqual([]);
  });
});
