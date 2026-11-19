// Arranque de la interfaz. Dentro de la aplicación de escritorio usa la plataforma de Tauri; en un
// navegador, una plataforma sin ficheros que sirve para desarrollar y probar la interfaz.
import ejemplo from '../../datos/coleccion-standard.json';
import { leerColeccion } from '../core/parametrosVia/fichero';
import { plataformaNavegador } from '../plataforma/navegador';
import { enTauri, plataformaTauri } from '../plataforma/tauri';
import { Aplicacion } from './aplicacion';
import { SeccionConfiguracion } from './configuracion/configuracion';
import './estilos.css';
import { establecerIdioma, esIdioma, t, type Idioma } from './i18n/i18n';
import { EditorParametrosVia, estadoInicialEditor } from './parametrosVia/editor';
import { iconoConfiguracion, iconoParametrosVia } from './secciones/iconos';

const lectura = leerColeccion(JSON.stringify(ejemplo));
if (!lectura.ok) throw new Error(`La colección de ejemplo no es válida: ${JSON.stringify(lectura.errores)}`);

const raiz = document.getElementById('app');
if (!raiz) throw new Error('Falta el elemento #app');

// El idioma elegido en la configuración se guarda en el almacenamiento de la ventana, que puede no estar
// disponible: entonces se usa el de partida.
const CLAVE_IDIOMA = 'free-rail-gauging.idioma';
try {
  const guardado = localStorage.getItem(CLAVE_IDIOMA);
  if (guardado && esIdioma(guardado)) establecerIdioma(guardado);
} catch {
  /* sin almacenamiento: idioma de partida */
}
function guardarIdioma(idioma: Idioma): void {
  try {
    localStorage.setItem(CLAVE_IDIOMA, idioma);
  } catch {
    /* sin almacenamiento: el cambio dura hasta cerrar */
  }
}

const plataforma = enTauri() ? plataformaTauri() : plataformaNavegador(() => ({ si: t('preguntas.si'), no: t('preguntas.no') }));
const estadoEditor = estadoInicialEditor(lectura.coleccion);

const aplicacion: Aplicacion = new Aplicacion(raiz, plataforma, [
  { id: 'parametrosVia', texto: 'secciones.parametrosVia', icono: iconoParametrosVia, crear: (c) => new EditorParametrosVia(c, plataforma, estadoEditor) },
  { id: 'configuracion', texto: 'secciones.configuracion', icono: iconoConfiguracion, crear: (c) => new SeccionConfiguracion(c, (i) => aplicacion.cambiarIdioma(i)) },
], guardarIdioma);
aplicacion.montar();
