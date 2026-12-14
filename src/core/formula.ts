// Library formulas: algebraic expressions in the variables declared by each table. They accept numbers (with decimal comma or point), variables, the
// four operations, the power ^, the unary minus, parentheses and the functions sqrt, abs, min and max, with the arguments separated by ';' (the comma
// is the decimal separator). Multiplication may be omitted in front of a variable, a function or a parenthesis (2V, 2(V+1), (V+1)V, R h), with the
// same priority as *. Own parser, without eval. Adapted from the V formula processor of alineaciones-planta.
import { leerNumero } from './formato';

/** A library value: a number, or a formula in canonical form (see `canonica` in Compilada). */
export type Valor = number | string;

/** Values of the variables with which a formula is evaluated. */
export type Variables = Readonly<Record<string, number>>;

/** Why a formula cannot be read. They are codes and not texts: the interface translates them. `detalle` is the character, variable or function concerned. */
export type ErrorFormula =
  | { codigo: 'fin_inesperado' }
  | { codigo: 'parentesis_sin_cerrar' }
  | { codigo: 'caracter_no_valido'; detalle: string }
  | { codigo: 'variable_desconocida'; detalle: string; permitidas: readonly string[] }
  | { codigo: 'variable_ambigua'; detalle: string; candidatas: readonly string[] }
  | { codigo: 'argumentos_funcion'; detalle: string; esperados: string };

type Binario = 'suma' | 'resta' | 'producto' | 'implicito' | 'cociente' | 'potencia';

/** Tree of a formula: the function that evaluates it, its canonical form and its drawing come from it. Parentheses as written are kept. */
export type Expr =
  | { tipo: 'numero'; texto: string }
  | { tipo: 'variable'; nombre: string }
  | { tipo: 'menos'; a: Expr }
  | { tipo: 'parentesis'; a: Expr }
  | { tipo: 'funcion'; nombre: NombreFuncion; args: Expr[] }
  | { tipo: Binario; a: Expr; b: Expr };

type Evaluador = (valores: Variables) => number;

interface Funcion {
  /** Number of arguments: exact, or minimum if `variadica`. */
  aridad: number;
  variadica: boolean;
  calcular: (...args: number[]) => number;
}

export type NombreFuncion = 'sqrt' | 'abs' | 'min' | 'max';

export const FUNCIONES: Readonly<Record<NombreFuncion, Funcion>> = {
  sqrt: { aridad: 1, variadica: false, calcular: Math.sqrt },
  abs: { aridad: 1, variadica: false, calcular: Math.abs },
  min: { aridad: 2, variadica: true, calcular: Math.min },
  max: { aridad: 2, variadica: true, calcular: Math.max },
};

class FalloAnalisis extends Error {
  constructor(readonly error: ErrorFormula) {
    super(error.codigo);
  }
}

