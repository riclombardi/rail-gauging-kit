// Editor of a collection of reference gauges (SPEC.md, section 6). The collection has one or several gauges, which are chosen, renamed, duplicated
// and removed with the dropdown; the chosen one is edited. On the left, its drawing (which is not edited) and on the right the table of its points:
// the b and h coordinates are written, and the name of the point (P, PT) is only shown, because it is given by the rules of `reglas.ts`. Each gesture
// calls an edit of the core and everything is repainted, recovering the focus of the field the person was in.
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
import { dominioAlturasSalientes } from '../../core/galibos/cinematica';
import { rangoDeDibujo } from '../../core/galibos/geometria';
import { enRango, rangoDe, type Rango } from '../../core/galibos/rangos';
import { nombresDePuntos, puntoDelEje, puntosCompletos } from '../../core/galibos/reglas';
import { PROBLEMAS_EN_PUNTO, PROBLEMAS_EN_REGLAS, problemasColeccion, type Problema } from '../../core/galibos/validacion';
import type { ErrorFichero } from '../../core/ficheroJson';
import { esErrorPlataforma, type FiltroFicheros, type Plataforma } from '../../plataforma/plataforma';
import { DibujoConZoom } from '../componentes/dibujoConZoom';
import { MenuContextual } from '../componentes/menuContextual';
import { bloquearEdicion } from '../componentes/soloLectura';
import { SelectorGrupo } from '../componentes/selectorGrupo';
import { soloLectura, type Modo } from '../modo';
import { el, vaciar } from '../dom';
import { separadorDecimal, t } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';
import { dibujarGalibo } from './dibujo';
import { PanelReglas } from './reglas';

type CambioColeccion = (c: ColeccionGalibos) => ColeccionGalibos;

/** The range as it is read: `0,4 ≤ h ≤ 5 m` or `4 < h < 6,5 m`, with the decimal separator of the language. */
function textoRango(rango: Rango, coordenada: Coordenada): string {
  const n = (valor: number) => numeroCompleto(valor, separadorDecimal());
  return `${n(rango.min)} ${rango.minIncluido ? '≤' : '<'} ${coordenada} ${rango.maxIncluido ? '≤' : '<'} ${n(rango.max)} m`;
}

/** Minimum decimals of the coordinates, in metres: 1,62 is seen as «1,620», and 1,6205 keeps all its own. */
const DECIMALES = 3;

/**
 * Widths of the columns of the points table: the number, the name of the point (P, PT), b and h. Those of b and h, without a width, share what
 * remains, so that the table fits its frame exactly.
 */
const ANCHOS_TABLA = [40, 52, null, null] as const;

const filtros = (): FiltroFicheros[] => [{ nombre: t('galibos.fichero.filtro'), extensiones: [EXTENSION_GALIBOS] }];
/** When opening, any JSON as well. */
const filtrosAbrir = (): FiltroFicheros[] => [...filtros(), { nombre: t('fichero.filtroJson'), extensiones: ['json'] }];

const nombreDeFichero = (ruta: string) => ruta.split(/[\\/]/).at(-1) ?? ruta;
const textoErrorFichero = (e: ErrorFichero) => t(`fichero.${e.codigo}`, e as unknown as Record<string, string>);

/** What the editor cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface EstadoEditorGalibos {
  historial: Historial<ColeccionGalibos>;
  /** The chosen gauge type: a group of gauges, of which the gauge dropdown only shows those of that type. It belongs to the interface, not to the file. */
  tipo: TipoGalibo;
  /** Position, in the collection, of the gauge in view. It belongs to the interface, not to the file. */
  galibo: number;
  ruta: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  nombrePorDefecto: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  guardada: string;
}

/** Starting state: the default collection, without a file and without changes, at its first gauge. */
export function estadoInicialGalibos(ejemplo: ColeccionGalibos, nombrePorDefecto: string): EstadoEditorGalibos {
  return { historial: new Historial(ejemplo), tipo: ejemplo.galibos[0]?.tipo ?? 'partes_altas', galibo: 0, ruta: null, nombrePorDefecto, guardada: serializarColeccionGalibos(ejemplo) };
}

