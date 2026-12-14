// Library formulas: algebraic expressions in the variables declared by each table. They accept numbers (with decimal comma or point), variables, the
// four operations, the power ^, the unary minus, parentheses and the functions sqrt, abs, min and max, with the arguments separated by ';' (the comma
// is the decimal separator). Multiplication may be omitted in front of a variable, a function or a parenthesis (2V, 2(V+1), (V+1)V, R h), with the
// same priority as *. Own parser, without eval. Adapted from the V formula processor of alineaciones-planta.
import { readNumber } from './format';

/** A library value: a number, or a formula in canonical form (see `canonical` in Compiled). */
export type Value = number | string;

/** Values of the variables with which a formula is evaluated. */
export type Variables = Readonly<Record<string, number>>;

/** Why a formula cannot be read. They are codes and not texts: the interface translates them. `detail` is the character, variable or function concerned. */
export type FormulaError =
  | { code: 'unexpected_end' }
  | { code: 'unclosed_parenthesis' }
  | { code: 'invalid_character'; detail: string }
  | { code: 'unknown_variable'; detail: string; allowed: readonly string[] }
  | { code: 'ambiguous_variable'; detail: string; candidates: readonly string[] }
  | { code: 'function_arguments'; detail: string; expectedValues: string };

type Binary = 'sum' | 'subtraction' | 'product' | 'implicit' | 'quotient' | 'power';

/** Tree of a formula: the function that evaluates it, its canonical form and its drawing come from it. Parentheses as written are kept. */
export type Expr =
  | { type: 'num'; text: string }
  | { type: 'variable'; name: string }
  | { type: 'minus'; a: Expr }
  | { type: 'parenthesis'; a: Expr }
  | { type: 'function_'; name: FunctionName; args: Expr[] }
  | { type: Binary; a: Expr; b: Expr };

type Evaluator = (values: Variables) => number;

interface FormulaFunction {
  /** Number of arguments: exact, or minimum if `variadic`. */
  arity: number;
  variadic: boolean;
  calculate: (...args: number[]) => number;
}

export type FunctionName = 'sqrt' | 'abs' | 'min' | 'max';

export const FUNCTIONS: Readonly<Record<FunctionName, FormulaFunction>> = {
  sqrt: { arity: 1, variadic: false, calculate: Math.sqrt },
  abs: { arity: 1, variadic: false, calculate: Math.abs },
  min: { arity: 2, variadic: true, calculate: Math.min },
  max: { arity: 2, variadic: true, calculate: Math.max },
};

class ParseFailure extends Error {
  constructor(readonly error: FormulaError) {
    super(error.code);
  }
}

