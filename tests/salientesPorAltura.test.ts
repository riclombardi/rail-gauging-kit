// Salientes laterales con horquillas de altura (h_CR): primero la horquilla de altura y, dentro, la de radio (SPEC.md, sección 6).
// El caso resuelto es BE1 (tabla 51 de EN 15273-3), que está en la colección por defecto.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dominioAlturasSalientes, resolverSalientes, valorSaliente } from '../src/core/galibos/cinematica';
import { ErrorEdicionGalibos } from '../src/core/galibos/edicion';
import { escribirDato } from '../src/core/galibos/edicionReglas';
import {
  activarHorquillasAltura,
  anadirFilaSalientes,
  anadirHorquillaAltura,
  desactivarHorquillasAltura,
  escribirLimiteAltura,
  escribirLimiteSaliente,
  escribirSaliente,
  quitarFilaSalientes,
  quitarHorquillaAltura,
  usarSalientesDe,
} from '../src/core/galibos/edicionSalientes';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../src/core/galibos/fichero';
import type { ColeccionGalibos, TablaSalientesPorAltura } from '../src/core/galibos/modelo';
import { nombresDePuntos } from '../src/core/galibos/reglas';
import { reglasEnCota } from '../src/core/galibos/reglasEnCota';
import { resolverGalibo } from '../src/core/galibos/resuelto';
import { horquillaDeAltura, salientesIniciales, tablaDeRadiosEn, tieneHorquillasAltura } from '../src/core/galibos/salientes';
import { problemasColeccion } from '../src/core/galibos/validacion';

