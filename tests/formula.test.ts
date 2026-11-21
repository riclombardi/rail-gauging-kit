import { describe, expect, it } from 'vitest';
import { compilarFormula, especializarFormula, evaluarValor, leerValor, textoDeFormula, type Compilada } from '../src/core/formula';

const VARIABLES = ['V', 'R', 'h_0', 'Δ'];

function compilada(texto: string, variables: readonly string[] = VARIABLES): Extract<Compilada, { ok: true }> {
  const c = compilarFormula(texto, variables);
  if (!c.ok) throw new Error(`no compila «${texto}»: ${JSON.stringify(c.error)}`);
  return c;
}

const evaluar = (texto: string, valores: Record<string, number> = {}) => compilada(texto).evaluar(valores);

describe('operaciones y prioridades', () => {
  it('respeta la prioridad de * y / sobre + y -', () => {
    expect(evaluar('2+3*4')).toBe(14);
    expect(evaluar('20-8/4')).toBe(18);
    expect(evaluar('(2+3)*4')).toBe(20);
  });

  it('la potencia es asociativa por la derecha y admite exponente con signo', () => {
    expect(evaluar('2^3^2')).toBe(512);
    expect(evaluar('2^-1')).toBe(0.5);
  });

  it('el menos unario va por debajo de la potencia', () => {
    expect(evaluar('-V^2', { V: 3 })).toBe(-9);
    expect(evaluar('(-V)^2', { V: 3 })).toBe(9);
    expect(evaluar('--2')).toBe(2);
    expect(evaluar('+2')).toBe(2);
  });

  it('lee números con coma o punto decimal', () => {
    expect(evaluar('0,5+1.25')).toBe(1.75);
    expect(evaluar(',5')).toBe(0.5);
  });

  it('ignora los espacios', () => {
    expect(evaluar(' 2 * ( V + 1 ) ', { V: 4 })).toBe(10);
  });

  it('la división por cero da infinito, no un error', () => {
    expect(evaluar('1/V', { V: 0 })).toBe(Infinity);
  });
});

describe('multiplicación implícita', () => {
  it('delante de una variable, un paréntesis o una función', () => {
    expect(evaluar('2V', { V: 5 })).toBe(10);
    expect(evaluar('2(V+1)', { V: 5 })).toBe(12);
    expect(evaluar('(V+1)V', { V: 5 })).toBe(30);
    expect(evaluar('3sqrt(4)')).toBe(6);
  });

  it('tiene la misma prioridad que * y se encadena por la izquierda', () => {
    expect(evaluar('2V/4', { V: 6 })).toBe(3);
    expect(evaluar('2V^2', { V: 3 })).toBe(18);
  });

  it('entre dos variables separadas por un espacio', () => {
    expect(evaluar('R V', { R: 3, V: 4 })).toBe(12);
  });

  it('dos variables pegadas forman un nombre desconocido', () => {
    const c = compilarFormula('RV', VARIABLES);
    expect(c).toMatchObject({ ok: false, error: { codigo: 'variable_desconocida', detalle: 'RV' } });
  });
});

describe('variables', () => {
  it('admite nombres de varias letras, con subíndice y letras griegas', () => {
    expect(evaluar('h_0+Δ', { h_0: 1.5, Δ: 2 })).toBe(3.5);
  });

  it('entiende una variable escrita con otra mayúscula si no hay ambigüedad', () => {
    expect(compilada('2v').canonica).toBe('2V');
    expect(compilada('H_0').canonica).toBe('h_0');
  });

  it('si el nombre existe tal cual, se usa aunque haya otro que solo difiera en mayúsculas', () => {
    expect(compilada('d', ['D', 'd']).canonica).toBe('d');
    expect(compilada('D', ['D', 'd']).canonica).toBe('D');
  });

  it('rechaza un nombre que coincide sin mayúsculas con varias variables', () => {
    expect(compilarFormula('dd', ['DD', 'Dd'])).toEqual({
      ok: false,
      error: { codigo: 'variable_ambigua', detalle: 'dd', candidatas: ['DD', 'Dd'] },
    });
  });

  it('avisa de una variable desconocida e indica las permitidas', () => {
    expect(compilarFormula('2*W', VARIABLES)).toEqual({
      ok: false,
      error: { codigo: 'variable_desconocida', detalle: 'W', permitidas: VARIABLES },
    });
  });

  it('una tabla sin variables solo admite fórmulas constantes', () => {
    expect(compilada('sqrt(2)/2', []).evaluar({})).toBeCloseTo(Math.SQRT1_2);
    expect(compilarFormula('V', []).ok).toBe(false);
  });

  it('lista las variables que usa la fórmula, sin repetir', () => {
    expect(compilada('V*R+V/h_0').variables).toEqual(['V', 'R', 'h_0']);
    expect(compilada('3+4').variables).toEqual([]);
  });

  it('una variable sin valor da NaN', () => {
    expect(evaluar('V+1', {})).toBeNaN();
  });
});

