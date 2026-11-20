// Editor de una colección de gálibos de referencia (SPEC.md, sección 6). La colección tiene uno o varios
// gálibos, que se eligen, renombran, duplican y quitan con el desplegable; se edita el elegido. A la izquierda,
// su dibujo (que no se edita) y a la derecha la tabla de sus puntos: las coordenadas b y h se escriben, y el
// nombre del punto (P, PT) solo se muestra, porque lo dan las reglas de `reglas.ts`. Cada gesto
// llama a una edición del núcleo y se repinta todo, recuperando el foco del campo en el que se estaba.
import { formatearNumero, leerNumero, numeroCompleto, numeroConMinimoDecimales } from '../../core/formato';
import { Historial } from '../../core/historial';
import {
  anadirGalibo,
  anadirPunto,
  duplicarGalibo,
  ErrorEdicionGalibos,
  escribirCoordenada,
  PUNTOS_MINIMOS,
  quitarGalibo,
  quitarUltimoPunto,
  renombrarGalibo,
} from '../../core/galibos/edicion';
import { conExtensionGalibos, EXTENSION_GALIBOS, leerColeccionGalibos, serializarColeccionGalibos } from '../../core/galibos/fichero';
import { COORDENADAS, TIPOS_GALIBO, VERSION_ESQUEMA, type ColeccionGalibos, type Coordenada, type Galibo, type TipoGalibo } from '../../core/galibos/modelo';
import { dominioKh } from '../../core/galibos/cinematica';
import { rangoDeDibujo } from '../../core/galibos/geometria';
import { enRango, rangoDe, type Rango } from '../../core/galibos/rangos';
import { ampliacionDe, AMPLIACION_MAXIMA, ampliar, centroDe, desplazar, metrosPorPixel, PASO_ZOOM, viewBoxDe, vistaCompleta, type Vista } from '../../core/galibos/vista';
import { nombresDePuntos, puntoDelEje, puntosCompletos } from '../../core/galibos/reglas';
import { PROBLEMAS_EN_PUNTO, PROBLEMAS_EN_REGLAS, problemasColeccion, type Problema } from '../../core/galibos/validacion';
import type { ErrorFichero } from '../../core/ficheroJson';
import { esErrorPlataforma, type FiltroFicheros, type Plataforma } from '../../plataforma/plataforma';
import { SelectorGrupo } from '../componentes/selectorGrupo';
import { el, vaciar } from '../dom';
import { separadorDecimal, t } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';
import { dibujarGalibo } from './dibujo';
import { PanelReglas } from './reglas';

type CambioColeccion = (c: ColeccionGalibos) => ColeccionGalibos;

/** El rango como se lee: `0,4 ≤ h ≤ 5 m` o `4 < h < 6,5 m`, con el separador decimal del idioma. */
function textoRango(rango: Rango, coordenada: Coordenada): string {
  const n = (valor: number) => numeroCompleto(valor, separadorDecimal());
  return `${n(rango.min)} ${rango.minIncluido ? '≤' : '<'} ${coordenada} ${rango.maxIncluido ? '≤' : '<'} ${n(rango.max)} m`;
}

/** Decimales mínimos de las coordenadas, en metros: 1,62 se ve «1,620», y 1,6205 conserva todos los suyos. */
const DECIMALES = 3;

/** Anchos de las columnas de la tabla de puntos: el número, el nombre del punto (P, PT), b y h. Las de b y h, sin ancho, se reparten el que queda, para que la tabla quepa justa en su marco. */
const ANCHOS_TABLA = [40, 52, null, null] as const;

const filtros = (): FiltroFicheros[] => [{ nombre: t('galibos.fichero.filtro'), extensiones: [EXTENSION_GALIBOS] }];
/** Al abrir, también cualquier JSON. */
const filtrosAbrir = (): FiltroFicheros[] => [...filtros(), { nombre: t('fichero.filtroJson'), extensiones: ['json'] }];

const nombreDeFichero = (ruta: string) => ruta.split(/[\\/]/).at(-1) ?? ruta;
const textoErrorFichero = (e: ErrorFichero) => t(`fichero.${e.codigo}`, e as unknown as Record<string, string>);

/** Lo que el editor no puede perder al rehacer la interfaz (por ejemplo, al cambiar de idioma). */
export interface EstadoEditorGalibos {
  historial: Historial<ColeccionGalibos>;
  /** El tipo de gálibo elegido: un grupo de gálibos, de los que el desplegable de gálibos solo enseña los de ese tipo. Es de la interfaz, no del fichero. */
  tipo: TipoGalibo;
  /** Posición, en la colección, del gálibo a la vista. Es de la interfaz, no del fichero. */
  galibo: number;
  ruta: string | null;
  /** Contenido del fichero al abrirlo o guardarlo por última vez, para saber si hay cambios. */
  guardada: string;
}

