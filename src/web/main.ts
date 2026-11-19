// Arranque de la interfaz. Dentro de la aplicación de escritorio usa la plataforma de Tauri; en un
// navegador, una plataforma sin ficheros que sirve para desarrollar y probar la interfaz.
import ejemplo from '../../datos/coleccion-standard.json';
import { leerColeccion } from '../core/parametrosVia/fichero';
import { plataformaNavegador } from '../plataforma/navegador';
import { enTauri, plataformaTauri } from '../plataforma/tauri';
import './estilos.css';
import { establecerIdioma, esIdioma, t } from './i18n/i18n';
import { EditorParametrosVia } from './parametrosVia/editor';

const lectura = leerColeccion(JSON.stringify(ejemplo));
if (!lectura.ok) throw new Error(`La colección de ejemplo no es válida: ${JSON.stringify(lectura.errores)}`);

const raiz = document.getElementById('app');
if (!raiz) throw new Error('Falta el elemento #app');

// Idioma elegido en el selector de la barra (provisional, hasta la sección de configuración). Se guarda
// en el almacenamiento del navegador, que puede no estar disponible: entonces se usa el de partida.
const CLAVE_IDIOMA = 'free-rail-gauging.idioma';
try {
  const guardado = localStorage.getItem(CLAVE_IDIOMA);
  if (guardado && esIdioma(guardado)) establecerIdioma(guardado);
} catch {
  /* sin almacenamiento: idioma de partida */
}
function cambiarIdioma(idioma: string): void {
  try {
    localStorage.setItem(CLAVE_IDIOMA, idioma);
  } catch {
    /* sin almacenamiento: el cambio dura hasta recargar */
  }
  if (esIdioma(idioma)) establecerIdioma(idioma);
  location.reload();
}

const plataforma = enTauri() ? plataformaTauri() : plataformaNavegador({ si: t('preguntas.si'), no: t('preguntas.no') });
new EditorParametrosVia(raiz, plataforma, lectura.coleccion, cambiarIdioma).montar();
