// Plataforma para ver la interfaz en un navegador, sin la aplicación de escritorio: sirve para
// desarrollarla y probarla. No abre ni guarda ficheros, y no puede impedir que se cierre la pestaña.
import type { Plataforma } from './plataforma';

export function plataformaNavegador(): Plataforma {
  const sinFicheros = () => Promise.reject({ codigo: 'sin_ficheros', detalle: '' });
  return {
    elegirParaAbrir: () => sinFicheros(),
    elegirParaGuardar: () => sinFicheros(),
    leer: () => sinFicheros(),
    escribir: () => sinFicheros(),
    preguntar: async (texto) => window.confirm(texto),
    alCerrar() {},
  };
}
