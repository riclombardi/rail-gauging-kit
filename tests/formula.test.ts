import { describe, expect, it } from 'vitest';
import { compilarFormula, especializarFormula, evaluarValor, leerValor, textoDeFormula, type Compilada } from '../src/core/formula';

const VARIABLES = ['V', 'R', 'h_0', 'Δ'];

function compilada(texto: string, variables: readonly string[] = VARIABLES): Extract<Compilada, { ok: true }> {
  const c = compilarFormula(texto, variables);
  if (!c.ok) throw new Error(`no compila «${texto}»: ${JSON.stringify(c.error)}`);
  return c;
}

const evaluar = (texto: string, valores: Record<string, number> = {}) => compilada(texto).evaluar(valores);

describe('operations and priorities', () => {
  it('respects the priority of * and / over + and -', () => {
    expect(evaluar('2+3*4')).toBe(14);
    expect(evaluar('20-8/4')).toBe(18);
    expect(evaluar('(2+3)*4')).toBe(20);
  });

  it('the power is right associative and accepts a signed exponent', () => {
    expect(evaluar('2^3^2')).toBe(512);
    expect(evaluar('2^-1')).toBe(0.5);
  });

  it('the unary minus goes below the power', () => {
    expect(evaluar('-V^2', { V: 3 })).toBe(-9);
    expect(evaluar('(-V)^2', { V: 3 })).toBe(9);
    expect(evaluar('--2')).toBe(2);
    expect(evaluar('+2')).toBe(2);
  });

  it('reads numbers with a decimal comma or point', () => {
    expect(evaluar('0,5+1.25')).toBe(1.75);
    expect(evaluar(',5')).toBe(0.5);
  });

  it('ignores spaces', () => {
    expect(evaluar(' 2 * ( V + 1 ) ', { V: 4 })).toBe(10);
  });

  it('division by zero gives infinity, not an error', () => {
    expect(evaluar('1/V', { V: 0 })).toBe(Infinity);
  });
});

describe('implicit multiplication', () => {
  it('in front of a variable, a parenthesis or a function', () => {
    expect(evaluar('2V', { V: 5 })).toBe(10);
    expect(evaluar('2(V+1)', { V: 5 })).toBe(12);
    expect(evaluar('(V+1)V', { V: 5 })).toBe(30);
    expect(evaluar('3sqrt(4)')).toBe(6);
  });

  it('has the same priority as * and chains from the left', () => {
    expect(evaluar('2V/4', { V: 6 })).toBe(3);
    expect(evaluar('2V^2', { V: 3 })).toBe(18);
  });

  it('between two variables separated by a space', () => {
    expect(evaluar('R V', { R: 3, V: 4 })).toBe(12);
  });

  it('two variables stuck together form an unknown name', () => {
    const c = compilarFormula('RV', VARIABLES);
    expect(c).toMatchObject({ ok: false, error: { codigo: 'variable_desconocida', detalle: 'RV' } });
  });
});

describe('variables', () => {
  it('accepts multi-letter names, with subscripts and Greek letters', () => {
    expect(evaluar('h_0+Δ', { h_0: 1.5, Δ: 2 })).toBe(3.5);
  });

  it('understands a variable written with another capital letter if there is no ambiguity', () => {
    expect(compilada('2v').canonica).toBe('2V');
    expect(compilada('H_0').canonica).toBe('h_0');
  });

  it('if the name exists as it is, it is used even if another differs only in case', () => {
    expect(compilada('d', ['D', 'd']).canonica).toBe('d');
    expect(compilada('D', ['D', 'd']).canonica).toBe('D');
  });

  it('rejects a name that matches several variables ignoring case', () => {
    expect(compilarFormula('dd', ['DD', 'Dd'])).toEqual({
      ok: false,
      error: { codigo: 'variable_ambigua', detalle: 'dd', candidatas: ['DD', 'Dd'] },
    });
  });

  it('warns of an unknown variable and lists the allowed ones', () => {
    expect(compilarFormula('2*W', VARIABLES)).toEqual({
      ok: false,
      error: { codigo: 'variable_desconocida', detalle: 'W', permitidas: VARIABLES },
    });
  });

  it('a table without variables only accepts constant formulas', () => {
    expect(compilada('sqrt(2)/2', []).evaluar({})).toBeCloseTo(Math.SQRT1_2);
    expect(compilarFormula('V', []).ok).toBe(false);
  });

  it('lists the variables the formula uses, without repeating', () => {
    expect(compilada('V*R+V/h_0').variables).toEqual(['V', 'R', 'h_0']);
    expect(compilada('3+4').variables).toEqual([]);
  });

  it('a variable without a value gives NaN', () => {
    expect(evaluar('V+1', {})).toBeNaN();
  });
});

