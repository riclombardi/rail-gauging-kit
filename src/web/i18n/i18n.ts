// Textos de la interfaz. Todos están en los ficheros de traducción (de momento es.json); el código solo
// usa claves. `t('barra.guardar')`, o con datos: `t('fichero.guardadoEn', { ruta })`.
import es from './es.json';

type Arbol = { [clave: string]: string | Arbol };

const textos: Arbol = es;

/** Texto de una clave, con {nombre} sustituido por los datos. Si la clave no existe, se devuelve la propia clave. */
export function t(clave: string, datos: Readonly<Record<string, string | number>> = {}): string {
  let nodo: string | Arbol | undefined = textos;
  for (const parte of clave.split('.')) nodo = typeof nodo === 'object' ? nodo[parte] : undefined;
  if (typeof nodo !== 'string') return clave;
  return nodo.replace(/\{(\w+)\}/g, (_, nombre: string) => String(datos[nombre] ?? `{${nombre}}`));
}

/** ¿Hay texto para esta clave? Para los códigos que pueden no tener traducción. */
export function hayTexto(clave: string): boolean {
  return t(clave) !== clave;
}