/** Estado de partida: la colección de ejemplo, sin fichero y sin cambios, en su primer gálibo. */
export function estadoInicialGalibos(ejemplo: ColeccionGalibos): EstadoEditorGalibos {
  return { historial: new Historial(ejemplo), tipo: ejemplo.galibos[0]?.tipo ?? 'partes_altas', galibo: 0, ruta: null, guardada: serializarColeccionGalibos(ejemplo) };
}

export class EditorGalibos implements Seccion {
  readonly id = 'galibos';
  private readonly oyentes = new AbortController();
  private temporizadorAviso: number | undefined;
  private pintadoPendiente = false;
  /** Punto de la tabla en el que está la persona, que el dibujo resalta. */
  private seleccionado: number | null = null;
  /** La parte del dibujo que se ve (el zoom). Se conserva al cambiar de gálibo, para compararlos. */
  private vista: Vista = vistaCompleta(rangoDeDibujo('partes_altas'));
  /** La vista completa con la que se calculó `vista`: cambia con el tipo de gálibo, y entonces el zoom vuelve a ver todo. */
  private completaDeLaVista: Vista = this.vista;

  private readonly ficheroAbierto = el('span', { class: 'fichero-abierto' });
  private readonly selector = new SelectorGrupo({
    elegir: (i) => this.elegirGalibo(i),
    renombrar: (nombre) => this.aplicarColeccion((c) => renombrarGalibo(c, this.indice, nombre)),
    anadir: () => this.nuevoGalibo(),
    duplicar: () => this.duplicarGalibo(),
    quitar: () => void this.quitarGalibo(),
  }, 'galibo', { nombre: t('galibos.nombre'), lista: t('galibos.lista'), anadir: t('galibos.anadir'), duplicar: t('galibos.duplicar'), quitar: t('galibos.quitar') }, 'combo-corto');
  private readonly tipo = el('select', { id: 'tipo-galibo', class: 'selector-tipo' },
    ...TIPOS_GALIBO.map((tipo) => el('option', { value: tipo }, t(`galibos.tipos.${tipo}`))));
  private readonly estado = el('span', { class: 'estado-fichero', role: 'status' });
  private readonly botonDeshacer = el('button', { type: 'button', 'data-accion': 'deshacer', title: t('barra.atajoDeshacer') }, t('barra.deshacer'));
  private readonly botonRehacer = el('button', { type: 'button', 'data-accion': 'rehacer', title: t('barra.atajoRehacer') }, t('barra.rehacer'));
  private readonly aviso = el('p', { class: 'aviso', role: 'alert' });
  private readonly lienzo = el('div', { class: 'lienzo' });
  private readonly botonAmpliar = el('button', { type: 'button', 'data-zoom': 'ampliar', title: t('galibos.zoom.ampliar'), 'aria-label': t('galibos.zoom.ampliar') }, '+');
  private readonly botonReducir = el('button', { type: 'button', 'data-zoom': 'reducir', title: t('galibos.zoom.reducir'), 'aria-label': t('galibos.zoom.reducir') }, '−');
  private readonly dibujo = el('figure', { class: 'marco-dibujo' }, this.lienzo, el('div', { class: 'controles-zoom' }, this.botonAmpliar, this.botonReducir));
  private readonly tabla = el('div', { class: 'marco-tabla marco-puntos' });
  private readonly cuerpo = el('div', { class: 'cuerpo-galibos' }, this.dibujo, this.tabla);
  /** Lo que se ve si no hay ningún gálibo del tipo elegido, con el botón para crear el primero. */
  private readonly vacio = el('div', { class: 'galibos-vacio' },
    el('p', {}, t('galibos.sinGalibos')),
    el('button', { type: 'button', 'data-accion': 'nuevo-galibo' }, t('galibos.anadir')));
  private readonly problemas = el('section', { class: 'problemas', 'aria-label': t('problemas.titulo') });
  private readonly reglas = new PanelReglas({
    aplicar: (cambio) => this.aplicarColeccion((c) => cambio(c, this.indice)),
    avisar: (texto) => this.avisar(texto),
    repintar: () => this.programarPintado(),
  });

  constructor(
    private readonly raiz: HTMLElement,
    private readonly plataforma: Plataforma,
    /** El editor trabaja sobre este objeto, que sobrevive a él: un editor nuevo sigue donde lo dejó el anterior. */
    private readonly e: EstadoEditorGalibos,
  ) {}

