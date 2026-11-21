// Fórmulas de las bibliotecas: expresiones algebraicas en las variables que declara cada tabla.
// Admiten números (con coma o punto decimal), variables, las cuatro operaciones, la potencia ^, el menos
// unario, paréntesis y las funciones sqrt, abs, min y max, con los argumentos separados por ';' (la coma
// es el separador decimal). La multiplicación puede omitirse delante de una variable, de una función o
// de un paréntesis (2V, 2(V+1), (V+1)V, R h), con la misma prioridad que *. Analizador propio, sin eval.
// Adaptado del procesador de fórmulas en V de alineaciones-planta.
import { leerNumero } from './formato';

/** Un valor de biblioteca: un número, o una fórmula en forma canónica (ver `canonica` en Compilada). */
export type Valor = number | string;

/** Valores de las variables con los que se evalúa una fórmula. */
export type Variables = Readonly<Record<string, number>>;

/**
 * Por qué no se puede leer una fórmula. Son códigos y no textos: los traduce la interfaz.
 * `detalle` es el carácter, la variable o la función de la que se trata.
 */
export type ErrorFormula =
  | { codigo: 'fin_inesperado' }
  | { codigo: 'parentesis_sin_cerrar' }
  | { codigo: 'caracter_no_valido'; detalle: string }
  | { codigo: 'variable_desconocida'; detalle: string; permitidas: readonly string[] }
  | { codigo: 'variable_ambigua'; detalle: string; candidatas: readonly string[] }
  | { codigo: 'argumentos_funcion'; detalle: string; esperados: string };

type Binario = 'suma' | 'resta' | 'producto' | 'implicito' | 'cociente' | 'potencia';

/** Árbol de una fórmula: de él salen la función que la evalúa, su forma canónica y su dibujo. Los paréntesis escritos se conservan. */
export type Expr =
  | { tipo: 'numero'; texto: string }
  | { tipo: 'variable'; nombre: string }
  | { tipo: 'menos'; a: Expr }
  | { tipo: 'parentesis'; a: Expr }
  | { tipo: 'funcion'; nombre: NombreFuncion; args: Expr[] }
  | { tipo: Binario; a: Expr; b: Expr };

type Evaluador = (valores: Variables) => number;

interface Funcion {
  /** Número de argumentos: exacto, o mínimo si `variadica`. */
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
const NUMERO = /^(\d+([.,]\d*)?|[.,]\d+)/;

function esFuncion(nombre: string): nombre is NombreFuncion {
  return Object.hasOwn(FUNCIONES, nombre);
}

/**
 * Nombre de la variable a la que se refiere un identificador: el mismo si existe; si no, la única
 * que coincide sin distinguir mayúsculas (así `v` es `V` cuando no hay otra `v`).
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

  /** El menos unario va por debajo de la potencia: -V^2 es -(V^2). */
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

  /** Asociativa por la derecha (2^3^2 es 2^9) y con exponente con signo (2^-1). */
  function potencia(): Expr {
    const base = primario();
    if (mirar() !== '^') return base;
    i++;
    return { tipo: 'potencia', a: base, b: unario() };
  }

