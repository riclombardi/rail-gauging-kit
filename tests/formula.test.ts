import { describe, expect, it } from 'vitest';
import { compilarFormula, evaluarValor, leerValor, textoDeFormula, type Compilada } from '../src/core/formula';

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