describe('funciones', () => {
  it('sqrt, abs, min and max', () => {
    expect(evaluar('sqrt(9)')).toBe(3);
    expect(evaluar('abs(-2,5)')).toBe(2.5);
    expect(evaluar('min(3;1;2)')).toBe(1);
    expect(evaluar('max(V;10)', { V: 4 })).toBe(10);
  });

  it('the function name is case-insensitive and is stored in lowercase', () => {
    expect(compilada('SQRT(4)').canonica).toBe('sqrt(4)');
  });

  it('arguments are separated by a semicolon, because the comma is decimal', () => {
    expect(evaluar('max(1,5;1,2)')).toBe(1.5);
    expect(compilarFormula('max(1,5)', VARIABLES)).toMatchObject({ ok: false, error: { codigo: 'argumentos_funcion', detalle: 'max' } });
  });

  it('checks the number of arguments', () => {
    expect(compilarFormula('sqrt(1;2)', VARIABLES)).toMatchObject({ ok: false, error: { codigo: 'argumentos_funcion', esperados: '1' } });
    expect(compilarFormula('min(1)', VARIABLES)).toMatchObject({ ok: false, error: { codigo: 'argumentos_funcion', esperados: '2+' } });
  });

  it('a variable named like a function is treated as a variable', () => {
    expect(compilada('min(2)', ['min']).evaluar({ min: 3 })).toBe(6);
  });

  it('a quadratic sum, like those of the random displacements', () => {
    expect(evaluar('sqrt(R^2+h_0^2)', { R: 3, h_0: 4 })).toBe(5);
  });
});

describe('canonical form', () => {
  it('removes spaces, uses a decimal point and keeps the parentheses as written', () => {
    expect(compilada(' 0,2 * V + ( 50 ) ').canonica).toBe('0.2*V+(50)');
  });

  it('keeps the implicit multiplication and separates only two identifiers', () => {
    expect(compilada('2 V').canonica).toBe('2V');
    expect(compilada('2 (V+1)').canonica).toBe('2(V+1)');
    expect(compilada('R   V').canonica).toBe('R V');
    expect(compilada('R sqrt(V)').canonica).toBe('R sqrt(V)');
    expect(compilada('R(V)').canonica).toBe('R(V)');
  });

  it('reading the canonical form again gives the same canonical form', () => {
    for (const texto of ['2V^2-R h_0/3', 'max(V;R)Δ', '-(V+1)^-2', 'sqrt(R^2+h_0^2)', 'R -V', 'R(-V)']) {
      const canonica = compilada(texto).canonica;
      expect(compilada(canonica).canonica).toBe(canonica);
      expect(compilada(canonica).evaluar({ V: 2, R: 3, h_0: 5, Δ: 7 })).toBe(compilada(texto).evaluar({ V: 2, R: 3, h_0: 5, Δ: 7 }));
    }
  });
});

