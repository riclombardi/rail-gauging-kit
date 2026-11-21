// Arranque de la interfaz. Dentro de la aplicación de escritorio usa la plataforma de Tauri; en un
// navegador, una plataforma sin ficheros que sirve para desarrollar y probar la interfaz.
import ejemploGalibos from '../../datos/coleccion-galibos.gauge.json';
import ejemplo from '../../datos/coleccion-standard.track.json';
import { leerColeccionGalibos, serializarColeccionGalibos } from '../core/galibos/fichero';
import { leerColeccion } from '../core/parametrosVia/fichero';
import { plataformaNavegador } from '../plataforma/navegador';
import { enTauri, plataformaTauri } from '../plataforma/tauri';
import { Aplicacion } from './aplicacion';
import { SeccionConfiguracion } from './configuracion/configuracion';
import './estilos.css';
import { establecerIdioma, esIdioma, t, type Idioma } from './i18n/i18n';
import { EditorGalibos, estadoInicialGalibos } from './galibos/editor';
import { EditorInfraestructura, estadoInicialInfraestructura, type FuentesInfraestructura } from './infraestructura/editor';
import { EditorParametrosVia, estadoInicialEditor } from './parametrosVia/editor';
import { iconoConfiguracion, iconoGalibos, iconoInfraestructura, iconoParametrosVia } from './secciones/iconos';
import { aplicarTema, esTema, temaDeVentana, type Tema } from './tema';

const lectura = leerColeccion(JSON.stringify(ejemplo));
if (!lectura.ok) throw new Error(`La colección de ejemplo no es válida: ${JSON.stringify(lectura.errores)}`);

const lecturaGalibos = leerColeccionGalibos(JSON.stringify(ejemploGalibos));
if (!lecturaGalibos.ok) throw new Error(`La colección de gálibos de ejemplo no es válida: ${JSON.stringify(lecturaGalibos.errores)}`);

const raiz = document.getElementById('app');
if (!raiz) throw new Error('Falta el elemento #app');

// El idioma y el tema elegidos en la configuración se guardan en el almacenamiento de la ventana, que puede
// no estar disponible: entonces se usan los de partida (español y el tema del sistema).
const CLAVE_IDIOMA = 'free-rail-gauging.idioma';
const CLAVE_TEMA = 'free-rail-gauging.tema';
function leerGuardado(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function guardar(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: el cambio dura hasta cerrar */
  }
}
const idiomaGuardado = leerGuardado(CLAVE_IDIOMA);
if (idiomaGuardado && esIdioma(idiomaGuardado)) establecerIdioma(idiomaGuardado);
const temaGuardado = leerGuardado(CLAVE_TEMA);
let tema: Tema = temaGuardado && esTema(temaGuardado) ? temaGuardado : 'sistema';

const plataforma = enTauri() ? plataformaTauri() : plataformaNavegador(() => ({ si: t('preguntas.si'), no: t('preguntas.no') }));
const estadoEditor = estadoInicialEditor(lectura.coleccion);
const estadoGalibos = estadoInicialGalibos(lecturaGalibos.coleccion);

// El gálibo de infraestructura toma las bibliotecas en su última versión guardada (la colección abierta o guardada por última vez en
// su editor), no los cambios que aún no se han guardado.
let galibosGuardados = { texto: estadoGalibos.guardada, coleccion: lecturaGalibos.coleccion };
let gruposGuardados = { texto: estadoEditor.guardada, grupos: lectura.coleccion.grupos.map((g) => g.nombre) };
const fuentesInfraestructura: FuentesInfraestructura = {
  galibosGuardados: () => {
    if (galibosGuardados.texto !== estadoGalibos.guardada) {
      const leida = leerColeccionGalibos(estadoGalibos.guardada);
      if (leida.ok) galibosGuardados = { texto: estadoGalibos.guardada, coleccion: leida.coleccion };
    }
    return galibosGuardados.coleccion;
  },
  gruposViaGuardados: () => {
    if (gruposGuardados.texto !== estadoEditor.guardada) {
      const leida = leerColeccion(estadoEditor.guardada);
      if (leida.ok) gruposGuardados = { texto: estadoEditor.guardada, grupos: leida.coleccion.grupos.map((g) => g.nombre) };
    }
    return gruposGuardados.grupos;
  },
  galibosConCambiosSinGuardar: () => serializarColeccionGalibos(estadoGalibos.historial.valor) !== estadoGalibos.guardada,
};
const estadoInfraestructura = estadoInicialInfraestructura(lecturaGalibos.coleccion, gruposGuardados.grupos);

function cambiarTema(nuevo: Tema): void {
  tema = nuevo;
  aplicarTema(tema);
  plataforma.temaVentana(temaDeVentana(tema));
}
cambiarTema(tema);

const aplicacion: Aplicacion = new Aplicacion(raiz, plataforma, [
  { id: 'infraestructura', texto: 'secciones.infraestructura', icono: iconoInfraestructura, separadorDespues: true, crear: (c) => new EditorInfraestructura(c, plataforma, estadoInfraestructura, fuentesInfraestructura) },
  { id: 'parametrosVia', texto: 'secciones.parametrosVia', icono: iconoParametrosVia, crear: (c) => new EditorParametrosVia(c, plataforma, estadoEditor) },
  { id: 'galibos', texto: 'secciones.galibos', icono: iconoGalibos, crear: (c) => new EditorGalibos(c, plataforma, estadoGalibos) },
  { id: 'configuracion', texto: 'secciones.configuracion', icono: iconoConfiguracion, crear: (c) => new SeccionConfiguracion(c, {
    alCambiarIdioma: (i) => aplicacion.cambiarIdioma(i),
    tema: () => tema,
    alCambiarTema: (x) => {
      guardar(CLAVE_TEMA, x);
      cambiarTema(x);
    },
  }) },
], (i: Idioma) => guardar(CLAVE_IDIOMA, i));
aplicacion.montar();
