// Problemas de una colección de gálibos. Un gálibo sin problemas se puede dibujar y usar en los cálculos. Los
// problemas son códigos con su ubicación, y los traduce la interfaz.
import { PUNTOS_MINIMOS } from './edicion';
import { rompeOrden } from './orden';
import { enRango, rangoDe } from './rangos';
import { COORDENADAS, type ColeccionGalibos, type Coordenada, type Curva, type Galibo, type IdDato, type SalienteVertical } from './modelo';
import { problemasReglas } from './validacionReglas';

export type CodigoProblema =
  | 'sin_galibos'
  | 'galibo_sin_nombre'
  | 'galibo_repetido'
  | 'pocos_puntos'
  | 'valor_no_valido'
  | 'fuera_de_rango'
  | 'orden_h'
  | 'orden_b'
  | 'punto_repetido'
  | 'referencia_inexistente'
  | 'referencia_no_propia'
  | 'kh_sin_uso'
  | 'dato_no_valido'
  | 'dato_no_positivo'
  | 'formula_no_valida'
  | 's0_sin_kh'
  | 'kh_sin_limites'
  | 'kh_numero_de_valores'
  | 'kh_limite_no_valido'
  | 'kh_limite_no_creciente'
  | 'kh_valor_no_valido'
  | 'kh_no_aplicable'
  | 'kh_limite_fuera_de_rango'
  | 'salientes_alturas_sin_limites'
  | 'salientes_alturas_numero_de_tablas'
  | 'salientes_limite_altura_no_valido'
  | 'salientes_limite_altura_no_creciente'
  | 'salientes_limite_altura_fuera_de_rango'
  | 'salientes_sin_limites'
  | 'salientes_numero_de_filas'
  | 'salientes_limite_no_valido'
  | 'salientes_limite_no_creciente'
  | 'salientes_limite_fuera_de_rango'
  | 'saliente_no_valido'
  | 'saliente_sin_kh'
  | 'salientes_referencia_inexistente'
  | 'salientes_referencia_no_propia'
  | 'verticales_faltan'
  | 'verticales_no_aplicables'
  | 'verticales_referencia_inexistente'
  | 'verticales_referencia_no_propia'
  | 'saliente_vertical_no_valido'
  | 'saliente_vertical_sin_escribir'
  | 'saliente_vertical_no_aplicable';

export interface Ubicacion {
  /** Posición del gálibo en la colección; falta si el problema es de la colección entera. */
  galibo?: number;
  /** Posición del punto en el gálibo. */
  punto?: number;
  coordenada?: Coordenada;
  /** El dato básico de las reglas, si el problema es de uno. */
  dato?: IdDato;
  /** El límite entre horquillas de la tabla de k_h, si el problema es de uno. */
  limite?: number;
  /** La horquilla de la tabla de k_h, si el problema es de una. */
  horquilla?: number;
  /** La horquilla de altura de la tabla de salientes (0 es la de menor altura) a la que pertenece el problema; falta si la tabla no tiene horquillas de altura. */
  banda?: number;
  /** El límite entre horquillas de altura (h_CR) de la tabla de salientes, si el problema es de uno. */
  limiteAltura?: number;
  /** El límite entre horquillas de radio de la tabla de salientes, si el problema es de uno. */
  limiteRadio?: number;
  /** El saliente vertical, si el problema es de uno. */
  vertical?: SalienteVertical;
  /** La celda de la tabla de salientes, si el problema es de una: su fila (la horquilla de radio) y la curva. */
  saliente?: { fila: number; curva: Curva };
}

export interface Problema {
  codigo: CodigoProblema;
  donde: Ubicacion;
  /** El nombre del gálibo, el valor o el número del que se trata, si lo hay. */
  detalle?: string;
}

/** Problemas que el editor señala en la propia celda o fila de la tabla de puntos, y no repite en la lista. */
export const PROBLEMAS_EN_PUNTO: ReadonlySet<CodigoProblema> = new Set<CodigoProblema>(['valor_no_valido', 'fuera_de_rango', 'orden_h', 'orden_b', 'punto_repetido']);

function problemasPunto(g: Galibo, i: number): Problema[] {
  const problemas: Problema[] = [];
  g.puntos.forEach((p, k) => {
    const anterior = g.puntos[k - 1];
    for (const coordenada of COORDENADAS) {
      const valor = p[coordenada];
      if (!Number.isFinite(valor)) problemas.push({ codigo: 'valor_no_valido', donde: { galibo: i, punto: k, coordenada } });
      else if (!enRango(valor, rangoDe(g.tipo, coordenada))) problemas.push({ codigo: 'fuera_de_rango', donde: { galibo: i, punto: k, coordenada } });
      else if (anterior && rompeOrden(g.tipo, coordenada, anterior[coordenada], valor)) problemas.push({ codigo: coordenada === 'b' ? 'orden_b' : 'orden_h', donde: { galibo: i, punto: k, coordenada } });
    }
    if (anterior && anterior.b === p.b && anterior.h === p.h) problemas.push({ codigo: 'punto_repetido', donde: { galibo: i, punto: k } });
  });
  return problemas;
}

/** Problemas de las reglas que el editor señala en la propia celda de la tabla de datos, de k_h o de salientes. */
export const PROBLEMAS_EN_REGLAS: ReadonlySet<CodigoProblema> = new Set<CodigoProblema>([
  'dato_no_valido',
  'dato_no_positivo',
  'formula_no_valida',
  's0_sin_kh',
  'kh_limite_no_valido',
  'kh_limite_no_creciente',
  'kh_limite_fuera_de_rango',
  'kh_valor_no_valido',
  'salientes_limite_altura_no_valido',
  'salientes_limite_altura_no_creciente',
  'salientes_limite_altura_fuera_de_rango',
  'salientes_limite_no_valido',
  'salientes_limite_no_creciente',
  'salientes_limite_fuera_de_rango',
  'saliente_no_valido',
  'saliente_sin_kh',
  'saliente_vertical_no_valido',
  'saliente_vertical_sin_escribir',
]);

/** Problemas de un gálibo, que está en la posición `i` de su colección. */
export function problemasGalibo(g: Galibo, i: number): Problema[] {
  const pocos: Problema[] = g.puntos.length < PUNTOS_MINIMOS ? [{ codigo: 'pocos_puntos', donde: { galibo: i }, detalle: g.nombre }] : [];
  return [...pocos, ...problemasPunto(g, i)];
}

/** Problemas de la colección en sí (sin gálibos, nombres vacíos o repetidos) y los de cada gálibo. */
export function problemasColeccion(c: ColeccionGalibos): Problema[] {
  if (c.galibos.length === 0) return [{ codigo: 'sin_galibos', donde: {} }];
  const nombres = c.galibos.map((g) => g.nombre.trim());
  // Un nombre se repite si lo llevan dos gálibos del mismo tipo: puede haber un `GEE10` de partes altas y otro de partes bajas.
  const claves = c.galibos.map((g, i) => `${g.tipo}\u0000${nombres[i]}`);
  const repetidos = [...new Set(nombres.filter((n, i) => n !== '' && claves.indexOf(claves[i]!) !== i))];
  return [
    ...nombres.flatMap((n, i): Problema[] => (n === '' ? [{ codigo: 'galibo_sin_nombre', donde: { galibo: i }, detalle: String(i + 1) }] : [])),
    ...repetidos.map((n): Problema => ({ codigo: 'galibo_repetido', donde: {}, detalle: n })),
    ...c.galibos.flatMap(problemasGalibo),
    ...c.galibos.flatMap((_, i) => problemasReglas(c, i)),
  ];
}
