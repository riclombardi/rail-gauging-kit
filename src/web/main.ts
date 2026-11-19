// Arranque de la interfaz. Dentro de la aplicación de escritorio usa la plataforma de Tauri; en un
// navegador, una plataforma sin ficheros que sirve para desarrollar y probar la interfaz.
import ejemplo from '../../datos/coleccion-standard.json';
import { leerColeccion } from '../core/parametrosVia/fichero';
import { plataformaNavegador } from '../plataforma/navegador';
import { enTauri, plataformaTauri } from '../plataforma/tauri';
import './estilos.css';
import { t } from './i18n/i18n';
import { EditorParametrosVia } from './parametrosVia/editor';

const lectura = leerColeccion(JSON.stringify(ejemplo));
if (!lectura.ok) throw new Error(`La colección de ejemplo no es válida: ${JSON.stringify(lectura.errores)}`);

const raiz = document.getElementById('app');
if (!raiz) throw new Error('Falta el elemento #app');

const plataforma = enTauri() ? plataformaTauri() : plataformaNavegador({ si: t('preguntas.si'), no: t('preguntas.no') });
new EditorParametrosVia(raiz, plataforma, lectura.coleccion).montar();