  private get visible(): boolean {
    return !this.raiz.hidden;
  }

  private get nombreFichero(): string {
    return this.e.ruta ? nombreDeFichero(this.e.ruta) : t('barra.nuevaColeccion');
  }

  tituloVentana(): string {
    return this.nombreFichero;
  }

  async puedeCerrar(): Promise<boolean> {
    return !this.modificada || this.plataforma.preguntar(t('preguntas.cerrar'), t('preguntas.titulo'));
  }

  desmontar(): void {
    this.oyentes.abort();
    window.clearTimeout(this.temporizadorAviso);
    vaciar(this.raiz);
  }

  private get coleccion(): ColeccionGalibos {
    return this.e.historial.valor;
  }

  /** Posiciones, en la colección, de los gálibos del tipo elegido. */
  private get delTipo(): number[] {
    return this.coleccion.galibos.flatMap((g, i) => (g.tipo === this.e.tipo ? [i] : []));
  }

  /**
   * La posición del gálibo elegido, que sigue siendo uno del tipo elegido aunque deshacer haya quitado gálibos: si
   * el elegido ya no lo es, el primero de ese tipo. -1 si no hay ninguno de ese tipo.
   */
  private get indice(): number {
    return this.coleccion.galibos[this.e.galibo]?.tipo === this.e.tipo ? this.e.galibo : (this.delTipo[0] ?? -1);
  }

  /** El gálibo elegido. Solo se usa si hay alguno (`indice` no es -1): si no, la sección no enseña nada que lo necesite. */
  private get galibo(): Galibo {
    return this.coleccion.galibos[this.indice]!;
  }

  private get modificada(): boolean {
    return serializarColeccionGalibos(this.coleccion) !== this.e.guardada;
  }

  montar(): void {
    const boton = (accion: string, texto: string, titulo?: string) => el('button', { type: 'button', 'data-accion': accion, title: titulo }, texto);
    const botones = el(
      'div',
      { class: 'fila-barra', role: 'toolbar', 'aria-label': t('secciones.galibos') },
      boton('nueva', t('barra.nueva')),
      boton('abrir', t('barra.abrir')),
      boton('guardar', t('barra.guardar'), t('barra.atajoGuardar')),
      boton('guardarComo', t('barra.guardarComo')),
      el('span', { class: 'separador' }),
      this.botonDeshacer,
      this.botonRehacer,
      el('span', { class: 'hueco' }),
      this.estado,
    );
    const datos = el(
      'div',
      { class: 'fila-barra' },
      el('label', { for: 'tipo-galibo' }, t('galibos.tipo')),
      this.tipo,
      el('label', { for: 'nombre-galibo', class: 'etiqueta-separada' }, t('galibos.galibo')),
      this.selector.elemento,
    );
    const barra = el('div', { class: 'barra' }, botones, datos);
    this.raiz.append(
      el('header', { class: 'cabecera-seccion' }, el('h1', {}, t('secciones.galibos')), this.ficheroAbierto),
      barra,
      this.aviso,
      this.cuerpo,
      this.vacio,
      this.reglas.elemento,
      this.problemas,
    );
    barra.addEventListener('click', (ev) => this.alPulsarBarra(ev.target as HTMLElement));
    this.tipo.addEventListener('change', () => this.elegirTipo(this.tipo.value as TipoGalibo));
    this.vacio.addEventListener('click', (ev) => (ev.target as HTMLElement).closest('button[data-accion="nuevo-galibo"]') && this.nuevoGalibo());
    this.dibujo.addEventListener('click', (ev) => this.alPulsarZoom(ev.target as HTMLElement));
    this.lienzo.addEventListener('wheel', (ev) => this.alRodar(ev), { passive: false });
    this.lienzo.addEventListener('pointerdown', (ev) => this.alEmpezarArrastre(ev));
    this.lienzo.addEventListener('pointermove', (ev) => this.alArrastrar(ev));
    this.lienzo.addEventListener('pointerup', (ev) => this.alTerminarArrastre(ev));
    this.lienzo.addEventListener('pointercancel', (ev) => this.alTerminarArrastre(ev));
    this.lienzo.addEventListener('dblclick', () => this.aplicarVista(this.completaDeLaVista));
    // El tamaño de los textos y puntos depende del ancho en pantalla del dibujo, que cambia con la ventana y al mostrar la sección.
    const observador = new ResizeObserver(() => this.aplicarVista(this.vista));
    observador.observe(this.lienzo);
    this.oyentes.signal.addEventListener('abort', () => observador.disconnect());
    this.tabla.addEventListener('change', (ev) => this.alCambiarCampo(ev.target as HTMLElement));
    this.tabla.addEventListener('click', (ev) => this.alPulsarTabla(ev.target as HTMLElement));
    this.tabla.addEventListener('focusin', (ev) => this.alSeleccionar(ev.target as HTMLElement));
    this.tabla.addEventListener('mouseover', (ev) => this.alSeleccionar(ev.target as HTMLElement));
    this.tabla.addEventListener('mouseleave', () => this.seleccionar(this.puntoConFoco()));
    document.addEventListener('keydown', (ev) => this.alTeclear(ev), { signal: this.oyentes.signal });
    this.pintar();
  }