const EMPIEZA_IDENTIFICADOR = /[\p{L}_]/u;
const IDENTIFICADOR = /^[\p{L}_][\p{L}\p{N}_]*/u;
/** A number, with optional scientific notation (`1e-7`): specialised formulas need it for very small or very large values. */
const NUMERO = /^(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?/;

function esFuncion(nombre: string): nombre is NombreFuncion {
  return Object.hasOwn(FUNCIONES, nombre);
}

/**
 * Name of the variable an identifier refers to: the same one if it exists; otherwise, the only one that matches ignoring case (so `v` is `V` when
 * there is no other `v`).
 */
function resolverVariable(nombre: string, permitidas: readonly string[]): string {
  if (permitidas.includes(nombre)) return nombre;
  const candidatas = permitidas.filter((p) => p.toLowerCase() === nombre.toLowerCase());
  if (candidatas.length === 1) return candidatas[0]!;
  if (candidatas.length > 1) throw new FalloAnalisis({ codigo: 'variable_ambigua', detalle: nombre, candidatas });
  throw new FalloAnalisis({ codigo: 'variable_desconocida', detalle: nombre, permitidas });
}

function analizar(texto: string, permitidas: readonly string[]): Expr {
  let i = 0;
  const mirar = (): string | undefined => {
    while (texto[i] === ' ' || texto[i] === '\t') i++;
    return texto[i];
  };
  const fallo = (error: ErrorFormula): never => {
    throw new FalloAnalisis(error);
  };
  const caracterNoValido = (c: string | undefined): never =>
    fallo(c === undefined ? { codigo: 'fin_inesperado' } : { codigo: 'caracter_no_valido', detalle: c });

  function suma(): Expr {
    let izquierda = producto();
    for (;;) {
      const op = mirar();
      if (op !== '+' && op !== '-') return izquierda;
      i++;
      izquierda = { tipo: op === '+' ? 'suma' : 'resta', a: izquierda, b: producto() };
    }
  }

  function producto(): Expr {
    let izquierda = unario();
    for (;;) {
      const op = mirar();
      const implicito = op !== undefined && (op === '(' || EMPIEZA_IDENTIFICADOR.test(op));
      if (op !== '*' && op !== '/' && !implicito) return izquierda;
      if (!implicito) i++;
      const tipo = implicito ? 'implicito' : op === '*' ? 'producto' : 'cociente';
      izquierda = { tipo, a: izquierda, b: unario() };
    }
  }

  /** The unary minus goes below the power: -V^2 is -(V^2). */
  function unario(): Expr {
    const c = mirar();
    if (c === '-') {
      i++;
      return { tipo: 'menos', a: unario() };
    }
    if (c === '+') {
      i++;
      return unario();
    }
    return potencia();
  }

  /** Right associative (2^3^2 is 2^9) and with a signed exponent (2^-1). */
  function potencia(): Expr {
    const base = primario();
    if (mirar() !== '^') return base;
    i++;
    return { tipo: 'potencia', a: base, b: unario() };
  }

  function argumentos(): Expr[] {
    i++; // the opening parenthesis
    const args = [suma()];
    while (mirar() === ';') {
      i++;
      args.push(suma());
    }
    if (mirar() !== ')') fallo({ codigo: 'parentesis_sin_cerrar' });
    i++;
    return args;
  }

  function llamada(nombre: NombreFuncion): Expr {
    const args = argumentos();
    const { aridad, variadica } = FUNCIONES[nombre];
    if (variadica ? args.length < aridad : args.length !== aridad) {
      fallo({ codigo: 'argumentos_funcion', detalle: nombre, esperados: variadica ? `${aridad}+` : String(aridad) });
    }
    return { tipo: 'funcion', nombre, args };
  }

  function primario(): Expr {
    const c = mirar();
    if (c === '(') {
      i++;
      const interior = suma();
      if (mirar() !== ')') fallo({ codigo: 'parentesis_sin_cerrar' });
      i++;
      return { tipo: 'parentesis', a: interior };
    }
    const identificador = IDENTIFICADOR.exec(texto.slice(i));
    if (identificador) {
      i += identificador[0].length;
      const nombre = identificador[0];
      const comoFuncion = nombre.toLowerCase();
      if (mirar() === '(' && esFuncion(comoFuncion) && !permitidas.includes(nombre)) return llamada(comoFuncion);
      return { tipo: 'variable', nombre: resolverVariable(nombre, permitidas) };
    }
    const numero = NUMERO.exec(texto.slice(i));
    if (numero) {
      i += numero[0].length;
      return { tipo: 'numero', texto: numero[0].replace(',', '.') };
    }
    return caracterNoValido(c);
  }

  const raiz = suma();
  const resto = mirar();
  if (resto !== undefined) caracterNoValido(resto);
  return raiz;
}

const OPERADOR: Record<Exclude<Binario, 'implicito'>, string> = {
  suma: '+',
  resta: '-',
  producto: '*',
  cociente: '/',
  potencia: '^',
};

/** If the last thing written of an expression is an identifier, another one stuck behind it would merge with it. */
function terminaEnIdentificador(e: Expr): boolean {
  switch (e.tipo) {
    case 'variable':
      return true;
    case 'numero':
    case 'parentesis':
    case 'funcion':
      return false;
    case 'menos':
      return terminaEnIdentificador(e.a);
    default:
      return terminaEnIdentificador(e.b);
  }
}

/** Canonical form of a tree: decimal point, no spaces except between two multiplied identifiers (R h). */
function imprimir(e: Expr): string {
  switch (e.tipo) {
    case 'numero':
      return e.texto;
    case 'variable':
      return e.nombre;
    case 'menos':
      return '-' + imprimir(e.a);
    case 'parentesis':
      return `(${imprimir(e.a)})`;
    case 'funcion':
      return `${e.nombre}(${e.args.map(imprimir).join(';')})`;
    case 'implicito': {
      const izquierda = imprimir(e.a);
      const derecha = imprimir(e.b);
      const separar = terminaEnIdentificador(e.a) && EMPIEZA_IDENTIFICADOR.test(derecha[0] ?? '');
      return izquierda + (separar ? ' ' : '') + derecha;
    }
    default:
      return imprimir(e.a) + OPERADOR[e.tipo] + imprimir(e.b);
  }
}

function evaluadorDe(e: Expr): Evaluador {
  switch (e.tipo) {
    case 'numero': {
      const valor = Number(e.texto);
      return () => valor;
    }
    case 'variable': {
      const nombre = e.nombre;
      return (valores) => valores[nombre] ?? Number.NaN;
    }
    case 'parentesis':
      return evaluadorDe(e.a);
    case 'menos': {
      const a = evaluadorDe(e.a);
      return (valores) => -a(valores);
    }
    case 'funcion': {
      const args = e.args.map(evaluadorDe);
      const { calcular } = FUNCIONES[e.nombre];
      return (valores) => calcular(...args.map((a) => a(valores)));
    }
    default:
      return evaluadorBinario(e.tipo, evaluadorDe(e.a), evaluadorDe(e.b));
  }
}

function evaluadorBinario(tipo: Binario, a: Evaluador, b: Evaluador): Evaluador {
  switch (tipo) {
    case 'suma':
      return (x) => a(x) + b(x);
    case 'resta':
      return (x) => a(x) - b(x);
    case 'producto':
    case 'implicito':
      return (x) => a(x) * b(x);
    case 'cociente':
      return (x) => a(x) / b(x);
    case 'potencia':
      return (x) => a(x) ** b(x);
  }
}

/** Variables that appear in a tree, without repeating, in the order in which they appear. */
function variablesDe(e: Expr, encontradas = new Set<string>()): Set<string> {
  switch (e.tipo) {
    case 'variable':
      encontradas.add(e.nombre);
      break;
    case 'numero':
      break;
    case 'menos':
    case 'parentesis':
      variablesDe(e.a, encontradas);
      break;
    case 'funcion':
      for (const a of e.args) variablesDe(a, encontradas);
      break;
    default:
      variablesDe(e.a, encontradas);
      variablesDe(e.b, encontradas);
  }
  return encontradas;
}

export type Compilada =
  | { ok: true; arbol: Expr; canonica: string; variables: readonly string[]; evaluar: Evaluador }
  | { ok: false; error: ErrorFormula };

const compiladas = new Map<string, Compilada>();

/** Parses a formula with the allowed variables of its table. The result is stored: repeated queries reuse the analysis. */
export function compilarFormula(texto: string, permitidas: readonly string[]): Compilada {
  const clave = `${permitidas.join('\u0001')}\u0000${texto}`;
  let resultado = compiladas.get(clave);
  if (!resultado) {
    try {
      const arbol = analizar(texto, permitidas);
      resultado = { ok: true, arbol, canonica: imprimir(arbol), variables: [...variablesDe(arbol)], evaluar: evaluadorDe(arbol) };
    } catch (e) {
      if (!(e instanceof FalloAnalisis)) throw e;
      resultado = { ok: false, error: e.error };
    }
    compiladas.set(clave, resultado);
  }
  return resultado;
}

// --- Specialisation: replacing variables by numbers ---

/** A number as formula text, with scientific notation if JavaScript uses it (`1e-7`); null if it is not finite. */
function textoDeNumero(v: number): string | null {
  return Number.isFinite(v) ? String(Math.abs(v)) : null;
}

/** A number as a tree node: negatives in parentheses, so that they can be put anywhere. */
function constante(v: number): Expr | null {
  const texto = textoDeNumero(v);
  if (texto === null) return null;
  const numero: Expr = { tipo: 'numero', texto };
  return v < 0 ? { tipo: 'parentesis', a: { tipo: 'menos', a: numero } } : numero;
}

/** The tree with those variables replaced by their values. Implicit multiplication becomes explicit, because a number stuck to another would not be read. */
function sustituir(e: Expr, valores: Variables): Expr {
  switch (e.tipo) {
    case 'numero':
      return e;
    case 'variable': {
      const valor = valores[e.nombre];
      return (valor === undefined ? null : constante(valor)) ?? e;
    }
    case 'menos':
    case 'parentesis':
      return { ...e, a: sustituir(e.a, valores) };
    case 'funcion':
      return { ...e, args: e.args.map((a) => sustituir(a, valores)) };
    case 'implicito':
      return { tipo: 'producto', a: sustituir(e.a, valores), b: sustituir(e.b, valores) };
    default:
      return { ...e, a: sustituir(e.a, valores), b: sustituir(e.b, valores) };
  }
}

/** Computes the subtrees without variables, from the leaves to the root; the order of the operations is the same, so the final result does not change by a single bit. */
function plegar(e: Expr): Expr {
  let nuevo: Expr;
  switch (e.tipo) {
    case 'numero':
    case 'variable':
      return e;
    case 'menos':
    case 'parentesis':
      nuevo = { ...e, a: plegar(e.a) };
      break;
    case 'funcion':
      nuevo = { ...e, args: e.args.map(plegar) };
      break;
    default:
      nuevo = { ...e, a: plegar(e.a), b: plegar(e.b) };
  }
  if (variablesDe(nuevo).size > 0) return nuevo;
  return constante(evaluadorDe(nuevo)({})) ?? nuevo;
}

/**
 * The formula with some variables already replaced by their values and whatever remains constant already computed, to leave it as a function of the
 * rest: `3.75/R+16.25*kh/R` with kh = 0.5 is `3.75/R+8.125/R`. It gives a number if no variable remains, and otherwise the formula in canonical form
 * (implicit multiplication comes out explicit). A number is returned as is, and a formula that cannot be read or a variable without a value are left
 * as they were. Evaluating the resulting formula gives exactly the same as evaluating the original with all the variables: there is no rounding, only
 * the operations between constants are brought forward, in the same order.
 */
export function especializarFormula(valor: Valor, permitidas: readonly string[], sustituciones: Variables): Valor {
  if (typeof valor === 'number') return valor;
  const compilada = compilarFormula(valor, permitidas);
  if (!compilada.ok) return valor;
  const arbol = plegar(sustituir(compilada.arbol, sustituciones));
  return variablesDe(arbol).size === 0 ? evaluadorDe(arbol)({}) : imprimir(arbol);
}

/**
 * Evaluators of formulas in canonical form, by their text. It is the fast path of `evaluarValor`: a hit costs one lookup by text, without building
 * the key of `compiladas` (which forces sorting the variables on every call). Only formulas that are already in canonical form enter, with the exact
 * variable names: the evaluator reads each variable by its name and works with any `valores` that has it, and does not depend on which other
 * variables were declared when compiling.
 */
const evaluadores = new Map<string, Evaluador>();

/**
 * Numeric value of a library value with the values of the variables. Stored formulas are already in canonical form, with the exact variable names.
 * NaN if the formula is not valid or uses a variable without a value; it can give ±Infinity (1/V with V = 0).
 *
 * The caller does not have to compile or store anything: the function remembers each formula and repeated calls with other values only pay for the
 * lookup. A formula that is not in canonical form (`v` instead of `V`, spaces, decimal comma) or that is not valid is resolved without that fast
 * path.
 */
export function evaluarValor(valor: Valor, valores: Variables): number {
  if (typeof valor === 'number') return valor;
  const rapido = evaluadores.get(valor);
  if (rapido) return rapido(valores);
  const compilada = compilarFormula(valor, Object.keys(valores).sort());
  if (!compilada.ok) return Number.NaN;
  if (compilada.canonica === valor) evaluadores.set(valor, compilada.evaluar);
  return compilada.evaluar(valores);
}

export type LecturaValor = { ok: true; valor: Valor | null } | { ok: false; error: ErrorFormula };

/**
 * What the user writes in a value cell: empty (no value), a number or a formula in the allowed variables. A number written as a number is stored as a
 * number; a formula, in canonical form.
 */
export function leerValor(texto: string, permitidas: readonly string[]): LecturaValor {
  const numero = leerNumero(texto);
  if (numero !== 'invalido') return { ok: true, valor: numero };
  const compilada = compilarFormula(texto, permitidas);
  return compilada.ok ? { ok: true, valor: compilada.canonica } : { ok: false, error: compilada.error };
}

/** How a stored formula is shown for editing: with a decimal comma, like the rest of the numbers. */
export function textoDeFormula(formula: string): string {
  return formula.replace(/\./g, ',');
}