export class EditorGalibos implements Seccion {
  readonly id = 'galibos';
  private readonly oyentes = new AbortController();
  /** The right-click menu of the points table. */
  private readonly menu = new MenuContextual();
  private temporizadorAviso: number | undefined;
  private pintadoPendiente = false;
  /** Point of the table the person is on, which the drawing highlights. */
  private seleccionado: number | null = null;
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
  private readonly avisoLectura = el('p', { class: 'ayuda' }, t('modo.avisoSoloLectura'));
  /** The drawing of the gauge, with its zoom: it is kept when changing gauge, to compare them. */
  private readonly dibujo = new DibujoConZoom({ ampliar: t('galibos.zoom.ampliar'), reducir: t('galibos.zoom.reducir') }, rangoDeDibujo('partes_altas'), this.oyentes.signal);
  private readonly tabla = el('div', { class: 'marco-tabla marco-puntos' });
  private readonly cuerpo = el('div', { class: 'cuerpo-galibos' }, this.dibujo.elemento, this.tabla);
  /** What is seen if there is no gauge of the chosen type, with the button to create the first one. */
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
    /** The editor works on this object, which outlives it: a new editor continues where the previous one left off. */
    private readonly e: EstadoEditorGalibos,
    /** The current working mode: in the normal one, the gauges and their rules are read-only. */
    private readonly modo: () => Modo,
  ) {}

  private get soloLectura(): boolean {
    return soloLectura(this.modo());
  }

  /** On switching to this section, the mode may have changed. */
  alMostrar(): void {
    this.pintar();
  }

  private get visible(): boolean {
    return !this.raiz.hidden;
  }

  private get nombreFichero(): string {
    return this.e.ruta ? nombreDeFichero(this.e.ruta) : (this.e.nombrePorDefecto ?? t('barra.nuevaColeccion'));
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

  /** Positions, in the collection, of the gauges of the chosen type. */
  private get delTipo(): number[] {
    return this.coleccion.galibos.flatMap((g, i) => (g.tipo === this.e.tipo ? [i] : []));
  }

  /**
   * The position of the chosen gauge, which remains one of the chosen type even if undo has removed gauges: if the chosen one no longer is, the first
   * of that type. -1 if there is none of that type.
   */
  private get indice(): number {
    return this.coleccion.galibos[this.e.galibo]?.tipo === this.e.tipo ? this.e.galibo : (this.delTipo[0] ?? -1);
  }

  /** The chosen gauge. It is only used if there is one (`indice` is not -1): otherwise, the section shows nothing that needs it. */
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
      this.avisoLectura,
      this.aviso,
      el('h2', { class: 'titulo-contornos' }, t('galibos.contorno')),
      this.cuerpo,
      this.vacio,
      this.reglas.elemento,
      this.problemas,
    );
    barra.addEventListener('click', (ev) => this.alPulsarBarra(ev.target as HTMLElement));
    this.tipo.addEventListener('change', () => this.elegirTipo(this.tipo.value as TipoGalibo));
    this.vacio.addEventListener('click', (ev) => (ev.target as HTMLElement).closest('button[data-accion="nuevo-galibo"]') && this.nuevoGalibo());
    this.tabla.addEventListener('change', (ev) => this.alCambiarCampo(ev.target as HTMLElement));
    this.tabla.addEventListener('contextmenu', (ev) => this.alMenuDeLaTabla(ev));
    this.tabla.addEventListener('focusin', (ev) => this.alSeleccionar(ev.target as HTMLElement));
    this.tabla.addEventListener('mouseover', (ev) => this.alSeleccionar(ev.target as HTMLElement));
    this.tabla.addEventListener('mouseleave', () => this.seleccionar(this.puntoConFoco()));
    document.addEventListener('keydown', (ev) => this.alTeclear(ev), { signal: this.oyentes.signal });
    this.pintar();
  }

  // --- Changes ---

  /** Applies an edit to the collection; returns whether it was done. If it is not valid, it notifies and leaves everything as it was. */
  private aplicarColeccion(cambio: CambioColeccion): boolean {
    if (this.soloLectura) return false;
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
   * Chooses a gauge type, which is just choosing the group that is seen: it moves to the first gauge of that type and does not change or delete any.
   * If there is none, the section says so and offers to create the first one.
   */
  private elegirTipo(tipo: TipoGalibo): void {
    this.selector.campo.blur(); // if a name was being typed, it is confirmed before changing gauge
    this.e.tipo = tipo;
    this.e.galibo = this.delTipo[0] ?? -1;
    this.seleccionado = null;
    this.pintar();
  }

  /** The range of the coordinate (`b` or `h`) in the chosen gauge, as text; empty if none is requested. */
  private rangoEnTexto(coordenada: string | undefined, galibo: Galibo | undefined = this.galibo): string {
    if (!galibo) return '';
    if (coordenada === 'kh') return this.dominioEnTexto(galibo);
    return coordenada === 'b' || coordenada === 'h' ? textoRango(rangoDe(galibo.tipo, coordenada), coordenada) : '';
  }

  /** Where the limits of the k_h table and of the height brackets of the projections must fall: `0,4 < h_CR < 4,35 m`, between the ends, which are not changed. */
  private dominioEnTexto(galibo: Galibo): string {
    const dominio = dominioAlturasSalientes(galibo);
    return dominio ? `${numeroCompleto(dominio.min, separadorDecimal())} < hCR < ${numeroCompleto(dominio.max, separadorDecimal())} m` : '';
  }

  /** Chooses gauge `i` among those of the chosen type (the position in the dropdown, not in the collection). */
  private elegirGalibo(i: number): void {
    this.e.galibo = this.delTipo[i] ?? -1;
    this.seleccionado = null;
    this.pintar();
  }

  /** Adds a new gauge of the chosen type, switches to it and leaves its name ready to be changed. */
  private nuevoGalibo(): void {
    if (!this.aplicarColeccion((c) => anadirGalibo(c, t('galibos.nuevo'), this.e.tipo))) return;
    this.e.galibo = this.coleccion.galibos.length - 1;
    this.seleccionado = null;
    this.pintar();
    this.selector.editarNombre();
  }

  /** Duplicates the chosen gauge, switches to the copy and leaves its name ready to be changed. */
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

  /** The repaint waits for the focus to reach its destination (when moving from one field to another with Tab or the mouse). */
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

  // --- Files ---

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
    this.e.nombrePorDefecto = null;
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
      this.e.nombrePorDefecto = null;
      this.e.guardada = contenido;
      this.avisar(t('fichero.guardadoEn', { ruta }));
      this.pintar();
    } catch (e) {
      this.errorDePlataforma(e, 'fichero.noSePudoGuardar');
    }
  }

  // --- Events ---

  private alPulsarBarra(destino: HTMLElement): void {
    const accion = destino.closest<HTMLElement>('button[data-accion]')?.dataset.accion;
    if (this.soloLectura && accion !== 'abrir') return;
    if (accion === 'nueva') void this.nueva();
    else if (accion === 'abrir') void this.abrir();
    else if (accion === 'guardar') void this.guardar(false);
    else if (accion === 'guardarComo') void this.guardar(true);
    else if (accion === 'deshacer' && this.e.historial.deshacer()) this.pintar();
    else if (accion === 'rehacer' && this.e.historial.rehacer()) this.pintar();
  }

  private alTeclear(ev: KeyboardEvent): void {
    if (!this.visible || this.soloLectura || !(ev.ctrlKey || ev.metaKey)) return;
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

  /**
   * Right click on a row of the points table: add a point at the end (with the coordinates of the last one) or remove the last one, replacing the +
   * and − buttons that used to be above the table.
   */
  private alMenuDeLaTabla(ev: MouseEvent): void {
    if (this.soloLectura || !(ev.target as HTMLElement).closest('tbody tr')) return;
    ev.preventDefault();
    const opciones = [{ texto: t('galibos.tabla.anadir'), accion: () => this.aplicarColeccion((c) => anadirPunto(c, this.indice)) }];
    if (this.galibo.puntos.length > PUNTOS_MINIMOS) opciones.push({ texto: t('galibos.tabla.quitar'), accion: () => this.aplicarColeccion((c) => quitarUltimoPunto(c, this.indice)) });
    this.menu.abrir(ev.clientX, ev.clientY, opciones);
  }

  // --- Selection of a point ---

  /** The point of the row of the element, if it is in one. */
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

  /** Highlights a point in the table and in the drawing, without repainting the table (which would lose the focus). */
  private seleccionar(punto: number | null): void {
    if (punto === this.seleccionado) return;
    this.seleccionado = punto;
    this.pintarDibujo();
    for (const fila of this.tabla.querySelectorAll<HTMLElement>('tr[data-punto]')) fila.classList.toggle('seleccionada', Number(fila.dataset.punto) === punto);
  }

  // --- Painting ---

  private pintar(): void {
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.foco;
    const problemas = problemasColeccion(this.coleccion);
    const delTipo = this.delTipo;
    this.selector.bloquear(this.soloLectura);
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
      if (this.seleccionado !== null && this.seleccionado >= puntosCompletos(this.galibo.puntos, this.galibo.tipo).length) this.seleccionado = null; // the last one may be the deduced axis point
      this.pintarDibujo();
      vaciar(this.tabla);
      this.tabla.append(this.tablaPuntos(problemas));
      this.reglas.pintar(this.coleccion, this.indice, problemas);
    }
    this.pintarProblemas(problemas.filter((p) => !((PROBLEMAS_EN_PUNTO.has(p.codigo) || PROBLEMAS_EN_REGLAS.has(p.codigo)) && p.donde.galibo === this.indice)));
    this.aplicarModo();
    if (foco) this.raiz.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`)?.focus();
  }

  /** In read-only mode, the edit and save buttons are disabled and the points table and the rules can no longer be written. */
  private aplicarModo(): void {
    const lectura = this.soloLectura;
    this.avisoLectura.hidden = !lectura;
    for (const b of this.raiz.querySelectorAll<HTMLButtonElement>('.fila-barra button[data-accion]')) {
      if (lectura && b.dataset.accion !== 'abrir') b.disabled = true;
      else if (!lectura && ['nueva', 'guardar', 'guardarComo'].includes(b.dataset.accion ?? '')) b.disabled = false;
    }
    for (const zona of [this.tabla, this.reglas.elemento, this.vacio]) bloquearEdicion(zona, lectura);
  }

  private pintarDibujo(): void {
    const rango = rangoDeDibujo(this.galibo.tipo);
    this.dibujo.fijarRango(rango);
    this.dibujo.pintar((vista) => dibujarGalibo(this.galibo.puntos, this.galibo.tipo, this.seleccionado, vista, rango, { titulo: t('galibos.dibujo', { galibo: this.galibo.nombre }), ejeB: t('galibos.tabla.ejeB'), ejeH: t('galibos.tabla.ejeH') }));
  }

  /** The points table of the gauge, with the cells and rows that have problems marked. */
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
    // The axis point, which closes the contour, is deduced from the PT: it is shown, but not edited.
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
   * The problems that have no cell to be flagged on (a gauge without a name or repeated, with fewer than two points, or a problem of another gauge):
   * they only appear if there are any, with a red background. Those of a cell are seen in it.
   */
  private pintarProblemas(sinCelda: readonly Problema[]): void {
    vaciar(this.problemas);
    this.problemas.hidden = sinCelda.length === 0;
    if (sinCelda.length === 0) return;
    // Problems that repeat (a gauge with the thirteen basic data unwritten) appear once, with their count.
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

  /** Where a problem is, in words: the gauge and, if there is one, the point. */
  private ubicacion(p: Problema): string {
    if (p.donde.galibo === undefined) return t('problemas.enColeccion');
    const nombre = this.coleccion.galibos[p.donde.galibo]?.nombre.trim() || String(p.donde.galibo + 1);
    return p.donde.punto === undefined ? nombre : `${nombre} › ${t('galibos.tabla.punto', { n: p.donde.punto + 1 })}`;
  }
}
