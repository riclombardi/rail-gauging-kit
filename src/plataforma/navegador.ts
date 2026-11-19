// Plataforma para ver la interfaz en un navegador, sin la aplicación de escritorio: sirve para
// desarrollarla y probarla, también en la vista previa publicada. No abre ni guarda ficheros, ni puede
// impedir que se cierre la pestaña. Las preguntas se hacen con una ventana de la propia página, porque
// donde se publica la vista previa no funcionan los cuadros de diálogo del navegador.
import type { Plataforma } from './plataforma';

/**
 * Textos de los botones de las preguntas; los pone la interfaz, que es quien tiene las traducciones. Se
 * piden en cada pregunta, porque el idioma puede cambiar mientras la aplicación está abierta.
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
