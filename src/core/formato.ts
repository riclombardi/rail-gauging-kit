// Reading and presentation of numbers. They are read with a decimal comma or point; they are presented with the separator of the language (comma by
// default). Rounding is for presentation only.

export type Lectura = number | null | 'invalido';

const NUMERO = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;

/** Reads a number written with a decimal comma or point. Empty gives null. */
export function leerNumero(texto: string): Lectura {
  const limpio = texto.trim();
  if (limpio === '') return null;
  if (!NUMERO.test(limpio)) return 'invalido';
  return Number(limpio.replace(',', '.'));
}

/** Number rounded for display, with the given decimal separator. */
export function formatearNumero(valor: number | null, decimales = 3, separador = ','): string {
  if (valor === null || !Number.isFinite(valor)) return '';
  const texto = valor.toFixed(decimales);
  return (texto.startsWith('-') && Number(texto) === 0 ? texto.slice(1) : texto).replace('.', separador);
}

/** Decimal digits needed to write the number with its full precision. */
function decimalesDe(valor: number): number {
  const [mantisa = '', exponente] = String(valor).split('e');
  const enMantisa = mantisa.split('.')[1]?.length ?? 0;
  return exponente === undefined ? enMantisa : Math.max(0, enMantisa - Number(exponente));
}

/**
 * Number with its full precision and at least `minimo` decimals (0,02 with 3 is «0,020»), for an editable field: if the number has more decimals than
 * the minimum, none is lost.
 */
export function numeroConMinimoDecimales(valor: number | null, minimo: number, separador = ','): string {
  if (valor === null || !Number.isFinite(valor)) return '';
  return valor.toFixed(Math.max(minimo, decimalesDe(valor))).replace('.', separador);
}

/** Number with its full precision, for an editable field or an exported file. */
export function numeroCompleto(valor: number | null, separador = ','): string {
  return valor === null ? '' : String(valor).replace('.', separador);
}