describe('writing errors', () => {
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

describe('cell values', () => {
  it('a number is stored as a number; empty, without a value', () => {
    expect(leerValor('12,5', VARIABLES)).toEqual({ ok: true, valor: 12.5 });
    expect(leerValor('  ', VARIABLES)).toEqual({ ok: true, valor: null });
  });

  it('a formula is stored in canonical form', () => {
    expect(leerValor('0,2 * v + 50', VARIABLES)).toEqual({ ok: true, valor: '0.2*V+50' });
  });

  it('a badly written formula returns the error', () => {
    expect(leerValor('2*', VARIABLES)).toEqual({ ok: false, error: { codigo: 'fin_inesperado' } });
  });

  it('evaluates numbers and stored formulas with the values of the variables', () => {
    expect(evaluarValor(7, { V: 100 })).toBe(7);
    expect(evaluarValor('0.2*V+50', { V: 100 })).toBe(70);
    expect(evaluarValor('0.2*V+50', { R: 100 })).toBeNaN();
  });

  it('evaluates the same formula with different values and with other variables in the object', () => {
    expect(evaluarValor('50/R-0.185+0.065*kh', { R: 250, kh: 1 })).toBeCloseTo(0.08, 12);
    expect(evaluarValor('50/R-0.185+0.065*kh', { R: 500, kh: 0 })).toBeCloseTo(-0.085, 12);
    expect(evaluarValor('50/R-0.185+0.065*kh', { kh: 1, R: 250, hCR: 3 })).toBeCloseTo(0.08, 12);
  });

  it('an invalid formula gives NaN every time it is asked for and is not left as valid', () => {
    expect(evaluarValor('2*', { V: 1 })).toBeNaN();
    expect(evaluarValor('2*', { V: 1 })).toBeNaN();
    expect(evaluarValor('V+Z', { V: 1 })).toBeNaN();
    expect(evaluarValor('V+Z', { V: 1, Z: 2 })).toBe(3);
  });

  it('a missing variable gives NaN even if the formula has already been evaluated before', () => {
    expect(evaluarValor('0.5*V', { V: 4 })).toBe(2);
    expect(evaluarValor('0.5*V', { R: 4 })).toBeNaN();
    expect(evaluarValor('0.5*V', { V: 6 })).toBe(3);
  });

  it('a formula without variables evaluates the same as with them', () => {
    expect(evaluarValor('1.25*2+0.3', {})).toBeCloseTo(2.8, 12);
    expect(evaluarValor('1.25*2+0.3', { V: 9 })).toBeCloseTo(2.8, 12);
  });

  it('a formula that is not in canonical form keeps resolving the names as before', () => {
    expect(evaluarValor('2*v', { V: 3 })).toBe(6);
    expect(evaluarValor('2*v', { v: 4 })).toBe(8);
    expect(evaluarValor('2*v', { v: 4, V: 3 })).toBe(8);
  });

  it('to edit it, the formula is shown with a decimal comma', () => {
    expect(textoDeFormula('0.2*V+max(1.5;R)')).toBe('0,2*V+max(1,5;R)');
  });
});

describe('especializarFormula: replacing variables by numbers', () => {
  it('replaces the given variables and computes what remains constant, leaving the formula as a function of the others', () => {
    expect(especializarFormula('3.75/R+16.25*kh/R', ['R', 'kh'], { kh: 0.5 })).toBe('3.75/R+8.125/R');
    expect(especializarFormula('60/R-0.225+kh*(0.105-10/R)', ['R', 'kh'], { kh: 1 })).toBe('60/R-0.225+1*(0.105-10/R)');
    expect(especializarFormula('min(hCR;50/Rv)', ['Rv', 'hCR'], { hCR: 3.5 })).toBe('min(3.5;50/Rv)');
    expect(especializarFormula('50/R-0.185+0.065*kh', ['R', 'kh'], { kh: 0.5 })).toBe('50/R-0.185+0.0325');
  });

  it('gives a number if no variable remains', () => {
    expect(especializarFormula('(hCR-3.25)/0.86', ['hCR'], { hCR: 3.5 })).toBe((3.5 - 3.25) / 0.86);
    expect(especializarFormula('0.4-0.1*kh', ['kh'], { kh: 1 })).toBe(0.4 - 0.1 * 1);
    expect(especializarFormula('min(hCR;50/Rv)', ['Rv', 'hCR'], { hCR: 0.4, Rv: 10 })).toBe(0.4);
  });

  it('implicit multiplication comes out explicit, because a number stuck to another would not be read', () => {
    expect(especializarFormula('kh R', ['R', 'kh'], { kh: 2 })).toBe('2*R');
    expect(especializarFormula('2R+kh(R+1)', ['R', 'kh'], { kh: 3 })).toBe('2*R+3*(R+1)');
  });

  it('a negative value is put in parentheses', () => {
    expect(especializarFormula('R-kh', ['R', 'kh'], { kh: -1 })).toBe('R-(-1)');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: -2 })).toBe('R*(-2)');
  });

  it('a number, a formula that cannot be read or a variable without a value are left as they were; a non-finite value is not substituted', () => {
    expect(especializarFormula(0.4, ['kh'], { kh: 1 })).toBe(0.4);
    expect(especializarFormula('50/(', ['R'], { R: 1 })).toBe('50/(');
    expect(especializarFormula('R*kh', ['R', 'kh'], {})).toBe('R*kh');
    expect(especializarFormula('R*kh', ['R', 'kh'], { kh: Number.NaN })).toBe('R*kh');
  });

  it('a very small or very large value is written in scientific notation, which the parser reads', () => {
    const f = especializarFormula('R*kh', ['R', 'kh'], { kh: 1e-7 });
    expect(f).toBe('R*1e-7');
    expect(evaluarValor(f, { R: 2 })).toBe(2e-7);
    expect(evaluarValor('2e3*R', { R: 1 })).toBe(2000);
    expect(evaluarValor('2e*R', { e: 3, R: 1 })).toBe(6);
  });

  it('the parser reads scientific notation, and `2e` is still 2*e if e is a variable', () => {
    expect(compilarFormula('1e-3*R', ['R']).ok).toBe(true);
    expect(evaluarValor('1.5E+2*R', { R: 2 })).toBe(300);
    expect(compilarFormula('2e', ['e']).ok).toBe(true);
  });

  it('the resulting formula, evaluated, gives exactly the same as the original with all the variables, without rounding', () => {
    const formulas = ['3.75/R+16.25*kh/R', '60/R-0.225+kh*(0.105-10/R)', '50/R-0.185+0.065*kh', 'min(h;50/R)*kh+sqrt(R)/(kh+1)'];
    for (const formula of formulas) {
      for (const kh of [0, 0.25, 0.29069767441860467, 0.5232558139534886, 1]) {
        const especializada = especializarFormula(formula, ['R', 'kh', 'h'], { kh, h: 3.7 });
        for (const R of [150, 249.999, 250, 400, 1000, 1e6]) expect(evaluarValor(especializada, { R }), `${formula} kh=${kh} R=${R}`).toBe(evaluarValor(formula, { R, kh, h: 3.7 }));
      }
    }
  });

  it('with a division by zero or a result that cannot be written in a constant subexpression, it is not computed and the operation is left', () => {
    expect(especializarFormula('R+1/kh', ['R', 'kh'], { kh: 0 })).toBe('R+1/0');
  });
});