  // --- Cambios ---

  /** Aplica una edición a la colección; devuelve si se hizo. Si no es válida, avisa y deja todo como estaba. */
  private aplicarColeccion(cambio: CambioColeccion): boolean {
    let hecho = false;
    try {
      this.e.historial.hacer(cambio(this.coleccion));
      hecho = true;
    } catch (e) {
      if (!(e instanceof ErrorEdicionGalibos)) throw e;
      this.avisar(t(`edicionGalibos.${e.codigo}`, { detalle: e.detalle ?? '', rango: this.rangoEnTexto(e.detalle) }));
    }
    this.programarPintado();
    return hecho;
  }

  /**
   * Elige un tipo de gálibo, que es solo elegir el grupo que se ve: pasa al primer gálibo de ese tipo y no cambia ni
   * borra ninguno. Si no hay ninguno, la sección lo dice y ofrece crear el primero.
   */
  private elegirTipo(tipo: TipoGalibo): void {
    this.selector.campo.blur(); // si se estaba escribiendo un nombre, se confirma antes de cambiar de gálibo
    this.e.tipo = tipo;
    this.e.galibo = this.delTipo[0] ?? -1;
    this.seleccionado = null;
    this.pintar();
  }

  /** El rango de la coordenada (`b` o `h`) en el gálibo elegido, en texto; vacío si no se pide ninguna. */
  private rangoEnTexto(coordenada: string | undefined, galibo: Galibo | undefined = this.galibo): string {
    if (!galibo) return '';
    if (coordenada === 'kh') return this.dominioEnTexto(galibo);
    return coordenada === 'b' || coordenada === 'h' ? textoRango(rangoDe(galibo.tipo, coordenada), coordenada) : '';
  }

  /** Dónde tienen que caer los límites de la tabla de k_h: `0,4 < h_CR < 4,35 m`, entre los extremos, que no se cambian. */
  private dominioEnTexto(galibo: Galibo): string {
    const dominio = dominioKh(galibo);
    return dominio ? `${numeroCompleto(dominio.min, separadorDecimal())} < hCR < ${numeroCompleto(dominio.max, separadorDecimal())} m` : '';
  }

  /** Elige el gálibo `i` de los del tipo elegido (la posición en el desplegable, no en la colección). */
  private elegirGalibo(i: number): void {
    this.e.galibo = this.delTipo[i] ?? -1;
    this.seleccionado = null;
    this.pintar();
  }

  /** Añade un gálibo nuevo del tipo elegido, pasa a él y deja su nombre listo para cambiarlo. */
  private nuevoGalibo(): void {
    if (!this.aplicarColeccion((c) => anadirGalibo(c, t('galibos.nuevo'), this.e.tipo))) return;
    this.e.galibo = this.coleccion.galibos.length - 1;
    this.seleccionado = null;
    this.pintar();
    this.selector.editarNombre();
  }

  /** Duplica el gálibo elegido, pasa a la copia y deja su nombre listo para cambiarlo. */
  private duplicarGalibo(): void {
    const i = this.indice;
    if (!this.aplicarColeccion((c) => duplicarGalibo(c, i))) return;
    this.e.galibo = i + 1;
    this.pintar();
    this.selector.editarNombre();
  }

  private async quitarGalibo(): Promise<void> {
    const i = this.indice;
    if (!(await this.plataforma.preguntar(t('galibos.preguntaQuitar', { galibo: this.galibo.nombre }), t('preguntas.titulo')))) return;
    if (this.aplicarColeccion((c) => quitarGalibo(c, i))) this.e.galibo = Math.max(0, i - 1);
  }

  /** El repintado espera a que el foco llegue a su destino (al pasar de un campo a otro con Tab o el ratón). */
  private programarPintado(): void {
    if (this.pintadoPendiente) return;
    this.pintadoPendiente = true;
    window.setTimeout(() => {
      this.pintadoPendiente = false;
      this.pintar();
    }, 0);
  }

