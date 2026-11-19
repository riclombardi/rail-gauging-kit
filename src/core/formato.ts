// Lectura y presentación de números. Se leen con coma o punto decimal; se presentan con el separador del
// idioma (coma por defecto). El redondeo es solo de presentación.

export type Lectura = number | null | 'invalido';

const NUMERO = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;

/** Lee un número escrito con coma o punto decimal. Vacío da null. */
export function leerNumero(texto: string): Lectura {
  const limpio = texto.trim();
  if (limpio === '') return null;
  if (!NUMERO.test(limpio)) return 'invalido';
  return Number(limpio.replace(',', '.'));
}

/** Número redondeado para mostrar, con el separador decimal dado. */
export function formatearNumero(valor: number | null, decimales = 3, separador = ','): string {
  if (valor === null || !Number.isFinite(valor)) return '';
  const texto = valor.toFixed(decimales);
  return (texto.startsWith('-') && Number(texto) === 0 ? texto.slice(1) : texto).replace('.', separador);
}

/** Número con toda su precisión, para un campo editable o un fichero exportado. */
export function numeroCompleto(valor: number | null, separador = ','): string {
  return valor === null ? '' : String(valor).replace('.', separador);
}