const STARTS_WITH_IDENTIFIER = /[\p{L}_]/u;
const IDENTIFIER = /^[\p{L}_][\p{L}\p{N}_]*/u;
/** A number, with optional scientific notation (`1e-7`): specialised formulas need it for very small or very large values. */
const NUMBER = /^(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?/;

function isFormulaFunction(name: string): name is FunctionName {
  return Object.hasOwn(FUNCTIONS, name);
}

/**
 * Name of the variable an identifier refers to: the same one if it exists; otherwise, the only one that matches ignoring case (so `v` is `V` when
 * there is no other `v`).
 */
function resolveVariable(name: string, allowed: readonly string[]): string {
  if (allowed.includes(name)) return name;
  const candidates = allowed.filter((p) => p.toLowerCase() === name.toLowerCase());
  if (candidates.length === 1) return candidates[0]!;
  if (candidates.length > 1) throw new ParseFailure({ code: 'ambiguous_variable', detail: name, candidates });
  throw new ParseFailure({ code: 'unknown_variable', detail: name, allowed });
}

function parse(text: string, allowed: readonly string[]): Expr {
  let i = 0;
  const look = (): string | undefined => {
    while (text[i] === ' ' || text[i] === '\t') i++;
    return text[i];
  };
  const failure = (error: FormulaError): never => {
    throw new ParseFailure(error);
  };
  const invalidCharacter = (c: string | undefined): never =>
    failure(c === undefined ? { code: 'unexpected_end' } : { code: 'invalid_character', detail: c });

  function sum(): Expr {
    let left = product();
    for (;;) {
      const op = look();
      if (op !== '+' && op !== '-') return left;
      i++;
      left = { type: op === '+' ? 'sum' : 'subtraction', a: left, b: product() };
    }
  }

  function product(): Expr {
    let left = unary();
    for (;;) {
      const op = look();
      const implicit = op !== undefined && (op === '(' || STARTS_WITH_IDENTIFIER.test(op));
      if (op !== '*' && op !== '/' && !implicit) return left;
      if (!implicit) i++;
      const type = implicit ? 'implicit' : op === '*' ? 'product' : 'quotient';
      left = { type, a: left, b: unary() };
    }
  }

  /** The unary minus goes below the power: -V^2 is -(V^2). */
  function unary(): Expr {
    const c = look();
    if (c === '-') {
      i++;
      return { type: 'minus', a: unary() };
    }
    if (c === '+') {
      i++;
      return unary();
    }
    return power();
  }

  /** Right associative (2^3^2 is 2^9) and with a signed exponent (2^-1). */
  function power(): Expr {
    const base = primary();
    if (look() !== '^') return base;
    i++;
    return { type: 'power', a: base, b: unary() };
  }

  function parseArgs(): Expr[] {
    i++; // the opening parenthesis
    const args = [sum()];
    while (look() === ';') {
      i++;
      args.push(sum());
    }
    if (look() !== ')') failure({ code: 'unclosed_parenthesis' });
    i++;
    return args;
  }

  function call(name: FunctionName): Expr {
    const args = parseArgs();
    const { arity, variadic } = FUNCTIONS[name];
    if (variadic ? args.length < arity : args.length !== arity) {
      failure({ code: 'function_arguments', detail: name, expectedValues: variadic ? `${arity}+` : String(arity) });
    }
    return { type: 'function_', name, args };
  }

  function primary(): Expr {
    const c = look();
    if (c === '(') {
      i++;
      const inside = sum();
      if (look() !== ')') failure({ code: 'unclosed_parenthesis' });
      i++;
      return { type: 'parenthesis', a: inside };
    }
    const identifier = IDENTIFIER.exec(text.slice(i));
    if (identifier) {
      i += identifier[0].length;
      const name = identifier[0];
      const asFunction = name.toLowerCase();
      if (look() === '(' && isFormulaFunction(asFunction) && !allowed.includes(name)) return call(asFunction);
      return { type: 'variable', name: resolveVariable(name, allowed) };
    }
    const num = NUMBER.exec(text.slice(i));
    if (num) {
      i += num[0].length;
      return { type: 'num', text: num[0].replace(',', '.') };
    }
    return invalidCharacter(c);
  }

  const root = sum();
  const rest = look();
  if (rest !== undefined) invalidCharacter(rest);
  return root;
}

const OPERATOR: Record<Exclude<Binary, 'implicit'>, string> = {
  sum: '+',
  subtraction: '-',
  product: '*',
  quotient: '/',
  power: '^',
};

/** If the last thing written of an expression is an identifier, another one stuck behind it would merge with it. */
function endsWithIdentifier(e: Expr): boolean {
  switch (e.type) {
    case 'variable':
      return true;
    case 'num':
    case 'parenthesis':
    case 'function_':
      return false;
    case 'minus':
      return endsWithIdentifier(e.a);
    default:
      return endsWithIdentifier(e.b);
  }
}

/** Canonical form of a tree: decimal point, no spaces except between two multiplied identifiers (R h). */
function print(e: Expr): string {
  switch (e.type) {
    case 'num':
      return e.text;
    case 'variable':
      return e.name;
    case 'minus':
      return '-' + print(e.a);
    case 'parenthesis':
      return `(${print(e.a)})`;
    case 'function_':
      return `${e.name}(${e.args.map(print).join(';')})`;
    case 'implicit': {
      const left = print(e.a);
      const right = print(e.b);
      const separate = endsWithIdentifier(e.a) && STARTS_WITH_IDENTIFIER.test(right[0] ?? '');
      return left + (separate ? ' ' : '') + right;
    }
    default:
      return print(e.a) + OPERATOR[e.type] + print(e.b);
  }
}

function evaluatorOf(e: Expr): Evaluator {
  switch (e.type) {
    case 'num': {
      const value = Number(e.text);
      return () => value;
    }
    case 'variable': {
      const name = e.name;
      return (values) => values[name] ?? Number.NaN;
    }
    case 'parenthesis':
      return evaluatorOf(e.a);
    case 'minus': {
      const a = evaluatorOf(e.a);
      return (values) => -a(values);
    }
    case 'function_': {
      const args = e.args.map(evaluatorOf);
      const { calculate } = FUNCTIONS[e.name];
      return (values) => calculate(...args.map((a) => a(values)));
    }
    default:
      return binaryEvaluator(e.type, evaluatorOf(e.a), evaluatorOf(e.b));
  }
}

function binaryEvaluator(type: Binary, a: Evaluator, b: Evaluator): Evaluator {
  switch (type) {
    case 'sum':
      return (x) => a(x) + b(x);
    case 'subtraction':
      return (x) => a(x) - b(x);
    case 'product':
    case 'implicit':
      return (x) => a(x) * b(x);
    case 'quotient':
      return (x) => a(x) / b(x);
    case 'power':
      return (x) => a(x) ** b(x);
  }
}

/** Variables that appear in a tree, without repeating, in the order in which they appear. */
function variablesOf(e: Expr, found = new Set<string>()): Set<string> {
  switch (e.type) {
    case 'variable':
      found.add(e.name);
      break;
    case 'num':
      break;
    case 'minus':
    case 'parenthesis':
      variablesOf(e.a, found);
      break;
    case 'function_':
      for (const a of e.args) variablesOf(a, found);
      break;
    default:
      variablesOf(e.a, found);
      variablesOf(e.b, found);
  }
  return found;
}

export type Compiled =
  | { ok: true; tree: Expr; canonical: string; variables: readonly string[]; evaluate: Evaluator }
  | { ok: false; error: FormulaError };

const compiledFormulas = new Map<string, Compiled>();

/** Parses a formula with the allowed variables of its table. The result is stored: repeated queries reuse the analysis. */
export function compileFormula(text: string, allowed: readonly string[]): Compiled {
  const key = `${allowed.join('\u0001')}\u0000${text}`;
  let result = compiledFormulas.get(key);
  if (!result) {
    try {
      const tree = parse(text, allowed);
      result = { ok: true, tree, canonical: print(tree), variables: [...variablesOf(tree)], evaluate: evaluatorOf(tree) };
    } catch (e) {
      if (!(e instanceof ParseFailure)) throw e;
      result = { ok: false, error: e.error };
    }
    compiledFormulas.set(key, result);
  }
  return result;
}

// --- Specialisation: replacing variables by numbers ---

/** A number as formula text, with scientific notation if JavaScript uses it (`1e-7`); null if it is not finite. */
function numberText(v: number): string | null {
  return Number.isFinite(v) ? String(Math.abs(v)) : null;
}

/** A number as a tree node: negatives in parentheses, so that they can be put anywhere. */
function constant(v: number): Expr | null {
  const text = numberText(v);
  if (text === null) return null;
  const num: Expr = { type: 'num', text };
  return v < 0 ? { type: 'parenthesis', a: { type: 'minus', a: num } } : num;
}

/** The tree with those variables replaced by their values. Implicit multiplication becomes explicit, because a number stuck to another would not be read. */
function substitute(e: Expr, values: Variables): Expr {
  switch (e.type) {
    case 'num':
      return e;
    case 'variable': {
      const value = values[e.name];
      return (value === undefined ? null : constant(value)) ?? e;
    }
    case 'minus':
    case 'parenthesis':
      return { ...e, a: substitute(e.a, values) };
    case 'function_':
      return { ...e, args: e.args.map((a) => substitute(a, values)) };
    case 'implicit':
      return { type: 'product', a: substitute(e.a, values), b: substitute(e.b, values) };
    default:
      return { ...e, a: substitute(e.a, values), b: substitute(e.b, values) };
  }
}

/** Computes the subtrees without variables, from the leaves to the root; the order of the operations is the same, so the final result does not change by a single bit. */
function collapse(e: Expr): Expr {
  let fresh: Expr;
  switch (e.type) {
    case 'num':
    case 'variable':
      return e;
    case 'minus':
    case 'parenthesis':
      fresh = { ...e, a: collapse(e.a) };
      break;
    case 'function_':
      fresh = { ...e, args: e.args.map(collapse) };
      break;
    default:
      fresh = { ...e, a: collapse(e.a), b: collapse(e.b) };
  }
  if (variablesOf(fresh).size > 0) return fresh;
  return constant(evaluatorOf(fresh)({})) ?? fresh;
}

/**
 * The formula with some variables already replaced by their values and whatever remains constant already computed, to leave it as a function of the
 * rest: `3.75/R+16.25*kh/R` with kh = 0.5 is `3.75/R+8.125/R`. It gives a number if no variable remains, and otherwise the formula in canonical form
 * (implicit multiplication comes out explicit). A number is returned as is, and a formula that cannot be read or a variable without a value are left
 * as they were. Evaluating the resulting formula gives exactly the same as evaluating the original with all the variables: there is no rounding, only
 * the operations between constants are brought forward, in the same order.
 */
export function specializeFormula(value: Value, allowed: readonly string[], substitutions: Variables): Value {
  if (typeof value === 'number') return value;
  const compiled = compileFormula(value, allowed);
  if (!compiled.ok) return value;
  const tree = collapse(substitute(compiled.tree, substitutions));
  return variablesOf(tree).size === 0 ? evaluatorOf(tree)({}) : print(tree);
}

/**
 * Evaluators of formulas in canonical form, by their text. It is the fast path of `evaluateValue`: a hit costs one lookup by text, without building
 * the key of `compiledFormulas` (which forces sorting the variables on every call). Only formulas that are already in canonical form enter, with the exact
 * variable names: the evaluator reads each variable by its name and works with any `values` that has it, and does not depend on which other
 * variables were declared when compiling.
 */
const evaluators = new Map<string, Evaluator>();

/**
 * Numeric value of a library value with the values of the variables. Stored formulas are already in canonical form, with the exact variable names.
 * NaN if the formula is not valid or uses a variable without a value; it can give ±Infinity (1/V with V = 0).
 *
 * The caller does not have to compile or store anything: the function remembers each formula and repeated calls with other values only pay for the
 * lookup. A formula that is not in canonical form (`v` instead of `V`, spaces, decimal comma) or that is not valid is resolved without that fast
 * path.
 */
export function evaluateValue(value: Value, values: Variables): number {
  if (typeof value === 'number') return value;
  const fast = evaluators.get(value);
  if (fast) return fast(values);
  const compiled = compileFormula(value, Object.keys(values).sort());
  if (!compiled.ok) return Number.NaN;
  if (compiled.canonical === value) evaluators.set(value, compiled.evaluate);
  return compiled.evaluate(values);
}

export type ValueReading = { ok: true; value: Value | null } | { ok: false; error: FormulaError };

/**
 * What the user writes in a value cell: empty (no value), a number or a formula in the allowed variables. A number written as a number is stored as a
 * number; a formula, in canonical form.
 */
export function readValue(text: string, allowed: readonly string[]): ValueReading {
  const num = readNumber(text);
  if (num !== 'invalid') return { ok: true, value: num };
  const compiled = compileFormula(text, allowed);
  return compiled.ok ? { ok: true, value: compiled.canonical } : { ok: false, error: compiled.error };
}

/** How a stored formula is shown for editing: with a decimal comma, like the rest of the numbers. */
export function formulaText(formula: string): string {
  return formula.replace(/\./g, ',');
}