  private avisar(texto: string): void {
    this.aviso.textContent = texto;
    window.clearTimeout(this.temporizadorAviso);
    this.temporizadorAviso = window.setTimeout(() => (this.aviso.textContent = ''), 8000);
  }

  // --- Ficheros ---

  private async seguirSiHayCambios(): Promise<boolean> {
    return !this.modificada || this.plataforma.preguntar(t('preguntas.descartarCambios'), t('preguntas.titulo'));
  }

  private errorDePlataforma(e: unknown, clave: string): void {
    if (esErrorPlataforma(e) && e.codigo === 'sin_ficheros') this.avisar(t('fichero.sinFicheros'));
    else this.avisar(t(clave, { detalle: esErrorPlataforma(e) ? e.detalle : String(e) }));
  }

  private reiniciar(coleccion: ColeccionGalibos, ruta: string | null, guardada: string): void {
    this.e.historial.reiniciar(coleccion);
    this.e.tipo = coleccion.galibos[0]?.tipo ?? 'partes_altas';
    this.e.galibo = 0;
    this.e.ruta = ruta;
    this.e.guardada = guardada;
    this.seleccionado = null;
    this.pintar();
  }

  private async nueva(): Promise<void> {
    if (!(await this.seguirSiHayCambios())) return;
    this.reiniciar(anadirGalibo({ version_esquema: VERSION_ESQUEMA, galibos: [] }, t('galibos.inicial'), 'partes_altas'), null, '');
  }

  private async abrir(): Promise<void> {
    if (!(await this.seguirSiHayCambios())) return;
    try {
      const ruta = await this.plataforma.elegirParaAbrir(t('galibos.fichero.tituloAbrir'), filtrosAbrir());
      if (!ruta) return;
      const lectura = leerColeccionGalibos(await this.plataforma.leer(ruta));
      if (!lectura.ok) {
        this.avisar([t('fichero.noSePudoAbrir'), ...lectura.errores.map(textoErrorFichero)].join(' '));
        return;
      }
      this.reiniciar(lectura.coleccion, ruta, serializarColeccionGalibos(lectura.coleccion));
    } catch (e) {
      this.errorDePlataforma(e, 'fichero.noSePudoLeer');
    }
  }

  private async guardar(comoNuevo: boolean): Promise<void> {
    try {
      const sugerido = conExtensionGalibos(this.coleccion.galibos[0]?.nombre.trim() || 'galibos');
      const elegida = comoNuevo || !this.e.ruta ? await this.plataforma.elegirParaGuardar(t('galibos.fichero.tituloGuardar'), sugerido, filtros()) : null;
      const ruta = elegida ? conExtensionGalibos(elegida) : comoNuevo ? null : this.e.ruta;
      if (!ruta) return;
      const contenido = serializarColeccionGalibos(this.coleccion);
      await this.plataforma.escribir(ruta, contenido);
      this.e.ruta = ruta;
      this.e.guardada = contenido;
      this.avisar(t('fichero.guardadoEn', { ruta }));
      this.pintar();
    } catch (e) {
      this.errorDePlataforma(e, 'fichero.noSePudoGuardar');
    }
  }

  // --- Eventos ---

  private alPulsarBarra(destino: HTMLElement): void {
    const accion = destino.closest<HTMLElement>('button[data-accion]')?.dataset.accion;
    if (accion === 'nueva') void this.nueva();
    else if (accion === 'abrir') void this.abrir();
    else if (accion === 'guardar') void this.guardar(false);
    else if (accion === 'guardarComo') void this.guardar(true);
    else if (accion === 'deshacer' && this.e.historial.deshacer()) this.pintar();
    else if (accion === 'rehacer' && this.e.historial.rehacer()) this.pintar();
  }

  private alTeclear(ev: KeyboardEvent): void {
    if (!this.visible || !(ev.ctrlKey || ev.metaKey)) return;
    const enCampo = ev.target instanceof HTMLInputElement;
    const tecla = ev.key.toLowerCase();
    if (tecla === 's') {
      ev.preventDefault();
      void this.guardar(false);
    } else if (!enCampo && tecla === 'z' && this.e.historial.deshacer()) {
      ev.preventDefault();
      this.pintar();
    } else if (!enCampo && tecla === 'y' && this.e.historial.rehacer()) {
      ev.preventDefault();
      this.pintar();
    }
  }