  function argumentos(): Expr[] {
    i++; // el paréntesis de apertura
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

/** Si lo último que se escribe de una expresión es un identificador, otro pegado detrás se fundiría con él. */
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

/** Forma canónica de un árbol: punto decimal, sin espacios salvo entre dos identificadores multiplicados (R h). */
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

/** Variables que aparecen en un árbol, sin repetir, en el orden en que aparecen. */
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

/**
 * Analiza una fórmula con las variables permitidas de su tabla. El resultado se guarda: las consultas
 * repetidas reutilizan el análisis.
 */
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

// --- Especialización: sustituir variables por números ---

/**
 * Un número como texto de una fórmula: sus cifras más cortas que al leerlas dan exactamente ese número (las que escribe JavaScript, hasta
 * 17 significativas), sin recortar ninguna, y sin notación científica, que el analizador no lee: `1.16e-9` se escribe `0.00000000116`.
 * null si el número no es finito.
 */
function textoDeNumero(v: number): string | null {
  if (!Number.isFinite(v)) return null;
  const texto = String(Math.abs(v));
  const cientifica = /^(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(texto);
  if (!cientifica) return texto;
  const [, entera = '', decimales = '', exponente = '0'] = cientifica;
  const cifras = entera + decimales;
  const coma = entera.length + Number(exponente); // dónde cae la coma decimal respecto al principio de las cifras
  if (coma <= 0) return `0.${'0'.repeat(-coma)}${cifras}`;
  return coma >= cifras.length ? cifras + '0'.repeat(coma - cifras.length) : `${cifras.slice(0, coma)}.${cifras.slice(coma)}`;
}

/** Un número como nodo del árbol: los negativos, entre paréntesis, para poder ponerlos en cualquier sitio. */
function constante(v: number): Expr | null {
  const texto = textoDeNumero(v);
  if (texto === null) return null;
  const numero: Expr = { tipo: 'numero', texto };
  return v < 0 ? { tipo: 'parentesis', a: { tipo: 'menos', a: numero } } : numero;
}

/** El árbol con esas variables sustituidas por sus valores. La multiplicación implícita pasa a explícita, porque un número pegado a otro no se leería. */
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

/** El valor de un nodo que es un número escrito, y null si es cualquier otra cosa (un número negativo es un menos con un número, y no cuenta). */
const valorEscrito = (e: Expr): number | null => (e.tipo === 'numero' ? Number(e.texto) : null);

/** Lo que no necesita paréntesis alrededor ni para ponerle un menos delante: un número, una variable, una función o algo ya entre paréntesis. */
const esAtomo = (e: Expr): boolean => e.tipo === 'numero' || e.tipo === 'variable' || e.tipo === 'funcion' || e.tipo === 'parentesis';

/** Una expresión precedida de un menos: entre paréntesis si hace falta, para que el menos no la parta. */
const negativo = (e: Expr): Expr => ({ tipo: 'menos', a: esAtomo(e) ? e : { tipo: 'parentesis', a: e } });

/**
 * Quita de un nodo, cuyos hijos ya están simplificados, lo que no hace nada: sumar o restar 0, multiplicar o dividir por 1, un menos
 * doble y los paréntesis alrededor de un solo elemento; y lo que da 0, un 0 multiplicando o dividido por algo. Los paréntesis que
 * deciden el orden de las operaciones se conservan, porque sumar en otro orden cambia los últimos decimales.
 *
 * Todo es exacto con valores finitos. Reducir a 0 `0*x` y `0/x` solo difiere si `x` es infinito o NaN (la original da NaN) o si `x` es 0
 * en el divisor: con un radio 0 o inválido, que el proyecto no admite, o con un radio infinito (una recta) si lo que se multiplica por 0
 * crece con el radio. Las fórmulas de las reglas llevan el radio en divisores y no lo cumplen (`kh*(0.105-10/R)` vale 0 en una recta).
 */
function simplificarNodo(e: Expr): Expr {
  switch (e.tipo) {
    case 'menos':
      if (e.a.tipo === 'menos') return e.a.a;
      return e.a.tipo === 'parentesis' && e.a.a.tipo === 'menos' ? e.a.a.a : e;
    case 'parentesis':
      return esAtomo(e.a) ? e.a : e;
    case 'suma':
      if (valorEscrito(e.b) === 0) return e.a;
      return valorEscrito(e.a) === 0 ? e.b : e;
    case 'resta':
      if (valorEscrito(e.b) === 0) return e.a;
      return valorEscrito(e.a) === 0 ? negativo(e.b) : e;
    case 'producto':
    case 'implicito':
      if (valorEscrito(e.a) === 0 || valorEscrito(e.b) === 0) return { tipo: 'numero', texto: '0' };
      if (valorEscrito(e.a) === 1) return e.b;
      return valorEscrito(e.b) === 1 ? e.a : e;
    case 'cociente':
      if (valorEscrito(e.a) === 0) return { tipo: 'numero', texto: '0' };
      return valorEscrito(e.b) === 1 ? e.a : e;
    default:
      return e;
  }
}

/** Calcula los subárboles sin variables y quita lo que no hace nada (`simplificarNodo`), de las hojas a la raíz; las operaciones que quedan van en el mismo orden. */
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
  if (variablesDe(nuevo).size > 0) return simplificarNodo(nuevo);
  return constante(evaluadorDe(nuevo)({})) ?? nuevo;
}

/**
 * La fórmula con unas variables ya sustituidas por sus valores, lo que queda constante ya calculado y lo que no hace nada ya quitado
 * (`simplificarNodo`), para dejarla en función de las demás: `3.75/R+16.25*kh/R` con kh = 0.5 es `3.75/R+8.125/R`, y con kh = 0,
 * `3.75/R`. Da un número si no queda ninguna variable, y si no la fórmula en forma canónica (la multiplicación implícita sale explícita).
 * Un número se devuelve tal cual, y una fórmula que no se lee, una variable sin valor o un valor que no es finito se dejan como estaban. Evaluar la fórmula
 * resultante da exactamente lo mismo que evaluar la original con todas las variables (con valores finitos, y con el radio infinito de una
 * recta en las fórmulas de las reglas; los límites, en `simplificarNodo`): no hay redondeos, solo se adelantan las operaciones entre
 * constantes y se quitan las que no cambian nada, y las que quedan van en el mismo orden.
 */
export function especializarFormula(valor: Valor, permitidas: readonly string[], sustituciones: Variables): Valor {
  if (typeof valor === 'number') return valor;
  const compilada = compilarFormula(valor, permitidas);
  if (!compilada.ok) return valor;
  const arbol = plegar(sustituir(compilada.arbol, sustituciones));
  const raiz = arbol.tipo === 'parentesis' ? arbol.a : arbol;
  return variablesDe(raiz).size === 0 ? evaluadorDe(raiz)({}) : imprimir(raiz);
}

/**
 * Evaluadores de las fórmulas en forma canónica, por su texto. Es la vía rápida de `evaluarValor`: un
 * acierto cuesta una búsqueda por texto, sin construir la clave de `compiladas` (que obliga a ordenar
 * las variables en cada llamada). Solo entran fórmulas que ya están en forma canónica, con los nombres
 * exactos de las variables: el evaluador lee cada variable por su nombre y vale con cualquier
 * `valores` que la tenga, y no depende de qué otras variables se declararon al compilar.
 */
const evaluadores = new Map<string, Evaluador>();

/**
 * Valor numérico de un valor de biblioteca con los valores de las variables. Las fórmulas guardadas ya
 * están en forma canónica, con los nombres exactos de las variables. NaN si la fórmula no es válida o
 * usa una variable sin valor; puede dar ±Infinity (1/V con V = 0).
 *
 * Quien llama no tiene que compilar ni guardar nada: la función recuerda cada fórmula y las llamadas
 * repetidas con otros valores solo pagan la búsqueda. Una fórmula que no está en forma canónica
 * (`v` por `V`, espacios, coma decimal) o que no es válida se resuelve sin esa vía rápida.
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
 * Lo que el usuario escribe en una celda de valor: vacío (sin valor), un número o una fórmula en las
 * variables permitidas. Un número escrito como número se guarda como número; una fórmula, en forma canónica.
 */
export function leerValor(texto: string, permitidas: readonly string[]): LecturaValor {
  const numero = leerNumero(texto);
  if (numero !== 'invalido') return { ok: true, valor: numero };
  const compilada = compilarFormula(texto, permitidas);
  return compilada.ok ? { ok: true, valor: compilada.canonica } : { ok: false, error: compilada.error };
}

/** Cómo se enseña una fórmula guardada para editarla: con coma decimal, como el resto de números. */
export function textoDeFormula(formula: string): string {
  return formula.replace(/\./g, ',');
}
