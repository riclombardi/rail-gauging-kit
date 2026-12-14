// Platform to see the interface in a browser, without the desktop application: it is useful for developing and testing it, also in the published
// preview. It does not open or save files, nor can it prevent the tab from closing. Questions are asked with a window of the page itself, because
// where the preview is published the browser dialog boxes do not work.
import type { Plataforma } from './plataforma';

/**
 * Texts of the question buttons; they are supplied by the interface, which has the translations. They are requested in each question, because the
 * language may change while the application is open.
 */
export interface TextosNavegador {
  si: string;
  no: string;
}

function preguntarEnPagina(texto: string, botones: TextosNavegador): Promise<boolean> {
  return new Promise((resolve) => {
    const dialogo = document.createElement('dialog');
    dialogo.className = 'pregunta';
    const parrafo = document.createElement('p');
    parrafo.textContent = texto;
    const fila = document.createElement('div');
    fila.className = 'botones';
    const crear = (etiqueta: string, respuesta: boolean, principal: boolean) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = etiqueta;
      if (principal) b.className = 'principal';
      b.addEventListener('click', () => dialogo.close(respuesta ? 'si' : 'no'));
      return b;
    };
    fila.append(crear(botones.no, false, false), crear(botones.si, true, true));
    dialogo.append(parrafo, fila);
    dialogo.addEventListener('close', () => {
      resolve(dialogo.returnValue === 'si');
      dialogo.remove();
    });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

export function plataformaNavegador(botones: () => TextosNavegador): Plataforma {
  const sinFicheros = () => Promise.reject({ codigo: 'sin_ficheros', detalle: '' });
  return {
    elegirParaAbrir: () => sinFicheros(),
    elegirParaGuardar: () => sinFicheros(),
    leer: () => sinFicheros(),
    escribir: () => sinFicheros(),
    preguntar: (texto) => preguntarEnPagina(texto, botones()),
    temaVentana() {},
    alCerrar() {},
  };
}