  private alCambiarCampo(destino: HTMLElement): void {
    if (!(destino instanceof HTMLInputElement) || destino.dataset.accion !== 'coordenada') return;
    const numero = leerNumero(destino.value);
    if (numero === 'invalido' || numero === null) {
      this.avisar(t(numero === null ? 'valores.vacio' : 'valores.noEsNumero'));
      this.programarPintado();
      return;
    }
    const punto = Number(destino.dataset.punto);
    const coordenada = destino.dataset.coordenada as Coordenada;
    this.aplicarColeccion((c) => escribirCoordenada(c, this.indice, punto, coordenada, numero));
  }

  private alPulsarTabla(destino: HTMLElement): void {
    const boton = destino.closest<HTMLButtonElement>('button[data-accion]');
    if (!boton) return;
    const accion = boton.dataset.accion;
    if (accion === 'anadir') this.aplicarColeccion((c) => anadirPunto(c, this.indice));
    else if (accion === 'quitar') this.aplicarColeccion((c) => quitarUltimoPunto(c, this.indice));
  }

  // --- Zoom ---

  private get svg(): SVGSVGElement | null {
    return this.lienzo.querySelector('svg');
  }

  /** Muestra esa parte del dibujo, sin repintarlo: solo cambia el `viewBox`. */
  private aplicarVista(vista: Vista): void {
    this.vista = vista;
    const svg = this.svg;
    svg?.setAttribute('viewBox', viewBoxDe(vista));
    // Textos y puntos con un tamaño fijo en pantalla: la hoja de estilos los da en píxeles por `--u` (metros por píxel).
    svg?.style.setProperty('--u', String(metrosPorPixel(vista, this.lienzo.getBoundingClientRect().width)));
    const ampliacion = ampliacionDe(vista, this.completaDeLaVista);
    this.botonAmpliar.disabled = ampliacion >= AMPLIACION_MAXIMA - 1e-9;
    this.botonReducir.disabled = ampliacion <= 1 + 1e-9;
    this.lienzo.classList.toggle('ampliado', ampliacion > 1 + 1e-9);
  }

  /** Punto del dibujo (en metros) bajo el ratón. */
  private puntoDelDibujo(ev: MouseEvent): { x: number; y: number } {
    const caja = this.lienzo.getBoundingClientRect();
    return { x: this.vista.x + ((ev.clientX - caja.left) / caja.width) * this.vista.ancho, y: this.vista.y + ((ev.clientY - caja.top) / caja.height) * this.vista.alto };
  }

  /** La rueda amplía o reduce alrededor del punto que está bajo el ratón. */
  private alRodar(ev: WheelEvent): void {
    ev.preventDefault();
    const p = this.puntoDelDibujo(ev);
    this.aplicarVista(ampliar(this.vista, Math.exp(-ev.deltaY * 0.002), p.x, p.y, this.completaDeLaVista));
  }

  private alPulsarZoom(destino: HTMLElement): void {
    const accion = destino.closest<HTMLElement>('button[data-zoom]')?.dataset.zoom;
    if (!accion) return;
    const centro = centroDe(this.vista);
    this.aplicarVista(ampliar(this.vista, accion === 'ampliar' ? PASO_ZOOM : 1 / PASO_ZOOM, centro.x, centro.y, this.completaDeLaVista));
  }

  /** Último punto del arrastre, en píxeles, o null si no se está arrastrando. */
  private arrastre: { x: number; y: number } | null = null;

  private alEmpezarArrastre(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    this.arrastre = { x: ev.clientX, y: ev.clientY };
    this.lienzo.setPointerCapture(ev.pointerId);
    this.lienzo.classList.add('arrastrando');
  }

  /** Arrastrar con el ratón desplaza el dibujo: solo tiene efecto con zoom, porque entero no hay a dónde. */
  private alArrastrar(ev: PointerEvent): void {
    if (!this.arrastre) return;
    const caja = this.lienzo.getBoundingClientRect();
    const dx = ((ev.clientX - this.arrastre.x) / caja.width) * this.vista.ancho;
    const dy = ((ev.clientY - this.arrastre.y) / caja.height) * this.vista.alto;
    this.arrastre = { x: ev.clientX, y: ev.clientY };
    this.aplicarVista(desplazar(this.vista, -dx, -dy, this.completaDeLaVista));
  }

  private alTerminarArrastre(ev: PointerEvent): void {
    this.arrastre = null;
    this.lienzo.classList.remove('arrastrando');
    if (this.lienzo.hasPointerCapture(ev.pointerId)) this.lienzo.releasePointerCapture(ev.pointerId);
  }

  // --- Selección de un punto ---

  /** El punto de la fila del elemento, si está en una. */
  private puntoDe(elemento: HTMLElement): number | null {
    const fila = elemento.closest<HTMLElement>('tr[data-punto]');
    return fila ? Number(fila.dataset.punto) : null;
  }

