// Problems of a gauge collection. A gauge without problems can be drawn and used in calculations. Problems are codes with their location, and the
// interface translates them.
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
  /** Position of the gauge in the collection; missing if the problem is of the whole collection. */
  galibo?: number;
  /** Position of the point in the gauge. */
  punto?: number;
  coordenada?: Coordenada;
  /** The basic datum of the rules, if the problem is of one. */
  dato?: IdDato;
  /** The limit between brackets of the k_h table, if the problem is of one. */
  limite?: number;
  /** The bracket of the k_h table, if the problem is of one. */
  horquilla?: number;
  /** The height bracket of the projections table (0 is the lowest height) to which the problem belongs; missing if the table has no height brackets. */
  banda?: number;
  /** The limit between height (h_CR) brackets of the projections table, if the problem is of one. */
  limiteAltura?: number;
  /** The limit between radius brackets of the projections table, if the problem is of one. */
  limiteRadio?: number;
  /** The vertical projection, if the problem is of one. */
  vertical?: SalienteVertical;
  /** The cell of the projections table, if the problem is of one: its row (the radius bracket) and the curve. */
  saliente?: { fila: number; curva: Curva };
}

export interface Problema {
  codigo: CodigoProblema;
  donde: Ubicacion;
  /** The name of the gauge, the value or the number concerned, if any. */
  detalle?: string;
}

/** Problems that the editor flags on the cell or row of the points table itself, and does not repeat in the list. */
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

/** Problems of the rules that the editor flags on the cell of the data, k_h or projections table itself. */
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

/** Problems of a gauge, which is at position `i` of its collection. */
export function problemasGalibo(g: Galibo, i: number): Problema[] {
  const pocos: Problema[] = g.puntos.length < PUNTOS_MINIMOS ? [{ codigo: 'pocos_puntos', donde: { galibo: i }, detalle: g.nombre }] : [];
  return [...pocos, ...problemasPunto(g, i)];
}

/** Problems of the collection itself (no gauges, empty or repeated names) and those of each gauge. */
export function problemasColeccion(c: ColeccionGalibos): Problema[] {
  if (c.galibos.length === 0) return [{ codigo: 'sin_galibos', donde: {} }];
  const nombres = c.galibos.map((g) => g.nombre.trim());
  // A name is repeated if two gauges of the same type carry it: there can be an upper-parts `GEE10` and a lower-parts one.
  const claves = c.galibos.map((g, i) => `${g.tipo}\u0000${nombres[i]}`);
  const repetidos = [...new Set(nombres.filter((n, i) => n !== '' && claves.indexOf(claves[i]!) !== i))];
  return [
    ...nombres.flatMap((n, i): Problema[] => (n === '' ? [{ codigo: 'galibo_sin_nombre', donde: { galibo: i }, detalle: String(i + 1) }] : [])),
    ...repetidos.map((n): Problema => ({ codigo: 'galibo_repetido', donde: {}, detalle: n })),
    ...c.galibos.flatMap(problemasGalibo),
    ...c.galibos.flatMap((_, i) => problemasReglas(c, i)),
  ];
}