function leer(ruta: string): ColeccionGalibos {
  const l = leerColeccionGalibos(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}
const porDefecto = () => leer('../datos/coleccion-galibos.gauge.json');
const prueba = () => leer('./datos/galibos-prueba.gauge.json');
const indiceDe = (c: ColeccionGalibos, nombre: string, tipo = 'partes_altas') => c.galibos.findIndex((g) => g.nombre === nombre && g.tipo === tipo);
const propios = (c: ColeccionGalibos, nombre: string) => {
  const s = c.galibos[indiceDe(c, nombre)]!.reglas.salientes;
  if (!tieneHorquillasAltura(s as never)) throw new Error('sin alturas');
  return s as TablaSalientesPorAltura;
};
const codigoDe = (f: () => unknown) => {
  try {
    f();
    return 'sin_error';
  } catch (e) {
    return e instanceof ErrorEdicionGalibos ? e.codigo : 'otro_error';
  }
};

describe('BE1 (tabla 51)', () => {
  const c = porDefecto();
  const i = indiceDe(c, 'BE1');
  const be1 = resolverGalibo(c, i)!;
  const lateral = (curva: 'interior' | 'exterior', R: number, h: number) => valorSaliente(be1.salientes, be1.kh, curva, R, h);

  it('está en la colección sin problemas, con P y PT donde dice la norma', () => {
    expect(i).toBeGreaterThan(-1);
    expect(problemasColeccion(c).filter((p) => p.donde.galibo === i)).toEqual([]);
    const nombres = nombresDePuntos(be1.puntos, be1.tipo);
    expect(nombres.findIndex((n) => n.includes('P'))).toBe(5);
    expect(nombres.findIndex((n) => n.includes('PT'))).toBe(10);
    expect(be1.puntos).toHaveLength(11);
    expect(be1.puntos.slice(0, 3).map((p) => [p.b, p.h])).toEqual([[1.185, 0.1], [1.4, 0.315], [1.62, 0.315]]);
    expect(c.galibos[i]!.reglas.datos).toEqual({ mismos_datos_que: 'G1' });
    expect(c.galibos[i]!.reglas.salientes_verticales).toEqual({ mismos_salientes_verticales_que: 'G1' });
  });

  it('por encima de 1,17 m: las cuatro horquillas de radio', () => {
    expect(lateral('interior', 500, 2)).toBeCloseTo(6 / 500, 12);
    expect(lateral('exterior', 500, 2)).toBeCloseTo(6 / 500, 12);
    expect(lateral('interior', 400, 2)).toBeCloseTo(28 / 400 - 0.055, 12);
    expect(lateral('exterior', 300, 4)).toBeCloseTo(28 / 300 - 0.055, 12);
    expect(lateral('interior', 200, 2)).toBeCloseTo(40.5 / 200 - 0.105, 12);
    expect(lateral('exterior', 250, 2)).toBeCloseTo(40.5 / 250 - 0.105, 12);
    expect(lateral('interior', 155, 3)).toBeCloseTo(40.5 / 155 - 0.105, 12);
    expect(lateral('exterior', 155, 3)).toBeCloseTo(60 / 155 - 0.225, 12);
  });

  it('hasta 1,17 m: las tres horquillas de radio', () => {
    expect(lateral('interior', 2000, 0.5)).toBeCloseTo(5 / 2000, 12);
    expect(lateral('interior', 1000, 0.5)).toBeCloseTo(5 / 1000, 12);
    expect(lateral('exterior', 500, 0.5)).toBeCloseTo(26.47 / 500 - 0.0215, 12);
    expect(lateral('interior', 165, 1)).toBeCloseTo(26.47 / 165 - 0.0215, 12);
    expect(lateral('interior', 160, 1)).toBeCloseTo(26.47 / 160 - 0.0215, 12);
    expect(lateral('exterior', 160, 1)).toBeCloseTo(60 / 160 - 0.225, 12);
  });

  it('el límite de altura pertenece a la horquilla de abajo: a 1,17 m rige la de 0,4 a 1,17', () => {
    expect(horquillaDeAltura([1.17], 1.17)).toBe(0);
    expect(horquillaDeAltura([1.17], 1.1700001)).toBe(1);
    expect(lateral('interior', 500, 1.17)).toBeCloseTo(26.47 / 500 - 0.0215, 12);
    expect(lateral('interior', 300, 1.1700001)).toBeCloseTo(28 / 300 - 0.055, 6);
  });

  it('las reglas en cota eligen la tabla de radios de su altura', () => {
    const baja = reglasEnCota(be1, 1.17);
    const alta = reglasEnCota(be1, 3.35);
    expect(baja.salientes.limites).toEqual([165, 1000]);
    expect(alta.salientes.limites).toEqual([162.5, 250, 400]);
    expect(baja.lateral('interior', 300)).toBeCloseTo(26.47 / 300 - 0.0215, 12);
    expect(alta.lateral('interior', 300)).toBeCloseTo(28 / 300 - 0.055, 12);
  });

  it('un gálibo que hace referencia a los salientes de BE1 los hereda con sus horquillas de altura', () => {
    const g1 = indiceDe(c, 'G2');
    const ref = usarSalientesDe(c, g1, 'BE1');
    const r = resolverSalientes(ref, g1);
    expect(r.ok && tieneHorquillasAltura(r.tabla)).toBe(true);
  });
});

describe('dominio de las horquillas de altura', () => {
  it('en las partes altas baja hasta el punto más bajo si pasa de 0,4 m (BE1 llega a 0,1 m); si no, empieza en 0,4 m', () => {
    const c = porDefecto();
    expect(dominioAlturasSalientes(c.galibos[indiceDe(c, 'BE1')]!)).toEqual({ min: 0.1, max: 4.63 });
    expect(dominioAlturasSalientes(c.galibos[indiceDe(c, 'G1')]!)?.min).toBe(0.4);
  });
});

describe('edición de las horquillas de altura', () => {
  it('activar convierte la tabla en dos horquillas iguales con el límite en el extremo de abajo, que se señala', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const antes = c.galibos[i]!.reglas.salientes;
    const con = activarHorquillasAltura(c, i);
    const s = propios(con, 'G1');
    expect(s.limites_hcr).toEqual([0.4]);
    expect(s.tablas).toEqual([antes, antes]);
    expect(activarHorquillasAltura(con, i)).toEqual(con);
    const problemas = problemasColeccion(con).filter((p) => p.donde.galibo === i);
    expect(problemas.map((p) => p.codigo)).toEqual(['salientes_limite_altura_fuera_de_rango']);
    expect(problemas[0]!.donde).toEqual({ galibo: i, limiteAltura: 0 });
  });

  it('desactivar conserva la tabla de la horquilla de arriba', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirSaliente(escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17), i, 0, 'interior', '1/R', 1);
    const sin = desactivarHorquillasAltura(con, i);
    expect(sin.galibos[i]!.reglas.salientes).toEqual({ limites: [250], filas: [{ interior: '1/R', exterior: '60/R-0.225' }, { interior: '3.75/R', exterior: '3.75/R' }] });
    expect(desactivarHorquillasAltura(sin, i)).toEqual(sin);
  });

  it('las ediciones de radios llevan la horquilla de altura, que es obligatoria si las hay y no vale si no', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17);
    const editada = escribirLimiteSaliente(escribirSaliente(con, i, 1, 'exterior', 0.01, 0), i, 0, 300, 1);
    const s = propios(editada, 'G1');
    expect(s.tablas[0]!.filas[1]!.exterior).toBe(0.01);
    expect(s.tablas[1]!.filas[1]!.exterior).toBe('3.75/R');
    expect(s.tablas[0]!.limites).toEqual([250]);
    expect(s.tablas[1]!.limites).toEqual([300]);
    expect(codigoDe(() => escribirSaliente(con, i, 0, 'interior', 1))).toBe('salientes_banda_no_valida');
    expect(codigoDe(() => escribirSaliente(c, i, 0, 'interior', 1, 0))).toBe('salientes_banda_no_valida');
    expect(codigoDe(() => escribirSaliente(con, i, 0, 'interior', 1, 2))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirSaliente(con, i, 0, 'interior', 1, 1))).toBe('sin_error');
  });

  it('añadir y quitar horquillas de radio afectan solo a la horquilla de altura indicada', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17);
    const mas = anadirFilaSalientes(con, i, 1);
    expect(propios(mas, 'G1').tablas[0]!.limites).toEqual([250]);
    expect(propios(mas, 'G1').tablas[1]!.limites).toEqual([250, 250]);
    expect(propios(quitarFilaSalientes(mas, i, 1), 'G1')).toEqual(propios(con, 'G1'));
    expect(codigoDe(() => quitarFilaSalientes(con, i, 0))).toBe('saliente_filas_minimas');
  });

  it('los límites de altura siguen las reglas de la tabla de k_h: dentro del dominio, crecientes', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = activarHorquillasAltura(c, i);
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, Number.NaN))).toBe('valor_no_valido');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 0.4))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 9))).toBe('kh_limite_fuera_de_rango');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 3, 1))).toBe('horquilla_inexistente');
    expect(codigoDe(() => escribirLimiteAltura(c, i, 0, 1))).toBe('salientes_sin_alturas');
    const dos = escribirLimiteAltura(anadirHorquillaAltura(escribirLimiteAltura(con, i, 0, 1.17), i), i, 1, 3);
    expect(propios(dos, 'G1').limites_hcr).toEqual([1.17, 3]);
    expect(propios(dos, 'G1').tablas).toHaveLength(3);
    expect(codigoDe(() => escribirLimiteAltura(dos, i, 1, 1.17))).toBe('kh_limite_fuera_de_orden');
    expect(codigoDe(() => escribirLimiteAltura(dos, i, 0, 3))).toBe('kh_limite_fuera_de_orden');
    expect(propios(quitarHorquillaAltura(dos, i), 'G1').tablas).toHaveLength(2);
    expect(codigoDe(() => quitarHorquillaAltura(con, i))).toBe('kh_limites_minimos');
  });

  it('la validación señala los límites de altura que no valen, como la tabla de k_h', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const roto = structuredClone(activarHorquillasAltura(c, i));
    const s = roto.galibos[i]!.reglas.salientes as TablaSalientesPorAltura;
    s.limites_hcr = [1, 1];
    s.tablas.push(structuredClone(s.tablas[0]!));
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i).map((p) => p.codigo)).toEqual(['salientes_limite_altura_no_creciente']);
    s.limites_hcr = [Number.NaN, 2];
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i).map((p) => p.codigo)).toEqual(['salientes_limite_altura_no_valido']);
    s.limites_hcr = [];
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i).map((p) => p.codigo)).toEqual(['salientes_alturas_sin_limites']);
    s.limites_hcr = [1];
    expect(problemasColeccion(roto).filter((p) => p.donde.galibo === i)).toMatchObject([{ codigo: 'salientes_alturas_numero_de_tablas', detalle: '3/2' }]);
  });

  it('los problemas de las tablas de radios dicen en qué horquilla de altura están', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const roto = structuredClone(escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17));
    const s = roto.galibos[i]!.reglas.salientes as TablaSalientesPorAltura;
    s.tablas[1]!.filas[0]!.interior = '50/V';
    s.tablas[0]!.limites[0] = 100; // no es mayor que R_min = 150
    const problemas = problemasColeccion(roto).filter((p) => p.donde.galibo === i);
    expect(problemas).toContainEqual({ codigo: 'saliente_no_valido', donde: { galibo: i, banda: 1, saliente: { fila: 0, curva: 'interior' } } });
    expect(problemas).toContainEqual({ codigo: 'salientes_limite_fuera_de_rango', donde: { galibo: i, banda: 0, limiteRadio: 0 } });
  });

  it('una fórmula con kh en una horquilla de altura hace aparecer la tabla de k_h, y al quitarla desaparece', () => {
    const c = prueba();
    const i = indiceDe(c, 'G1');
    const con = escribirSaliente(escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17), i, 1, 'interior', '3.75/R+kh', 1);
    expect(con.galibos[i]!.reglas.kh).toBeDefined();
    const sin = escribirSaliente(con, i, 1, 'interior', '3.75/R', 1);
    expect(sin.galibos[i]!.reglas.kh).toBeUndefined();
    // desactivar las horquillas, quedándose con la de arriba, que lleva kh, no quita la tabla; con la de abajo sí lo haría
    expect(desactivarHorquillasAltura(con, i).galibos[i]!.reglas.kh).toBeDefined();
  });

  it('el pantógrafo admite horquillas de altura dentro de su rango, sin tabla de k_h', () => {
    const c = prueba();
    const i = c.galibos.findIndex((g) => g.tipo === 'pantografo');
    if (i < 0) return;
    const con = activarHorquillasAltura(c, i);
    expect(propios(con, c.galibos[i]!.nombre).limites_hcr).toEqual([4]);
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 5))).toBe('sin_error');
    expect(codigoDe(() => escribirLimiteAltura(con, i, 0, 4))).toBe('kh_limite_fuera_de_rango');
  });
});