  private puntoConFoco(): number | null {
    const activo = document.activeElement;
    return activo instanceof HTMLElement && this.tabla.contains(activo) ? this.puntoDe(activo) : null;
  }

  private alSeleccionar(destino: HTMLElement): void {
    const punto = this.puntoDe(destino);
    if (punto !== null) this.seleccionar(punto);
  }

  /** Resalta un punto en la tabla y en el dibujo, sin repintar la tabla (que perdería el foco). */
  private seleccionar(punto: number | null): void {
    if (punto === this.seleccionado) return;
    this.seleccionado = punto;
    this.pintarDibujo();
    for (const fila of this.tabla.querySelectorAll<HTMLElement>('tr[data-punto]')) fila.classList.toggle('seleccionada', Number(fila.dataset.punto) === punto);
  }

  // --- Pintado ---

  private pintar(): void {
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.foco;
    const problemas = problemasColeccion(this.coleccion);
    const delTipo = this.delTipo;
    this.selector.pintar(delTipo.map((i) => this.coleccion.galibos[i]!.nombre), delTipo.indexOf(this.indice), this.coleccion.galibos.length > 1);
    this.ficheroAbierto.textContent = this.nombreFichero;
    this.estado.textContent = this.modificada ? t('barra.cambiosSinGuardar') : '';
    this.estado.classList.toggle('con-cambios', this.modificada);
    this.botonDeshacer.disabled = !this.e.historial.puedeDeshacer;
    this.botonRehacer.disabled = !this.e.historial.puedeRehacer;
    if (this.visible) document.title = `${this.tituloVentana()} · ${t('app.nombre')}`;
    this.tipo.value = this.e.tipo;
    const hay = this.indice >= 0;
    this.cuerpo.hidden = !hay;
    this.reglas.elemento.hidden = !hay;
    this.vacio.hidden = hay;
    if (hay) {
      if (this.seleccionado !== null && this.seleccionado >= puntosCompletos(this.galibo.puntos, this.galibo.tipo).length) this.seleccionado = null; // el último puede ser el punto del eje, deducido
      this.pintarDibujo();
      vaciar(this.tabla);
      this.tabla.append(this.botonesPuntos(), this.tablaPuntos(problemas));
      this.reglas.pintar(this.coleccion, this.indice, problemas);
    }
    this.pintarProblemas(problemas.filter((p) => !((PROBLEMAS_EN_PUNTO.has(p.codigo) || PROBLEMAS_EN_REGLAS.has(p.codigo)) && p.donde.galibo === this.indice)));
    if (foco) this.raiz.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`)?.focus();
  }

  private pintarDibujo(): void {
    const rango = rangoDeDibujo(this.galibo.tipo);
    const completa = vistaCompleta(rango);
    if (completa.alto !== this.completaDeLaVista.alto || completa.ancho !== this.completaDeLaVista.ancho) {
      this.completaDeLaVista = completa;
      this.vista = completa;
    }
    vaciar(this.lienzo);
    this.lienzo.append(dibujarGalibo(this.galibo.puntos, this.galibo.tipo, this.seleccionado, this.vista, rango, { titulo: t('galibos.dibujo', { galibo: this.galibo.nombre }), ejeB: t('galibos.tabla.ejeB'), ejeH: t('galibos.tabla.ejeH') }));
    this.aplicarVista(this.vista);
  }

  /** Los botones + y −, una sola vez, encima de la tabla: añaden un punto al final y borran el último. */
  private botonesPuntos(): HTMLElement {
    return el('div', { class: 'botones-puntos' },
      el('button', { type: 'button', class: 'boton-icono', 'data-accion': 'anadir', title: t('galibos.tabla.anadir'), 'aria-label': t('galibos.tabla.anadir') }, '+'),
      el('button', { type: 'button', class: 'boton-icono', 'data-accion': 'quitar', disabled: this.galibo.puntos.length <= PUNTOS_MINIMOS, title: t('galibos.tabla.quitar'), 'aria-label': t('galibos.tabla.quitar') }, '−'));
  }

  /** La tabla de puntos del gálibo, con las celdas y filas con problemas marcadas. */
  private tablaPuntos(problemas: readonly Problema[]): HTMLTableElement {
    const deEsteGalibo = problemas.filter((p) => p.donde.galibo === this.indice && PROBLEMAS_EN_PUNTO.has(p.codigo));
    const celdaConProblema = (k: number, c: Coordenada) => deEsteGalibo.find((p) => p.donde.punto === k && (p.donde.coordenada === c || p.codigo === 'punto_repetido'));
    const puntos = this.galibo.puntos;
    const nombres = nombresDePuntos(puntos, this.galibo.tipo);
    const filas = puntos.map((p, k) => {
      const celda = (coordenada: Coordenada) => {
        const problema = celdaConProblema(k, coordenada);
        const invalida = problema !== undefined || !enRango(p[coordenada], rangoDe(this.galibo.tipo, coordenada));
        const titulo = problema ? t(problema.codigo === 'punto_repetido' ? 'problemasGalibos.punto_repetido' : `edicionGalibos.${problema.codigo}`, { rango: this.rangoEnTexto(coordenada) }) : formatearNumero(p[coordenada], 6, separadorDecimal());
        return el('td', { class: `valor${invalida ? ' invalida' : ''}`, title: titulo },
          el('input', {
            type: 'text', inputmode: 'decimal', size: 7, value: numeroConMinimoDecimales(p[coordenada], DECIMALES, separadorDecimal()),
            'data-accion': 'coordenada', 'data-coordenada': coordenada, 'data-punto': k, 'data-foco': `${coordenada}:${k}`,
            'aria-label': t('galibos.tabla.valorDe', { coordenada, n: k + 1 }),
          }));
      };
      return el('tr', { 'data-punto': k, class: k === this.seleccionado ? 'seleccionada' : '' },
        el('td', { class: 'numero-punto' }, String(k + 1)),
        el('td', { class: `nombre-punto${(nombres[k] ?? []).length > 0 ? ' con-nombre' : ''}` }, (nombres[k] ?? []).join('/') || t('galibos.tabla.sinNombre')),
        ...COORDENADAS.map(celda));
    });
    // El punto del eje, que cierra el contorno, se deduce del PT: se ve, pero no se edita.
    const eje = puntoDelEje(puntos, this.galibo.tipo);
    if (eje) {
      const k = puntos.length;
      const fijo = (valor: number) => el('td', { class: 'valor derivado', title: t('galibos.tabla.derivado') }, numeroConMinimoDecimales(valor, DECIMALES, separadorDecimal()));
      filas.push(el('tr', { 'data-punto': k, class: `punto-eje${k === this.seleccionado ? ' seleccionada' : ''}` },
        el('td', { class: 'numero-punto' }, String(k + 1)), el('td', { class: 'nombre-punto' }, t('galibos.tabla.sinNombre')), fijo(eje.b), fijo(eje.h)));
    }
    return el('table', { class: 'tabla-parametros tabla-puntos' },
      el('colgroup', {}, ...ANCHOS_TABLA.map((a) => el('col', a === null ? {} : { style: `width: ${a}px` }))),
      el('thead', {}, el('tr', {},
        el('th', {}, t('galibos.tabla.numero')), el('th', {}), el('th', {}, t('galibos.tabla.b')), el('th', {}, t('galibos.tabla.h')))),
      el('tbody', {}, ...filas));
  }

  /**
   * Los problemas que no tienen celda donde señalarse (un gálibo sin nombre o repetido, con menos de dos puntos, o
   * un problema de otro gálibo): solo salen si los hay, con el fondo rojo. Los de una celda se ven en ella.
   */
  private pintarProblemas(sinCelda: readonly Problema[]): void {
    vaciar(this.problemas);
    this.problemas.hidden = sinCelda.length === 0;
    if (sinCelda.length === 0) return;
    // Los problemas que se repiten (un gálibo con los trece datos básicos sin escribir) salen una vez, con su número.
    const lineas = new Map<string, number>();
    for (const p of sinCelda) {
      const texto = `${this.ubicacion(p)}: ${t(`problemasGalibos.${p.codigo}`, { detalle: p.detalle ?? '', rango: this.rangoEnTexto(p.donde.coordenada, this.coleccion.galibos[p.donde.galibo ?? -1]) })}`;
      lineas.set(texto, (lineas.get(texto) ?? 0) + 1);
    }
    this.problemas.append(
      el('h2', {}, t('problemas.titulo')),
      el('p', {}, t('problemas.aviso')),
      el('ul', {}, ...[...lineas].map(([texto, veces]) => el('li', {}, veces > 1 ? `${texto} (×${veces})` : texto))));
  }

  /** Dónde está un problema, en palabras: el gálibo y, si lo hay, el punto. */
  private ubicacion(p: Problema): string {
    if (p.donde.galibo === undefined) return t('problemas.enColeccion');
    const nombre = this.coleccion.galibos[p.donde.galibo]?.nombre.trim() || String(p.donde.galibo + 1);
    return p.donde.punto === undefined ? nombre : `${nombre} › ${t('galibos.tabla.punto', { n: p.donde.punto + 1 })}`;
  }
}