describe('funciones', () => {
  it('sqrt, abs, min y max', () => {
    expect(evaluar('sqrt(9)')).toBe(3);
    expect(evaluar('abs(-2,5)')).toBe(2.5);
    expect(evaluar('min(3;1;2)')).toBe(1);
    expect(evaluar('max(V;10)', { V: 4 })).toBe(10);
  });

  it('el nombre de la función no distingue mayúsculas y se guarda en minúsculas', () => {
    expect(compilada('SQRT(4)').canonica).toBe('sqrt(4)');
  });

  it('los argumentos se separan con punto y coma, porque la coma es decimal', () => {
    expect(evaluar('max(1,5;1,2)')).toBe(1.5);
    expect(compilarFormula('max(1,5)', VARIABLES)).toMatchObject({ ok: false, error: { codigo: 'argumentos_funcion', detalle: 'max' } });
  });

  it('comprueba el número de argumentos', () => {
    expect(compilarFormula('sqrt(1;2)', VARIABLES)).toMatchObject({ ok: false, error: { codigo: 'argumentos_funcion', esperados: '1' } });
    expect(compilarFormula('min(1)', VARIABLES)).toMatchObject({ ok: false, error: { codigo: 'argumentos_funcion', esperados: '2+' } });
  });

  it('una variable con nombre de función se trata como variable', () => {
    expect(compilada('min(2)', ['min']).evaluar({ min: 3 })).toBe(6);
  });

  it('una suma cuadrática, como las de los desplazamientos aleatorios', () => {
    expect(evaluar('sqrt(R^2+h_0^2)', { R: 3, h_0: 4 })).toBe(5);
  });
});

describe('forma canónica', () => {
  it('quita espacios, usa punto decimal y conserva los paréntesis escritos', () => {
    expect(compilada(' 0,2 * V + ( 50 ) ').canonica).toBe('0.2*V+(50)');
  });

  it('conserva la multiplicación implícita y separa solo dos identificadores', () => {
    expect(compilada('2 V').canonica).toBe('2V');
    expect(compilada('2 (V+1)').canonica).toBe('2(V+1)');
    expect(compilada('R   V').canonica).toBe('R V');
    expect(compilada('R sqrt(V)').canonica).toBe('R sqrt(V)');
    expect(compilada('R(V)').canonica).toBe('R(V)');
  });

  it('volver a leer la forma canónica da la misma forma canónica', () => {
    for (const texto of ['2V^2-R h_0/3', 'max(V;R)Δ', '-(V+1)^-2', 'sqrt(R^2+h_0^2)', 'R -V', 'R(-V)']) {
      const canonica = compilada(texto).canonica;
      expect(compilada(canonica).canonica).toBe(canonica);
      expect(compilada(canonica).evaluar({ V: 2, R: 3, h_0: 5, Δ: 7 })).toBe(compilada(texto).evaluar({ V: 2, R: 3, h_0: 5, Δ: 7 }));
    }
  });
});

describe('errores de escritura', () => {
  it.each([
    ['2*(V+1', 'parentesis_sin_cerrar'],
    ['sqrt(2', 'parentesis_sin_cerrar'],
    ['2+', 'fin_inesperado'],
    ['', 'fin_inesperado'],
    ['2 $ 3', 'caracter_no_valido'],
    ['2 3', 'caracter_no_valido'],
    ['1;2', 'caracter_no_valido'],
  ])('«%s» da %s', (texto, codigo) => {
    expect(compilarFormula(texto, VARIABLES)).toMatchObject({ ok: false, error: { codigo } });
  });
});

