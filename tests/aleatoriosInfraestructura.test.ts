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

const g = leerColeccionGalibos(readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8'));
const v = leerColeccion(readFileSync(new URL('../datos/coleccion-standard.track.json', import.meta.url), 'utf8'));
if (!g.ok || !v.ok) throw new Error('bibliotecas de ejemplo no válidas');
const galibos = g.coleccion.galibos.flatMap((_, i) => resolverGalibo(g.coleccion, i) ?? []);
const galibo = (tipo: 'partes_altas' | 'partes_bajas', nombre: string): GaliboResuelto => galibos.find((x) => x.tipo === tipo && x.nombre === nombre)!;
const G1 = galibo('partes_altas', 'G1');
const GI1 = galibo('partes_bajas', 'GI1');
const grupo = v.coleccion.grupos[0]!;
const grado = Math.PI / 180;

/** Un proyecto nominal de G1 y GI1 con una sección de 120 km/h, curva a la derecha de 200 m (el interior queda a la derecha) y sin peralte. */
const proyecto = (cambio: (p: ReturnType<typeof proyectoNuevo>) => ReturnType<typeof proyectoNuevo> = (p) => p) => {
  let p = cambiarMetodo(proyectoNuevo(galibos, [grupo.nombre], 'S'), 'nominal'); // el método de partida de un proyecto nuevo es el límite
  p = escribirNumero(escribirRadio(p, 0, 'radio_horizontal', 200), 0, 'velocidad', 120);
  return cambio(p);
};
const calculo = (p: ReturnType<typeof proyectoNuevo>): CalculoAleatorio => {
  const c = configuracionAleatoria(p, grupo, p.secciones[0]!);
  if (!c.ok) throw new Error(c.parametro);
  return calculoAleatorio(c.configuracion);
};
const puntos = (g1: GaliboResuelto) => reglasEnPuntos(g1);
// G1: puntos 1 a 7 y el del eje (índices 0 a 7); el 3 (índice 2) está expuesto hacia abajo, el 4 (índice 3) hacia arriba y el 7 (índice 6) es el PT
const P3 = () => puntos(G1)[2]!;
const P4 = () => puntos(G1)[3]!;
const PT = () => puntos(G1)[6]!;

// Valores del grupo `standard` para 120 km/h y balasto en mal estado
const T = { voie: 0.025, No: 0.021, Nu_na: 0.021, Nu_a: 0.005, D: 0.015, oscA: 0.065, oscI: 0.013, oscAlfaA: 1, oscAlfaI: 0.2, charge: 0.77, susp: 0.23 };
const L = 1.5, s0 = 0.4, hc0 = 0.5;
// disimetrías verticales en el PT (b_PT = 0,525), fórmulas (14) y (15)
const disimetriasPT = { charge: 0.525 * Math.tan(T.charge * grado), susp: 0.525 * Math.tan(T.susp * grado) };

describe('parámetros de vía de una sección', () => {
  it('se resuelven por tipo de vía y velocidad, con T_osc distinto en el interior y en el exterior', () => {
    const r = resolverVia(grupo, proyecto().secciones[0]!);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.via.exterior).toMatchObject({ T_voie: T.voie, T_No: T.No, T_D: T.D, T_osc: T.oscA, T_osc_alfa: T.oscAlfaA, T_charge: T.charge, T_susp: T.susp });
    expect(r.via.interior).toMatchObject({ T_osc: T.oscI, T_osc_alfa: T.oscAlfaI });
  });

  it('si el grupo no da un parámetro, dice cuál', () => {
    expect(resolverVia({ ...grupo, parametros: grupo.parametros.filter((p) => p.id !== 'T_D') }, proyecto().secciones[0]!)).toEqual({ ok: false, parametro: 'T_D' });
  });
});