describe('fichero con horquillas de altura', () => {
  it('se guarda y se vuelve a leer igual, y la colección por defecto también', () => {
    for (const c of [porDefecto(), escribirLimiteAltura(activarHorquillasAltura(prueba(), 0), 0, 0, 1.17)]) {
      expect(leerColeccionGalibos(serializarColeccionGalibos(c))).toEqual({ ok: true, coleccion: c });
    }
  });

  it('rechaza las claves que no conoce y las formas que no son', () => {
    const base = JSON.parse(readFileSync(new URL('../datos/coleccion-galibos.gauge.json', import.meta.url), 'utf8'));
    const i = base.galibos.findIndex((g: { nombre: string }) => g.nombre === 'BE1');
    const rara = structuredClone(base);
    rara.galibos[i].reglas.salientes.otra = 1;
    expect(leerColeccionGalibos(JSON.stringify(rara)).ok).toBe(false);
    const sinTablas = structuredClone(base);
    delete sinTablas.galibos[i].reglas.salientes.tablas;
    expect(leerColeccionGalibos(JSON.stringify(sinTablas)).ok).toBe(false);
    const mala = structuredClone(base);
    mala.galibos[i].reglas.salientes.tablas[0].filas[0].centro = 1;
    expect(leerColeccionGalibos(JSON.stringify(mala)).ok).toBe(false);
  });

  it('sin horquillas de altura, la tabla de radios es la de siempre', () => {
    expect(tieneHorquillasAltura(salientesIniciales())).toBe(false);
    expect(tablaDeRadiosEn(salientesIniciales(), 3)).toEqual(salientesIniciales());
  });
});

// `escribirDato` se importa para que un cambio de s0 con k_h siga normalizando la tabla con salientes por altura.
describe('s0 con kh y salientes por altura', () => {
  it('quitar kh de s0 no quita la tabla si algún saliente por altura lo usa', () => {
    const c = prueba();
    const i = indiceDe(c, 'GA');
    const por = escribirLimiteAltura(activarHorquillasAltura(c, i), i, 0, 1.17);
    const sinS0 = escribirDato(por, i, 's0', 0.4);
    expect(sinS0.galibos[i]!.reglas.kh).toBeDefined(); // los salientes de GA llevan kh
  });
});