describe('valores de las celdas', () => {
  it('un número se guarda como número; vacío, sin valor', () => {
    expect(leerValor('12,5', VARIABLES)).toEqual({ ok: true, valor: 12.5 });
    expect(leerValor('  ', VARIABLES)).toEqual({ ok: true, valor: null });
  });

  it('una fórmula se guarda en forma canónica', () => {
    expect(leerValor('0,2 * v + 50', VARIABLES)).toEqual({ ok: true, valor: '0.2*V+50' });
  });

  it('una fórmula mal escrita devuelve el error', () => {
    expect(leerValor('2*', VARIABLES)).toEqual({ ok: false, error: { codigo: 'fin_inesperado' } });
  });

  it('evalúa números y fórmulas guardadas con los valores de las variables', () => {
    expect(evaluarValor(7, { V: 100 })).toBe(7);
    expect(evaluarValor('0.2*V+50', { V: 100 })).toBe(70);
    expect(evaluarValor('0.2*V+50', { R: 100 })).toBeNaN();
  });

  it('evalúa la misma fórmula con valores distintos y con otras variables en el objeto', () => {
    expect(evaluarValor('50/R-0.185+0.065*kh', { R: 250, kh: 1 })).toBeCloseTo(0.08, 12);
    expect(evaluarValor('50/R-0.185+0.065*kh', { R: 500, kh: 0 })).toBeCloseTo(-0.085, 12);
    expect(evaluarValor('50/R-0.185+0.065*kh', { kh: 1, R: 250, hCR: 3 })).toBeCloseTo(0.08, 12);
  });

  it('una fórmula inválida da NaN las veces que se pida y no queda como válida', () => {
    expect(evaluarValor('2*', { V: 1 })).toBeNaN();
    expect(evaluarValor('2*', { V: 1 })).toBeNaN();
    expect(evaluarValor('V+Z', { V: 1 })).toBeNaN();
    expect(evaluarValor('V+Z', { V: 1, Z: 2 })).toBe(3);
  });

  it('una variable que falta da NaN aunque la fórmula ya se haya evaluado antes', () => {
    expect(evaluarValor('0.5*V', { V: 4 })).toBe(2);
    expect(evaluarValor('0.5*V', { R: 4 })).toBeNaN();
    expect(evaluarValor('0.5*V', { V: 6 })).toBe(3);
  });

  it('una fórmula sin variables se evalúa igual que con ellas', () => {
    expect(evaluarValor('1.25*2+0.3', {})).toBeCloseTo(2.8, 12);
    expect(evaluarValor('1.25*2+0.3', { V: 9 })).toBeCloseTo(2.8, 12);
  });

  it('una fórmula que no está en forma canónica sigue resolviendo los nombres como antes', () => {
    expect(evaluarValor('2*v', { V: 3 })).toBe(6);
    expect(evaluarValor('2*v', { v: 4 })).toBe(8);
    expect(evaluarValor('2*v', { v: 4, V: 3 })).toBe(8);
  });

  it('para editarla, la fórmula se enseña con coma decimal', () => {
    expect(textoDeFormula('0.2*V+max(1.5;R)')).toBe('0,2*V+max(1,5;R)');
  });
});