describe('combinación de los fenómenos aleatorios según el método', () => {
  // el punto 4 de G1 (h = 3,25 m), en el lado derecho, que es el interior de la curva
  const h = 3.25;
  const lateral = {
    osc: (s0 / L) * T.oscI * (h - hc0),
    voie: T.voie,
    D: (T.D / L) * h + (s0 / L) * T.D * (h - hc0),
    charge: Math.tan(T.charge * grado) * (h - hc0),
    susp: Math.tan(T.susp * grado) * (h - hc0),
  };
  const sumaCuadratica = (x: number[]) => Math.sqrt(x.reduce((t, y) => t + y * y, 0));

  it('nominal: suma aritmética de todos los incrementos laterales', () => {
    const r = calculo(proyecto())(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(Object.values(lateral).reduce((a, b) => a + b, 0), 12);
  });

  it('límite: suma cuadrática por K (lateral, otros puntos con h > h_c0: 1,2)', () => {
    const r = calculo(proyecto((p) => cambiarMetodo(p, 'limite')))(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(1.2 * sumaCuadratica(Object.values(lateral)), 12);
  });

  it('verificación: como el límite, sin los desplazamientos de la vía (T_voie y T_D)', () => {
    const r = calculo(proyecto((p) => cambiarMetodo(p, 'verificacion')))(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(1.2 * sumaCuadratica([lateral.osc, lateral.charge, lateral.susp]), 12);
  });

  it('sustituyendo T_voie por 0, ese término no cuenta', () => {
    const r = calculo(proyecto((p) => cambiarDesplazamientoVia(p, 0)))(P4(), G1, 'interior');
    expect(r.lateral).toBeCloseTo(lateral.osc + lateral.D + lateral.charge + lateral.susp, 12);
  });

  it('sustituyendo T_voie por 40 mm, se usa ese valor (en lugar del de los parámetros de vía, 25 mm) sea cual sea el tipo de vía: la diferencia con sustituirlo por 0 es siempre 0,04 m', () => {
    for (const tipo of ['balasto_mal', 'balasto_bueno', 'sin_balasto']) {
      const con = (mm: number) => proyecto((x) => ({ ...cambiarDesplazamientoVia(x, mm), secciones: [{ ...x.secciones[0]!, tipo_via: tipo }] }));
      expect(calculo(con(40))(P4(), G1, 'interior').lateral - calculo(con(0))(P4(), G1, 'interior').lateral).toBeCloseTo(0.04, 12);
    }
  });

  it('el valor sustituido entra en la suma cuadrática del límite y no cuenta en la verificación, como el T_voie de los parámetros', () => {
    const p = proyecto((x) => cambiarMetodo(cambiarDesplazamientoVia(x, 40), 'limite'));
    expect(calculo(p)(P4(), G1, 'interior').lateral).toBeCloseTo(1.2 * sumaCuadratica([lateral.osc, 0.04, lateral.D, lateral.charge, lateral.susp]), 12);
    const v = proyecto((x) => cambiarMetodo(cambiarDesplazamientoVia(x, 40), 'verificacion'));
    expect(calculo(v)(P4(), G1, 'interior').lateral).toBeCloseTo(1.2 * sumaCuadratica([lateral.osc, lateral.charge, lateral.susp]), 12);
  });

  it('si T_voie está sustituido, el grupo de parámetros de vía no tiene por qué darlo', () => {
    const sinTvoie = { ...grupo, parametros: grupo.parametros.filter((q) => q.id !== 'T_voie') };
    expect(resolverVia(sinTvoie, proyecto().secciones[0]!)).toEqual({ ok: false, parametro: 'T_voie' });
    expect(resolverVia(sinTvoie, proyecto().secciones[0]!, true).ok).toBe(true);
    const p = proyecto((x) => cambiarDesplazamientoVia(x, 40));
    expect(configuracionAleatoria(p, sinTvoie, p.secciones[0]!).ok).toBe(true);
  });

  it('T_osc como ángulo: tan(T_osc_alfa) · (h − h_c0) en lugar de (s0 / L) · T_osc · (h − h_c0)', () => {
    const r = calculo(proyecto((p) => cambiarExpresionOscilaciones(p, 'angulo')))(P4(), G1, 'interior');
    const esperado = Math.tan(T.oscAlfaI * grado) * (h - hc0) + lateral.voie + lateral.D + lateral.charge + lateral.susp;
    expect(r.lateral).toBeCloseTo(esperado, 12);
  });

  it('el lado exterior usa T_osc,a en lateral: más ensanche que el interior', () => {
    const c = calculo(proyecto());
    expect(c(P4(), G1, 'exterior').lateral).toBeCloseTo(c(P4(), G1, 'interior').lateral + (s0 / L) * (T.oscA - T.oscI) * (h - hc0), 12);
  });

  it('los puntos del eje no reciben incremento lateral', () => {
    expect(calculo(proyecto())(puntos(G1)[7]!, G1, 'interior').lateral).toBe(0);
  });

  it('vertical, nominal: el punto 4 (expuesto hacia arriba) solo recibe T_N,o, y el punto 3 (hacia abajo), T_N,u(na)', () => {
    const c = calculo(proyecto());
    expect(c(P4(), G1, 'interior')).toMatchObject({ arriba: T.No, abajo: 0 });
    expect(c(P3(), G1, 'interior')).toMatchObject({ arriba: 0, abajo: T.Nu_na });
  });

  it('vertical en el PT, nominal y lado interior: T_N,o, oscilaciones con T_osc,a, T_D (la parte geométrica se limita a 0) y las disimetrías', () => {
    const b = 0.525;
    const esperado = T.No + b * (s0 / L) * T.oscA + (0 + s0 * b * (T.D / L)) + disimetriasPT.charge + disimetriasPT.susp;
    expect(calculo(proyecto())(PT(), G1, 'interior').arriba).toBeCloseTo(esperado, 12);
  });

  it('vertical en el PT, límite: suma cuadrática por K del PT (1,2); la parte geométrica de T_D en el exterior ya no se limita', () => {
    const b = 0.525;
    const terminos = [T.No, b * (s0 / L) * T.oscI, (b + L / 2) * (T.D / L) + s0 * b * (T.D / L), disimetriasPT.charge, disimetriasPT.susp];
    expect(calculo(proyecto((p) => cambiarMetodo(p, 'limite')))(PT(), G1, 'exterior').arriba).toBeCloseTo(1.2 * sumaCuadratica(terminos), 12);
  });

  it('vertical en el PT, verificación: solo T_osc y las dos disimetrías, sin T_N,o ni T_D, con K vertical del PT (1,2)', () => {
    const b = 0.525;
    const v = calculo(proyecto((p) => cambiarMetodo(p, 'verificacion')))(PT(), G1, 'interior');
    expect(v.arriba).toBeCloseTo(1.2 * sumaCuadratica([b * (s0 / L) * T.oscA, disimetriasPT.charge, disimetriasPT.susp]), 12);
  });

  it('con peralte negativo, el lado interior del PT recibe la fórmula con + L/2', () => {
    const b = 0.525;
    const p = proyecto((x) => escribirNumero(x, 0, 'peralte', -80));
    const esperado = T.No + b * (s0 / L) * T.oscA + (b + L / 2) * (T.D / L) + s0 * b * (T.D / L) + disimetriasPT.charge + disimetriasPT.susp;
    expect(calculo(p)(PT(), G1, 'interior').arriba).toBeCloseTo(esperado, 12);
  });

  it('en recta (sin lado), T_osc,a y el máximo de las fórmulas de T_D, a los dos lados', () => {
    const b = 0.525;
    const esperado = T.No + b * (s0 / L) * T.oscA + (b + L / 2) * (T.D / L) + s0 * b * (T.D / L) + disimetriasPT.charge + disimetriasPT.susp;
    expect(calculo(proyecto())(PT(), G1, null).arriba).toBeCloseTo(esperado, 12);
  });

  it('en partes bajas, los obstáculos solidarios a la vía usan T_N,u(a), y en las altas siempre T_N,u(na)', () => {
    const bajo = reglasEnPuntos(GI1)[0]!;
    expect(calculo(proyecto())(bajo, GI1, 'interior').abajo).toBeCloseTo(T.Nu_na, 12);
    const solidarios = proyecto((p) => cambiarObstaculosSolidarios(p, true));
    expect(calculo(solidarios)(bajo, GI1, 'interior').abajo).toBeCloseTo(T.Nu_a, 12);
    expect(calculo(solidarios)(P3(), G1, 'interior').abajo).toBeCloseTo(T.Nu_na, 12);
  });
});

describe('contorno de implantación con fenómenos aleatorios', () => {
  const entrada = (radio: number | null) => entradaDeSeccion({ ...proyecto().secciones[0]!, radio_horizontal: radio, radio_vertical: null });
  const sin = contornoImplantacion(G1, entrada(null), 0);

  it('los incrementos aleatorios se suman a los salientes: lateral hacia fuera a cada lado, hacia arriba en los expuestos hacia arriba y hacia abajo en los otros', () => {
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

  it('con los parámetros del grupo `standard`, el contorno nominal es más ancho y más alto que sin fenómenos aleatorios', () => {
    const p = proyecto();
    const con = contornoImplantacion(G1, entrada(null), 0, calculo(p));
    con.forEach((c, k) => {
      expect(Math.abs(c.implantacion.x)).toBeGreaterThanOrEqual(Math.abs(sin[k]!.implantacion.x) - 1e-12);
    });
    const apice = (xs: typeof con) => Math.max(...xs.map((c) => c.implantacion.h));
    expect(apice(con)).toBeGreaterThan(apice(sin));
  });
});

describe('opciones del proyecto', () => {
  const nuevo = () => proyectoNuevo(galibos, [grupo.nombre], 'S');

  it('un proyecto nuevo expresa T_osc como insuficiencia de peralte, no sustituye T_voie y no tiene obstáculos solidarios', () => {
    expect(nuevo()).toMatchObject({ expresion_oscilaciones: 'peralte', desplazamiento_via_manual: null, obstaculos_solidarios: false });
  });

  it('se cambian, y lo que no es de la lista no vale', () => {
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

  it('el fichero las guarda y las lee, y la validación señala valores que no son de la lista', () => {
    const p = cambiarObstaculosSolidarios(cambiarDesplazamientoVia(cambiarExpresionOscilaciones(nuevo(), 'angulo'), 25), true);
    expect(leerProyecto(serializarProyecto(p))).toEqual({ ok: true, proyecto: p });
    const mal = { ...p, expresion_oscilaciones: 'otra' as never, desplazamiento_via_manual: 'no' as never };
    expect(problemasProyecto(mal, galibos, [grupo.nombre]).map((q) => q.codigo)).toEqual(['expresion_desconocida', 'valor_no_valido']);
  });

  it('la validación señala un T_voie sustituido que es negativo, y el fichero lo guarda con su valor o con null', () => {
    const p = cambiarDesplazamientoVia(nuevo(), 40);
    expect(problemasProyecto({ ...p, desplazamiento_via_manual: -5 }, galibos, [grupo.nombre]).map((q) => [q.codigo, q.donde.campo])).toEqual([['valor_negativo', 'desplazamiento_via']]);
    expect(serializarProyecto(p)).toContain('"desplazamiento_via_manual": 40');
    expect(serializarProyecto(nuevo())).toContain('"desplazamiento_via_manual": null');
    expect(leerProyecto(serializarProyecto(nuevo()))).toEqual({ ok: true, proyecto: nuevo() });
  });

  it('el radio y el peralte de una sección pasan por la edición: un peralte negativo es válido', () => {
    const p = escribirRadio(anadirSeccion(nuevo(), 'B'), 1, 'radio_horizontal', -300);
    expect(problemasProyecto(escribirNumero(p, 1, 'peralte', -60), galibos, [grupo.nombre])).toEqual([]);
  });
});

describe('escala de los ángulos de giro con s₀ en un punto', () => {
  const GA = galibo('partes_altas', 'GA');
  // GA: s₀ = 0,4 − 0,1·k_h; a 3,88 m, k_h = 1 y s₀ = 0,3 (el punto de coordenadas 1,36; 3,88)
  const punto = reglasEnPuntos(GA).find((r) => r.b === 1.36 && r.cota === 3.88)!;

  it('las disimetrías en GA a 3,88 m valen el 75 % de lo que dan con s₀ = 0,4: tan(T) · (h − h_c0) · 0,3 / 0,4', () => {
    expect(punto.s0).toBeCloseTo(0.3, 12);
    const lateral = calculo(proyecto())(punto, GA, 'interior').detalle!.lateral;
    const h = 3.88;
    const hc0 = GA.datos.hc0;
    expect(lateral.find((t) => t.fenomeno === 'T_charge')!.valor).toBeCloseTo(0.75 * Math.tan(T.charge * grado) * (h - hc0), 12);
    expect(lateral.find((t) => t.fenomeno === 'T_susp')!.valor).toBeCloseTo(0.75 * Math.tan(T.susp * grado) * (h - hc0), 12);
  });

  it('T_osc como ángulo también se escala; como insuficiencia de peralte, usa su propio s₀ / L', () => {
    const h = 3.88;
    const hc0 = GA.datos.hc0;
    const angulo = calculo(proyecto((p) => cambiarExpresionOscilaciones(p, 'angulo')))(punto, GA, 'interior').detalle!.lateral.find((t) => t.fenomeno === 'T_osc')!;
    expect(angulo.valor).toBeCloseTo(0.75 * Math.tan(T.oscAlfaI * grado) * (h - hc0), 12);
    const peralte = calculo(proyecto())(punto, GA, 'interior').detalle!.lateral.find((t) => t.fenomeno === 'T_osc')!;
    expect(peralte.valor).toBeCloseTo((0.3 / GA.datos.L) * T.oscI * (h - hc0), 12);
  });
});

describe('detalle de los fenómenos aleatorios de un punto', () => {
  const pt4 = () => calculo(proyecto())(P4(), G1, 'interior');

  it('da los términos laterales con su valor, y su suma es el incremento lateral', () => {
    const d = pt4().detalle!;
    expect(d.lateral.map((t) => t.fenomeno)).toEqual(['T_osc', 'T_voie', 'T_D', 'T_charge', 'T_susp']);
    expect(d.lateral.every((t) => t.cuenta)).toBe(true);
    expect(d.lateral.reduce((total, t) => total + t.valor, 0)).toBeCloseTo(pt4().lateral, 12);
  });

  it('el nominal no usa K; el límite da la K de cada dirección para la clase del punto', () => {
    expect(pt4().detalle!.K).toEqual({ lateral: null, vertical: null });
    const l = calculo(proyecto((p) => cambiarMetodo(p, 'limite')))(P4(), G1, 'interior').detalle!;
    expect(l.metodo).toBe('limite');
    expect(l.K).toEqual({ lateral: 1.2, vertical: 1 }); // otros puntos con h > h_c0
  });

  it('en la verificación, los desplazamientos de la vía (T_voie y T_D) están en el detalle pero no cuentan', () => {
    const d = calculo(proyecto((p) => cambiarMetodo(p, 'verificacion')))(P4(), G1, 'interior').detalle!;
    expect(d.lateral.map((t) => [t.fenomeno, t.cuenta])).toEqual([['T_osc', true], ['T_voie', false], ['T_D', false], ['T_charge', true], ['T_susp', true]]);
  });

  it('los términos verticales son los de cada sentido: el PT sube con T_N,o, T_osc, T_D y las dos disimetrías, y el punto 3 baja con T_N,u', () => {
    const c = calculo(proyecto());
    expect(c(PT(), G1, 'interior').detalle!.arriba.map((t) => t.fenomeno)).toEqual(['T_No', 'T_osc', 'T_D', 'T_charge', 'T_susp']);
    expect(c(P3(), G1, 'interior').detalle!.abajo.map((t) => [t.fenomeno, t.valor])).toEqual([['T_Nu', T.Nu_na]]);
  });

  it('un punto del eje no tiene términos laterales', () => {
    expect(calculo(proyecto())(puntos(G1)[7]!, G1, 'interior').detalle!.lateral).toEqual([]);
  });
});
