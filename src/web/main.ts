// Arranque de la interfaz. Dentro de la aplicación de escritorio usa la plataforma de Tauri; en un
// navegador, una plataforma sin ficheros que sirve para desarrollar y probar la interfaz.
import ejemploGalibos from '../../datos/coleccion-galibos.gauge.json';
import ejemplo from '../../datos/coleccion-standard.track.json';
import { leerColeccionGalibos } from '../core/galibos/fichero';
import type { ColeccionGalibos } from '../core/galibos/modelo';
import { resolverGalibo, type GaliboResuelto } from '../core/galibos/resuelto';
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
import { esModo, type Modo } from './modo';
import { leerOpcionesProyectoNuevo, serializarOpcionesProyectoNuevo, type OpcionesProyectoNuevo } from '../core/infraestructura/opcionesProyectoNuevo';
import { aplicarTema, esTema, temaDeVentana, type Tema } from './tema';

const lectura = leerColeccion(JSON.stringify(ejemplo));
if (!lectura.ok) throw new Error(`La colección de ejemplo no es válida: ${JSON.stringify(lectura.errores)}`);

const lecturaGalibos = leerColeccionGalibos(JSON.stringify(ejemploGalibos));
if (!lecturaGalibos.ok) throw new Error(`La colección de gálibos de ejemplo no es válida: ${JSON.stringify(lecturaGalibos.errores)}`);

const raiz = document.getElementById('app');
if (!raiz) throw new Error('Falta el elemento #app');

// El idioma y el tema elegidos en la configuración se guardan en el almacenamiento de la ventana, que puede
// no estar disponible: entonces se usan los de partida (español y el tema del sistema).
const CLAVE_IDIOMA = 'rail-gauging-kit.idioma';
const CLAVE_TEMA = 'rail-gauging-kit.tema';
const CLAVE_MODO = 'rail-gauging-kit.modo';
const CLAVE_PROYECTO_NUEVO = 'rail-gauging-kit.proyectoNuevo';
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
const modoGuardado = leerGuardado(CLAVE_MODO);
// Sin elección guardada, el modo normal: las bibliotecas en solo lectura.
let modo: Modo = modoGuardado && esModo(modoGuardado) ? modoGuardado : 'normal';
const modoVigente = () => modo;

const plataforma = enTauri() ? plataformaTauri() : plataformaNavegador(() => ({ si: t('preguntas.si'), no: t('preguntas.no') }));
const estadoEditor = estadoInicialEditor(lectura.coleccion);
const estadoGalibos = estadoInicialGalibos(lecturaGalibos.coleccion);

// El gálibo de infraestructura toma las bibliotecas tal como están en memoria en sus editores, con los cambios sin guardar. Los gálibos se
// resuelven una vez por cada versión de la colección (las ediciones devuelven colecciones nuevas, y la identidad dice cuándo cambió).
let galibosResueltos: { coleccion: ColeccionGalibos; resueltos: readonly GaliboResuelto[] } | null = null;
const fuentesInfraestructura: FuentesInfraestructura = {
  galibos: () => {
    const coleccion = estadoGalibos.historial.valor;
    if (galibosResueltos?.coleccion !== coleccion) galibosResueltos = { coleccion, resueltos: coleccion.galibos.flatMap((_, i) => resolverGalibo(coleccion, i) ?? []) };
    return galibosResueltos.resueltos;
  },
  gruposVia: () => estadoEditor.historial.valor.grupos.map((g) => g.nombre),
  grupo: (nombre) => estadoEditor.historial.valor.grupos.find((g) => g.nombre === nombre),
};
// las opciones con las que empieza un proyecto nuevo, de la configuración
let opcionesProyectoNuevo: OpcionesProyectoNuevo = leerOpcionesProyectoNuevo(leerGuardado(CLAVE_PROYECTO_NUEVO));
const estadoInfraestructura = estadoInicialInfraestructura(fuentesInfraestructura.galibos(), fuentesInfraestructura.gruposVia(), opcionesProyectoNuevo);

function cambiarTema(nuevo: Tema): void {
  tema = nuevo;
  aplicarTema(tema);
  plataforma.temaVentana(temaDeVentana(tema));
}
cambiarTema(tema);

const aplicacion: Aplicacion = new Aplicacion(raiz, plataforma, [
  { id: 'infraestructura', texto: 'secciones.infraestructura', icono: iconoInfraestructura, separadorDespues: true, crear: (c) => new EditorInfraestructura(c, plataforma, estadoInfraestructura, fuentesInfraestructura) },
  { id: 'parametrosVia', texto: 'secciones.parametrosVia', icono: iconoParametrosVia, crear: (c) => new EditorParametrosVia(c, plataforma, estadoEditor, modoVigente) },
  { id: 'galibos', texto: 'secciones.galibos', icono: iconoGalibos, crear: (c) => new EditorGalibos(c, plataforma, estadoGalibos, modoVigente) },
  { id: 'configuracion', texto: 'secciones.configuracion', icono: iconoConfiguracion, crear: (c) => new SeccionConfiguracion(c, {
    alCambiarIdioma: (i) => aplicacion.cambiarIdioma(i),
    tema: () => tema,
    modo: modoVigente,
    opcionesProyectoNuevo: () => opcionesProyectoNuevo,
    alCambiarOpcionesProyectoNuevo: (o) => {
      opcionesProyectoNuevo = o;
      guardar(CLAVE_PROYECTO_NUEVO, serializarOpcionesProyectoNuevo(o));
    },
    gruposVia: () => fuentesInfraestructura.gruposVia(),
    alCambiarModo: (x) => {
      modo = x;
      guardar(CLAVE_MODO, x);
    },
    alCambiarTema: (x) => {
      guardar(CLAVE_TEMA, x);
      cambiarTema(x);
    },
  }) },
], (i: Idioma) => guardar(CLAVE_IDIOMA, i));
aplicacion.montar();