describe('especializarFormula: sustituir variables por números', () => {
  it('sustituye las variables dadas y calcula lo que queda constante, dejando la fórmula en función de las demás', () => {
    expect(especializarFormula('3.75/R+16.25*kh/R', ['R', 'kh'], { kh: 0.5 })).toBe('3.75/R+8.125/R');
    expect(especializarFormula('60/R-0.225+kh*(0.105-10/R)', ['R', 'kh'], { kh: 1 })).toBe('60/R-0.225+(0.105-10/R)');
    expect(especializarFormula('min(hCR;50/Rv)', ['Rv', 'hCR'], { hCR: 3.5 })).toBe('min(3.5;50/Rv)');
    expect(especializarFormula('50/R-0.185+0.065*kh', ['R', 'kh'], { kh: 0.5 })).toBe('50/R-0.185+0.0325');
  });

  it('da un número si no queda ninguna variable', () => {
    expect(especializarFormula('(hCR-3.25)/0.86', ['hCR'], { hCR: 3.5 })).toBe((3.5 - 3.25) / 0.86);
    expect(especializarFormula('0.4-0.1*kh', ['kh'], { kh: 1 })).toBe(0.4 - 0.1 * 1);
    expect(especializarFormula('min(hCR;50/Rv)', ['Rv', 'hCR'], { hCR: 0.4, Rv: 10 })).toBe(0.4);
  });

  it('la multiplicación implícita sale explícita, porque un número pegado a otro no se leería', () => {
    expect(especializarFormula('kh R', ['R', 'kh'], { kh: 2 })).toBe('2*R');
    expect(especializarFormula('2R+kh(R+1)', ['R', 'kh'], { kh: 3 })).toBe('2*R+3*(R+1)');
  });

  it('un valor negativo se pone entre paréntesis', () => {
    expect(especializarFormula('R-kh', ['R', 'kh'], { kh: -1 })).toBe('R-(-1)');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: -2 })).toBe('R*(-2)');
  });

  it('un número, una fórmula que no se lee, una variable sin valor o un valor que no es finito se dejan como estaban', () => {
    expect(especializarFormula(0.4, ['kh'], { kh: 1 })).toBe(0.4);
    expect(especializarFormula('50/(', ['R'], { R: 1 })).toBe('50/(');
    expect(especializarFormula('R*kh', ['R', 'kh'], {})).toBe('R*kh');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: Number.NaN })).toBe('R*kh');
  });

  it('la fórmula resultante, evaluada, da exactamente lo mismo que la original con todas las variables, sin redondeos', () => {
    const formulas = ['3.75/R+16.25*kh/R', '60/R-0.225+kh*(0.105-10/R)', '50/R-0.185+0.065*kh', 'min(h;50/R)*kh+sqrt(R)/(kh+1)'];
    for (const formula of formulas) {
      for (const kh of [0, 0.25, 0.29069767441860467, 0.5232558139534886, 1]) {
        const especializada = especializarFormula(formula, ['R', 'kh', 'h'], { kh, h: 3.7 });
        for (const R of [150, 249.999, 250, 400, 1000, 1e6]) expect(evaluarValor(especializada, { R }), `${formula} kh=${kh} R=${R}`).toBe(evaluarValor(formula, { R, kh, h: 3.7 }));
      }
    }
  });

  it('con una división por cero o un resultado que no se puede escribir en una subexpresión constante, no se calcula y se deja la operación', () => {
    expect(especializarFormula('R+1/kh', ['R', 'kh'], { kh: 0 })).toBe('R+1/0');
  });

  it('quita lo que no hace nada: sumar o restar 0, multiplicar o dividir por 1, un menos doble y los paréntesis de un solo elemento', () => {
    const ev = (f: string, sustituciones: Record<string, number> = {}) => especializarFormula(f, ['R', 'kh'], sustituciones);
    expect(ev('R+kh', { kh: 0 })).toBe('R');
    expect(ev('kh+R', { kh: 0 })).toBe('R');
    expect(ev('R-kh', { kh: 0 })).toBe('R');
    expect(ev('R*kh', { kh: 1 })).toBe('R');
    expect(ev('kh*R', { kh: 1 })).toBe('R');
    expect(ev('R/kh', { kh: 1 })).toBe('R');
    expect(ev('-(-R)')).toBe('R');
    expect(ev('(R)')).toBe('R');
    expect(ev('((R+1))')).toBe('R+1');
    expect(ev('R+0')).toBe('R');
  });

  it('0 menos algo es el opuesto, con paréntesis si algo es una suma o una resta', () => {
    expect(especializarFormula('kh-R', ['R', 'kh'], { kh: 0 })).toBe('-R');
    expect(especializarFormula('kh-(R+1)', ['R', 'kh'], { kh: 0 })).toBe('-(R+1)');
    expect(especializarFormula('kh-R*2', ['R', 'kh'], { kh: 0 })).toBe('-(R*2)');
    expect(especializarFormula('kh-sqrt(R)', ['R', 'kh'], { kh: 0 })).toBe('-sqrt(R)');
  });

  it('un 0 multiplicando, o dividido por algo, deja 0 y arrastra lo que lo rodea', () => {
    expect(especializarFormula('kh*R', ['R', 'kh'], { kh: 0 })).toBe(0);
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: 0 })).toBe(0);
    expect(especializarFormula('kh/R', ['R', 'kh'], { kh: 0 })).toBe(0);
    expect(especializarFormula('3.75/R+kh/R', ['R', 'kh'], { kh: 0 })).toBe('3.75/R');
    expect(especializarFormula('60/R-0.225+kh*(0.105-10/R)', ['R', 'kh'], { kh: 0 })).toBe('60/R-0.225');
    expect(especializarFormula('kh*R+R', ['R', 'kh'], { kh: 0 })).toBe('R');
  });

  it('conserva los paréntesis que deciden el orden de las sumas, porque sumar en otro orden cambia los últimos decimales, y lo que no se puede quitar', () => {
    expect(especializarFormula('R+(kh-1/R)', ['R', 'kh'], { kh: 2 })).toBe('R+(2-1/R)');
    expect(especializarFormula('60/R-0.225+kh*(0.105-10/R)', ['R', 'kh'], { kh: 1 })).toBe('60/R-0.225+(0.105-10/R)');
    expect(especializarFormula('min(R;kh)+kh', ['R', 'kh'], { kh: 0 })).toBe('min(R;0)');
    expect(especializarFormula('R^kh', ['R', 'kh'], { kh: 0 })).toBe('R^0');
    expect(especializarFormula('R*kh+R*kh', ['R', 'kh'], { kh: 2 })).toBe('R*2+R*2');
  });

  it('sigue dando lo mismo que la original con radios positivos, finitos o infinitos (recta), también con k_h = 0 y 1', () => {
    const formulas = ['3.75/R+16.25*kh/R', '60/R-0.225+kh*(0.105-10/R)', '50/R-0.185+0.065*kh', 'min(h;50/R)*kh+sqrt(R)/(kh+1)', 'R/1-0+kh/R+50/R*1'];
    for (const formula of formulas) {
      for (const kh of [0, 1, 0.25, 0.29069767441860467, 0.5232558139534886]) {
        const especializada = especializarFormula(formula, ['R', 'kh', 'h'], { kh, h: 3.7 });
        for (const R of [80, 150, 249.999, 250, 400, 1000, 1e6, Number.POSITIVE_INFINITY]) {
          expect(evaluarValor(especializada, { R }), `${formula} kh=${kh} R=${R}`).toBe(evaluarValor(formula, { R, kh, h: 3.7 }));
        }
      }
    }
  });

  it('el límite de lo que cambia: un 0 multiplicando algo infinito (un radio 0, que el proyecto no admite, o una expresión que crece con el radio en una recta) daría NaN, y la simplificada da 0', () => {
    const original = 'R+kh*(1/R)';
    const simplificada = especializarFormula(original, ['R', 'kh'], { kh: 0 });
    expect(simplificada).toBe('R');
    expect(evaluarValor(original, { R: 0, kh: 0 })).toBeNaN();
    expect(evaluarValor(simplificada, { R: 0 })).toBe(0);
    const crece = especializarFormula('kh*(R-1)+1', ['R', 'kh'], { kh: 0 });
    expect(crece).toBe(1);
    expect(evaluarValor('kh*(R-1)+1', { R: Number.POSITIVE_INFINITY, kh: 0 })).toBeNaN();
    // con los radios en divisores, como en las reglas, una recta no cambia nada
    const regla = especializarFormula('60/R-0.225+kh*(0.105-10/R)', ['R', 'kh'], { kh: 0 });
    expect(evaluarValor(regla, { R: Number.POSITIVE_INFINITY })).toBe(evaluarValor('60/R-0.225+kh*(0.105-10/R)', { R: Number.POSITIVE_INFINITY, kh: 0 }));
  });

  it('un valor con muchos decimales se escribe con todas sus cifras, sin recortar, y al leerlo da exactamente el mismo número', () => {
    const k = (3.5 - 3.25) / 0.86;
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: k })).toBe(`R*${k}`);
    expect(String(k)).toBe('0.29069767441860467'); // 17 cifras significativas: las que hacen falta para no perder ni un bit
    expect(evaluarValor(especializarFormula('R*kh', ['R', 'kh'], { kh: k }), { R: 1 })).toBe(k);
  });

  it('un valor muy pequeño o muy grande, que JavaScript escribe con exponente, se escribe sin él y al leerlo da el mismo número', () => {
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: 1e-7 })).toBe('R*0.0000001');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: 1.1627907938841524e-9 })).toBe('R*0.0000000011627907938841524');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: 1e21 })).toBe('R*1000000000000000000000');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: -2.5e-8 })).toBe('R*(-0.000000025)');
    for (const v of [1e-300, 5.163828021512356e-16, 1e-17, 1.1627907938841524e-9, 1e-7, 1.2345678901234568e20, 1e21, 1.7976931348623157e308, 4.9e-324]) {
      expect(evaluarValor(especializarFormula('R*kh', ['R', 'kh'], { kh: v }), { R: 1 }), String(v)).toBe(v);
    }
  });
});
