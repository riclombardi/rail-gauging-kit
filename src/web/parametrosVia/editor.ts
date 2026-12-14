// Editor of a track parameter collection (SPEC.md, section 6). The collection has one or several groups of values, which are chosen, renamed,
// duplicated and removed with the groups dropdown; the chosen one is edited: a table with one parameter per row (fixed: those of the catalogue, with
// their description and symbol), the track type and the side in the columns, one row per speed segment and the merged cells calculated by
// `disposicion`. Each gesture calls a core edit; the table is repainted whole after every change, recovering the focus of the field the person was
// in.
import { formatearNumero, leerNumero, numeroCompleto, numeroConMinimoDecimales } from '../../core/formato';
import { Historial } from '../../core/historial';
import { definicionDe, ordenEnCatalogo } from '../../core/parametrosVia/catalogo';

/**
 * Fixed column widths, in pixels: the table does not change when the window is enlarged, and stays centred. The description of a group is somewhat
 * wider than that of its parameters (about 4/3).
 */
// group: 4/5 of the earlier 150 px; speed: without the split and merge buttons, which are in the context menu of the segment; value: 5/6 of the
// earlier 100 px. parameter: 3/4 of the earlier 160 px, now without the dependency buttons.
const ANCHO = { grupo: 120, descripcion: 110, parametro: 120, velocidad: 118, valor: 83 } as const;
/** Widths of the safety factor tables, narrower than that of the parameters. */
const ANCHO_SEGURIDAD = { descripcion: 150, simbolo: 84, direccion: 76, valor: 92, descripcionPantografo: 140 } as const;
import {
  activarDependencia,
  cambiarHasta,
  cambiarIncluido,
  cambiarDescripcion,
  grupoNuevo,
  dividirTramo,
  ErrorEdicion,
  escribirK,
  escribirKPantografo,
  escribirValor,
  nodoEn,
  puedeUnirConSiguiente,
  separarLado,
  unirRamaConSiguiente,
  unirTramoConAnterior,
} from '../../core/parametrosVia/edicion';
import { conExtensionColeccion, EXTENSION_COLECCION, leerColeccion, serializarColeccion, type ErrorFichero } from '../../core/parametrosVia/fichero';
import { fijarNivelCambiaValores, fijarNivelTipoVia, NIVELES_TIPO_VIA, nivelTipoVia } from '../../core/parametrosVia/niveles';
import { cambiarGrupo, duplicarGrupo, quitarGrupo, renombrarGrupo } from '../../core/parametrosVia/grupos';
import {
  DIRECCIONES_K,
  esNodoLista,
  PUNTOS_K,
  VERSION_ESQUEMA,
  type ColeccionParametrosVia,
  type DireccionK,
  type GrupoParametrosVia,
  type Nodo,
  type NodoLista,
  type PuntoK,
} from '../../core/parametrosVia/modelo';
import { disposicion, type DisposicionParametro, type FilaTramo, type Rectangulo } from '../../core/parametrosVia/rejilla';
import { esValorValido, PROBLEMAS_EN_CELDA, problemasColeccion, problemasGrupo, type Paso, type Problema } from '../../core/parametrosVia/validacion';
import { esErrorPlataforma, type FiltroFicheros, type Plataforma } from '../../plataforma/plataforma';
import { el, vaciar } from '../dom';
import { separadorDecimal, t } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';
import { bloquearEdicion } from '../componentes/soloLectura';
import { SelectorGrupo } from '../componentes/selectorGrupo';
import { soloLectura, type Modo } from '../modo';
import { simboloDe, simboloK, simboloKPantografo, simboloMath } from './simbolo';

/** A text from the translations with the symbols h_CR and h_c0 (written `hCR` and `hc0`) in mathematical notation, as in the gauges. */
function conSimbolosDeAltura(texto: string): (Node | string)[] {
  return texto.split(/(hCR|hc0)/).map((trozo) => {
    if (trozo === 'hCR') return simboloMath('h', 'CR', 'hCR');
    if (trozo === 'hc0') return simboloMath('h', 'c0', 'hc0');
    return trozo;
  });
}

type Cambio = (c: GrupoParametrosVia) => GrupoParametrosVia;
type CambioColeccion = (c: ColeccionParametrosVia) => ColeccionParametrosVia;

/** An option of the context menu. `marcada` flags the current one in a list of options; `confirmar` is the question asked before applying a change that loses values. */
interface OpcionMenu {
  texto: string;
  cambio: Cambio;
  marcada?: boolean;
  confirmar?: string;
}

/** What a context menu can have: options, group titles and separators. */
type EntradaMenu = OpcionMenu | { titulo: string } | { separador: true };

/** File types of the dialogs, in the current language. */
const filtros = (): FiltroFicheros[] => [{ nombre: t('fichero.filtro'), extensiones: [EXTENSION_COLECCION] }];
/** When opening, any JSON as well, for collections saved before the double extension. */
const filtrosAbrir = (): FiltroFicheros[] => [...filtros(), { nombre: t('fichero.filtroJson'), extensiones: ['json'] }];

/** Number of a cell or a segment, with the decimal separator of the language. */
const numero = (valor: number | null) => numeroCompleto(valor, separadorDecimal());
/** Minimum decimals of the values in metres: 0,02 is seen as «0,020», and 0,0125 keeps all its own. */
const DECIMALES_METROS = 3;

function nombreDeFichero(ruta: string): string {
  return ruta.split(/[\\/]/).at(-1) ?? ruta;
}

function textoErrorFichero(e: ErrorFichero): string {
  return t(`fichero.${e.codigo}`, e as unknown as Record<string, string>);
}

/**
 * What the editor cannot lose when the interface is rebuilt (for example, when the language changes): the collection with its history, the chosen
 * group and the file it comes from.
 */
export interface EstadoEditor {
  historial: Historial<ColeccionParametrosVia>;
  /** Position of the group in view. It belongs to the interface, not to the file: undo does not change it, unless that group disappears. */
  grupo: number;
  ruta: string | null;
  /** The name of the default collection the application starts with, which is shown while there is no file; null as soon as another one is created or opened. */
  nombrePorDefecto: string | null;
  /** Content of the file when it was opened or last saved, to know whether there are changes. */
  guardada: string;
}

/** Starting state: the default collection, without a file and without changes, at its first group. */
export function estadoInicialEditor(ejemplo: ColeccionParametrosVia, nombrePorDefecto: string): EstadoEditor {
  return { historial: new Historial(ejemplo), grupo: 0, ruta: null, nombrePorDefecto, guardada: serializarColeccion(ejemplo) };
}

export class EditorParametrosVia implements Seccion {
  readonly id = 'parametrosVia';
  /** Cuts off the document listeners when the editor is unmounted. */
  private readonly oyentes = new AbortController();
  private menu: HTMLElement | null = null;
  private temporizadorAviso: number | undefined;
  private pintadoPendiente = false;
  /** The speed segments with problems of the group in view, as `parameter|criterion|segment`, to paint them red. */
  private tramosConProblemas = new Set<string>();

  private readonly ficheroAbierto = el('span', { class: 'fichero-abierto' });
  private readonly selectorGrupo = new SelectorGrupo({
    elegir: (i) => this.elegirGrupo(i),
    renombrar: (nombre) => this.aplicarColeccion((c) => renombrarGrupo(c, this.indiceGrupo, nombre)),
    duplicar: () => this.duplicarGrupo(),
    quitar: () => void this.quitarGrupo(),
  }, 'grupo', { nombre: t('barra.nombreGrupo'), lista: t('barra.listaGrupos'), duplicar: t('barra.duplicarGrupo'), quitar: t('barra.quitarGrupo') });
  private readonly descripcion = el('input', { type: 'text', id: 'descripcion-grupo', class: 'descripcion-grupo', 'aria-label': t('barra.descripcionGrupo') });
  private readonly estado = el('span', { class: 'estado-fichero', role: 'status' });
  private readonly botonDeshacer = el('button', { type: 'button', 'data-accion': 'deshacer', title: t('barra.atajoDeshacer') }, t('barra.deshacer'));
  private readonly botonRehacer = el('button', { type: 'button', 'data-accion': 'rehacer', title: t('barra.atajoRehacer') }, t('barra.rehacer'));
  private readonly aviso = el('p', { class: 'aviso', role: 'alert' });
  private readonly avisoLectura = el('p', { class: 'ayuda' }, t('modo.avisoSoloLectura'));
  private readonly contenedorTabla = el('div', { class: 'marco-tabla' });
  private readonly contenedorSeguridad = el('div', { class: 'seguridad' });
  private readonly problemas = el('section', { class: 'problemas', 'aria-label': t('problemas.titulo') });

  constructor(
    private readonly raiz: HTMLElement,
    private readonly plataforma: Plataforma,
    /** The editor works on this object, which outlives it: a new editor continues where the previous one left off. */
    private readonly e: EstadoEditor,
    /** The current working mode: in the normal one, the track parameters are read-only. */
    private readonly modo: () => Modo,
  ) {}

  private get soloLectura(): boolean {
    return soloLectura(this.modo());
  }

  /** On switching to this section, the mode may have changed. */
  alMostrar(): void {
    this.pintar();
  }

  /** Only with the section in view does it respond to the keyboard and set the window title. */
  private get visible(): boolean {
    return !this.raiz.hidden;
  }

  /** The open file or, if there is none, «New collection». */
  private get nombreFichero(): string {
    return this.e.ruta ? nombreDeFichero(this.e.ruta) : (this.e.nombrePorDefecto ?? t('barra.nuevaColeccion'));
  }

  tituloVentana(): string {
    return this.nombreFichero;
  }

  /** When closing the application, it asks if there are unsaved changes. */
  async puedeCerrar(): Promise<boolean> {
    return !this.modificada || this.plataforma.preguntar(t('preguntas.cerrar'), t('preguntas.titulo'));
  }

  desmontar(): void {
    this.oyentes.abort();
    this.cerrarMenu();
    window.clearTimeout(this.temporizadorAviso);
    vaciar(this.raiz);
  }

  private get coleccion(): ColeccionParametrosVia {
    return this.e.historial.valor;
  }

  /** The chosen group, which still exists even if undo has removed groups. */
  private get indiceGrupo(): number {
    return Math.min(this.e.grupo, this.coleccion.grupos.length - 1);
  }

  private get grupo(): GrupoParametrosVia {
    return this.coleccion.grupos[this.indiceGrupo]!;
  }

  private get modificada(): boolean {
    return serializarColeccion(this.coleccion) !== this.e.guardada;
  }

  montar(): void {
    const boton = (accion: string, texto: string, titulo?: string) => el('button', { type: 'button', 'data-accion': accion, title: titulo }, texto);
    // Two lines: at the top, the buttons; below, the group and its description.
    const botones = el(
      'div',
      { class: 'fila-barra', role: 'toolbar', 'aria-label': t('secciones.parametrosVia') },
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
      el('label', { for: 'nombre-grupo' }, t('barra.grupo')),
      this.selectorGrupo.elemento,
      el('label', { for: 'descripcion-grupo', class: 'etiqueta-separada' }, t('barra.descripcion')),
      this.descripcion,
    );
    const barra = el('div', { class: 'barra' }, botones, datos);
    this.raiz.append(
      el('header', { class: 'cabecera-seccion' }, el('h1', {}, t('secciones.parametrosVia')), this.ficheroAbierto),
      barra,
      this.avisoLectura,
      this.aviso,
      this.contenedorTabla,
      this.contenedorSeguridad,
      this.problemas,
    );
    barra.addEventListener('click', (ev) => this.alPulsarBarra(ev.target as HTMLElement));
    this.descripcion.addEventListener('change', () => this.aplicar((c) => cambiarDescripcion(c, this.descripcion.value.trim())));
    this.contenedorTabla.addEventListener('change', (ev) => this.alCambiarCampo(ev.target as HTMLElement));
    this.contenedorTabla.addEventListener('click', (ev) => this.alPulsarTabla(ev.target as HTMLElement));
    this.contenedorSeguridad.addEventListener('change', (ev) => this.alCambiarSeguridad(ev.target as HTMLElement));
    this.contenedorTabla.addEventListener('contextmenu', (ev) => this.alMenuContextual(ev));
    const { signal } = this.oyentes;
    document.addEventListener('keydown', (ev) => this.alTeclear(ev), { signal });
    document.addEventListener('pointerdown', (ev) => {
      if (this.menu && !this.menu.contains(ev.target as Node)) this.cerrarMenu();
    }, { signal });
    this.pintar();
  }

  // --- Changes ---

  /** Applies an edit to the chosen group; if it is not valid, it notifies and leaves everything as it was. */
  private aplicar(cambio: Cambio): void {
    this.aplicarColeccion((c) => cambiarGrupo(c, this.indiceGrupo, cambio));
  }

  /** Applies an edit to the collection; returns whether it was done. */
  private aplicarColeccion(cambio: CambioColeccion): boolean {
    if (this.soloLectura) return false;
    let hecho = false;
    try {
      this.e.historial.hacer(cambio(this.coleccion));
      hecho = true;
    } catch (e) {
      if (!(e instanceof ErrorEdicion)) throw e;
      this.avisar(t(`edicion.${e.codigo}`, { detalle: e.detalle ?? '' }));
    }
    this.programarPintado();
    return hecho;
  }

  // --- Groups ---

  private elegirGrupo(i: number): void {
    this.e.grupo = i;
    this.pintar();
  }

  /** Duplicates the chosen group, switches to the copy and leaves its name ready to be changed. */
  private duplicarGrupo(): void {
    const i = this.indiceGrupo;
    if (!this.aplicarColeccion((c) => duplicarGrupo(c, i))) return;
    this.e.grupo = i + 1;
    this.pintar();
    this.selectorGrupo.editarNombre();
  }

  private async quitarGrupo(): Promise<void> {
    const i = this.indiceGrupo;
    if (!(await this.plataforma.preguntar(t('preguntas.quitarGrupo', { grupo: this.grupo.nombre }), t('preguntas.titulo')))) return;
    if (this.aplicarColeccion((c) => quitarGrupo(c, i))) this.e.grupo = Math.max(0, i - 1);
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

  private async nueva(): Promise<void> {
    if (!(await this.seguirSiHayCambios())) return;
    this.e.historial.reiniciar({ version_esquema: VERSION_ESQUEMA, grupos: [grupoNuevo(t('barra.grupoInicial'))] });
    this.e.grupo = 0;
    this.e.ruta = null;
    this.e.nombrePorDefecto = null;
    this.e.guardada = '';
    this.pintar();
  }

  private async abrir(): Promise<void> {
    if (!(await this.seguirSiHayCambios())) return;
    try {
      const ruta = await this.plataforma.elegirParaAbrir(t('fichero.tituloAbrir'), filtrosAbrir());
      if (!ruta) return;
      const lectura = leerColeccion(await this.plataforma.leer(ruta));
      if (!lectura.ok) {
        this.avisar([t('fichero.noSePudoAbrir'), ...lectura.errores.map(textoErrorFichero)].join(' '));
        return;
      }
      this.e.historial.reiniciar(lectura.coleccion);
      this.e.grupo = 0;
      this.e.ruta = ruta;
      this.e.nombrePorDefecto = null;
      this.e.guardada = serializarColeccion(lectura.coleccion);
      this.pintar();
    } catch (e) {
      this.errorDePlataforma(e, 'fichero.noSePudoLeer');
    }
  }

  private async guardar(comoNuevo: boolean): Promise<void> {
    try {
      const sugerido = conExtensionColeccion(this.coleccion.grupos[0]?.nombre.trim() || 'coleccion');
      // The double extension is ensured in the name chosen in the dialog; a file that is already open keeps its own.
      const elegida = comoNuevo || !this.e.ruta ? await this.plataforma.elegirParaGuardar(t('fichero.tituloGuardar'), sugerido, filtros()) : null;
      const ruta = elegida ? conExtensionColeccion(elegida) : comoNuevo ? null : this.e.ruta;
      if (!ruta) return;
      const contenido = serializarColeccion(this.coleccion);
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
    if (!this.visible) return;
    if (ev.key === 'Escape') this.cerrarMenu();
    if (this.soloLectura || !(ev.ctrlKey || ev.metaKey)) return;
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
    if (!(destino instanceof HTMLInputElement)) return;
    const { accion, param = '' } = destino.dataset;
    if (accion === 'valor') this.alCambiarValor(destino, param);
    else if (accion === 'hasta') this.alCambiarHasta(destino, param);
  }

  private alCambiarValor(campo: HTMLInputElement, param: string): void {
    const numero = leerNumero(campo.value);
    if (numero === 'invalido' || numero === null) {
      this.avisar(t(numero === null ? 'valores.vacio' : 'valores.noEsNumero'));
      this.programarPintado();
      return;
    }
    const camino = JSON.parse(campo.dataset.camino ?? '[]') as Paso[];
    this.aplicar((c) => escribirValor(c, param, camino, numero));
  }

  private alCambiarHasta(campo: HTMLInputElement, param: string): void {
    const numero = leerNumero(campo.value);
    if (numero === 'invalido' || numero === null || !Number.isInteger(numero)) {
      this.avisar(t(numero === null ? 'valores.vacio' : numero === 'invalido' ? 'valores.noEsNumero' : 'valores.tramoEntero'));
      this.programarPintado();
      return;
    }
    const { criterio = '', tramo = '0' } = campo.dataset;
    this.aplicar((c) => cambiarHasta(c, param, criterio, Number(tramo), numero));
  }

  private alCambiarSeguridad(destino: HTMLElement): void {
    if (!(destino instanceof HTMLInputElement)) return;
    const numero = leerNumero(destino.value);
    if (numero === 'invalido' || numero === null) {
      this.avisar(t(numero === null ? 'valores.vacio' : 'valores.noEsNumero'));
      this.programarPintado();
      return;
    }
    const { accion, direccion, punto } = destino.dataset;
    if (accion === 'k') this.aplicar((c) => escribirK(c, direccion as DireccionK, punto as PuntoK, numero));
    else if (accion === 'kPantografo') this.aplicar((c) => escribirKPantografo(c, numero));
  }

  private alPulsarTabla(destino: HTMLElement): void {
    const boton = destino.closest<HTMLButtonElement>('button[data-accion]');
    if (!boton) return;
    const { accion, param = '', criterio = '', tramo = '0' } = boton.dataset;
    const k = Number(tramo);
    if (accion === 'incluido') this.aplicar((c) => cambiarIncluido(c, param, criterio, k, boton.dataset.incluido !== 'true'));
  }

  // --- Cell menu ---

  /**
   * The menu of a value cell. First, how many values the parameter has according to the track type (one for the six cells, two or three), with the
   * current one marked. Then, link the inside and the outside of the cell (which start sharing a value) or unlink them, and split the parameter into
   * speed bands if it does not have them yet.
   */
  private opcionesDeCelda(param: string, camino: readonly Paso[]): EntradaMenu[] {
    const p = this.grupo.parametros.find((x) => x.id === param);
    if (!p) return [];
    const nivel = nivelTipoVia(p);
    const entradas: EntradaMenu[] = [{ titulo: t('menu.valoresParametro') }];
    for (const n of NIVELES_TIPO_VIA) {
      entradas.push({
        texto: t(`menu.nivel.${n}`), marcada: nivel === n, cambio: (c) => fijarNivelTipoVia(c, param, n),
        ...(nivel !== n && fijarNivelCambiaValores(this.grupo, param, n) ? { confirmar: t('preguntas.perderNivel', { parametro: param }) } : {}),
      });
    }
    entradas.push({ separador: true });
    const pasoLado = camino.findIndex((paso) => 'rama' in paso && paso.criterio === 'lado');
    if (pasoLado === -1) {
      entradas.push({ texto: t('menu.desvincularLado'), cambio: (c) => separarLado(c, param, camino) });
    } else {
      const prefijo = camino.slice(0, pasoLado);
      if (puedeUnirConSiguiente(nodoEn(p.arbol, prefijo) as NodoLista, 0)) entradas.push({ texto: t('menu.vincularLado'), cambio: (c) => unirRamaConSiguiente(c, param, prefijo, 0) });
    }
    return entradas;
  }

  /**
   * The menu of the speed cell. If the parameter does not depend on the speed, it splits it into bands (two segments); if it does, it splits the
   * segment of the cell in two and, if it is not the first one, merges it with the previous one.
   */
  private opcionesDeTramo(celda: HTMLElement): EntradaMenu[] {
    const { param = '', criterio = '', tramo = '0' } = celda.dataset;
    if (criterio === '') return [{ texto: t('menu.franjasVelocidad'), cambio: (c) => activarDependencia(c, param, 'V') }];
    const k = Number(tramo);
    const opciones: OpcionMenu[] = [{ texto: t('tabla.dividirTramo'), cambio: (c) => dividirTramo(c, param, criterio, k) }];
    if (k > 0) opciones.push({ texto: t('tabla.unirTramo'), cambio: (c) => unirTramoConAnterior(c, param, criterio, k) });
    return opciones;
  }

  private alMenuContextual(ev: MouseEvent): void {
    const destino = ev.target as HTMLElement;
    const tramo = destino.closest<HTMLElement>('td.v[data-param]');
    const celda = destino.closest<HTMLElement>('td.valor');
    if (this.soloLectura || (!tramo && !celda)) return;
    ev.preventDefault();
    const campo = celda?.querySelector<HTMLInputElement>('input');
    const opciones = tramo ? this.opcionesDeTramo(tramo) : campo ? this.opcionesDeCelda(campo.dataset.param ?? '', JSON.parse(campo.dataset.camino ?? '[]') as Paso[]) : [];
    this.cerrarMenu();
    const menu = el('div', { class: 'menu', role: 'menu' });
    for (const entrada of opciones) {
      if ('titulo' in entrada) {
        menu.append(el('p', { class: 'menu-titulo' }, entrada.titulo));
      } else if ('separador' in entrada) {
        menu.append(el('hr', { class: 'menu-separador' }));
      } else {
        const boton = el('button', { type: 'button', role: entrada.marcada === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': entrada.marcada === undefined ? undefined : String(entrada.marcada) }, entrada.texto);
        boton.addEventListener('click', () => {
          this.cerrarMenu();
          void this.aplicarOpcion(entrada);
        });
        menu.append(boton);
      }
    }
    menu.style.left = `${ev.clientX}px`;
    menu.style.top = `${ev.clientY}px`;
    document.body.append(menu);
    this.menu = menu;
    menu.querySelector('button')?.focus();
  }

  /** Applies the chosen option; if it loses values, it asks first. */
  private async aplicarOpcion(opcion: OpcionMenu): Promise<void> {
    if (opcion.confirmar && !(await this.plataforma.preguntar(opcion.confirmar, t('preguntas.titulo')))) return;
    this.aplicar(opcion.cambio);
  }

  private cerrarMenu(): void {
    this.menu?.remove();
    this.menu = null;
  }

  // --- Painting ---

  private pintar(): void {
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.foco;
    const raizFoco = this.raiz;
    const c = this.grupo;
    this.selectorGrupo.bloquear(this.soloLectura);
    this.selectorGrupo.pintar(this.coleccion.grupos.map((g) => g.nombre), this.indiceGrupo);
    if (document.activeElement !== this.descripcion) this.descripcion.value = c.descripcion;
    this.ficheroAbierto.textContent = this.nombreFichero;
    this.estado.textContent = this.modificada ? t('barra.cambiosSinGuardar') : '';
    this.estado.classList.toggle('con-cambios', this.modificada);
    this.botonDeshacer.disabled = !this.e.historial.puedeDeshacer;
    this.botonRehacer.disabled = !this.e.historial.puedeRehacer;
    if (this.visible) document.title = `${this.tituloVentana()} · ${t('app.nombre')}`;
    vaciar(this.contenedorTabla);
    const problemas = [...problemasColeccion(this.coleccion), ...problemasGrupo(c)];
    this.tramosConProblemas = this.tramosDe(problemas);
    const tabla = this.tabla(c);
    this.contenedorTabla.append(tabla);
    // The safety tables, together, occupy exactly the width of the parameters one (plus their two borders).
    this.contenedorSeguridad.style.width = `calc(${tabla.style.width} + 2px)`;
    vaciar(this.contenedorSeguridad);
    this.contenedorSeguridad.append(this.tablaK(c), this.tablaKPantografo(c));
    this.pintarProblemas(c, problemas.filter((p) => !PROBLEMAS_EN_CELDA.has(p.codigo)));
    this.aplicarModo();
    if (foco) raizFoco.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`)?.focus();
  }

  /** In read-only mode, the edit and save buttons are disabled and the tables and the description can no longer be written. */
  private aplicarModo(): void {
    const lectura = this.soloLectura;
    this.avisoLectura.hidden = !lectura;
    for (const b of this.raiz.querySelectorAll<HTMLButtonElement>('.fila-barra button[data-accion]')) {
      if (lectura && b.dataset.accion !== 'abrir') b.disabled = true;
      else if (!lectura && ['nueva', 'guardar', 'guardarComo'].includes(b.dataset.accion ?? '')) b.disabled = false;
    }
    this.descripcion.readOnly = lectura;
    for (const zona of [this.contenedorTabla, this.contenedorSeguridad]) bloquearEdicion(zona, lectura);
  }

  private tabla(c: GrupoParametrosVia): HTMLTableElement {
    const d = disposicion(c);
    const niveles = Math.max(1, d.cabeceras.length);
    const columnas = d.columnas.length;
    const filasCabecera = d.cabeceras.length > 0
      ? d.cabeceras.map((fila, nivel) => el('tr', {},
          nivel === 0 && el('th', { class: 'th-descripcion', rowspan: niveles, colspan: 2 }, t('tabla.descripcion')),
          nivel === 0 && el('th', { class: 'th-parametro', rowspan: niveles }, t('tabla.parametro')),
          nivel === 0 && el('th', { class: 'th-v', rowspan: niveles }, d.criteriosTramos.map((x) => `${t(`criterios.nombre.${x.id}`)} (${x.unidad})`).join(', ')),
          ...fila.map((celda) => el('th', { colspan: celda.columnas }, t(`criterios.valores.${celda.valor}`)))))
      : [el('tr', {}, el('th', { class: 'th-descripcion', colspan: 2 }, t('tabla.descripcion')), el('th', { class: 'th-parametro' }, t('tabla.parametro')), el('th', { class: 'th-v' }), el('th', {}, ''))];
    const cuerpo = el('tbody');
    const ordenados = [...d.parametros].sort((a, b) => ordenEnCatalogo(a.parametro.id) - ordenEnCatalogo(b.parametro.id));
    const descripciones = this.celdasDescripcion(ordenados);
    for (const dp of ordenados) cuerpo.append(...this.filasParametro(dp, columnas, descripciones.get(dp.parametro.id) ?? []));
    const anchoDe = (ancho: number) => el('col', { style: `width: ${ancho}px` });
    const columnasFijas = el('colgroup', {},
      anchoDe(ANCHO.grupo), anchoDe(ANCHO.descripcion), anchoDe(ANCHO.parametro), anchoDe(ANCHO.velocidad),
      ...Array.from({ length: Math.max(1, columnas) }, () => anchoDe(ANCHO.valor)));
    const ancho = ANCHO.grupo + ANCHO.descripcion + ANCHO.parametro + ANCHO.velocidad + Math.max(1, columnas) * ANCHO.valor;
    return el('table', { class: 'tabla-parametros tabla-via', style: `width: ${ancho}px` }, columnasFijas, el('thead', {}, ...filasCabecera), cuerpo);
  }

  /**
   * A safety factor table, with its columns and its header, inside a rounded frame like that of the parameters table. The given widths are minimums:
   * with `elastica`, the frame takes the space left by the other table and the columns share the surplus proportionally.
   */
  private tablaSeguridad(anchos: readonly number[], cabecera: readonly HTMLElement[], filas: readonly HTMLTableRowElement[], elastica: boolean): HTMLElement {
    const ancho = anchos.reduce((suma, a) => suma + a, 0);
    const tabla = el('table', { class: 'tabla-parametros tabla-seguridad', style: `width: 100%; min-width: ${ancho}px` },
      el('colgroup', {}, ...anchos.map((a) => el('col', { style: `width: ${a}px` }))),
      el('thead', {}, el('tr', {}, ...cabecera)),
      el('tbody', {}, ...filas));
    const estilo = elastica ? `flex: 1 1 ${ancho + 2}px` : `flex: 0 0 ${ancho + 2}px`;
    return el('div', { class: 'marco-tabla marco-seguridad', style: estilo }, tabla);
  }

  private campoSeguridad(valor: number, datos: Record<string, string>, etiqueta: string): HTMLTableCellElement {
    const invalido = !esValorValido(valor);
    return el('td', { class: `valor${invalido ? ' invalida' : ''}`, title: invalido ? t('edicion.valor_no_positivo') : formatearNumero(valor, 6, separadorDecimal()) },
      el('input', { type: 'text', inputmode: 'decimal', size: 6, value: numero(valor), 'aria-label': etiqueta, ...datos }));
  }

  /** K: description and symbol merged over the two rows (lateral and vertical), and one value per point of the contour. */
  private tablaK(c: GrupoParametrosVia): HTMLElement {
    const nombrePunto = (p: PuntoK) => t(`seguridad.k.puntos.${p}`);
    const filas = DIRECCIONES_K.map((direccion, f) => {
      const fila = el('tr', { class: f === 0 ? 'primera' : '' });
      if (f === 0) {
        fila.append(
          el('td', { class: 'descripcion', rowspan: DIRECCIONES_K.length }, t('seguridad.k.descripcion')),
          el('td', { class: 'parametro', rowspan: DIRECCIONES_K.length }, el('span', { class: 'simbolo' }, simboloK())));
      }
      fila.append(el('td', { class: 'direccion' }, t(`seguridad.k.direcciones.${direccion}`)));
      for (const punto of PUNTOS_K) {
        const etiqueta = t('seguridad.k.valorDe', { direccion: t(`seguridad.k.direcciones.${direccion}`), punto: nombrePunto(punto).replace('\n', ' ') });
        fila.append(this.campoSeguridad(c.seguridad.K[direccion][punto], { 'data-accion': 'k', 'data-direccion': direccion, 'data-punto': punto, 'data-foco': `k:${direccion}:${punto}` }, etiqueta));
      }
      return fila;
    });
    const cabecera = [
      el('th', { class: 'th-descripcion' }, t('seguridad.k.cabeceraDescripcion')),
      el('th', {}, t('seguridad.k.cabeceraSimbolo')),
      el('th', {}, t('seguridad.k.cabeceraDireccion')),
      ...PUNTOS_K.map((p) => el('th', { class: 'th-punto' }, ...conSimbolosDeAltura(nombrePunto(p)))),
    ];
    const { descripcion, simbolo, direccion, valor } = ANCHO_SEGURIDAD;
    return this.tablaSeguridad([descripcion, simbolo, direccion, ...PUNTOS_K.map(() => valor)], cabecera, filas, true);
  }

  /** k': a single cell with its value. */
  private tablaKPantografo(c: GrupoParametrosVia): HTMLElement {
    const fila = el('tr', { class: 'primera' },
      el('td', { class: 'descripcion' }, t('seguridad.kPantografo.descripcion')),
      el('td', { class: 'parametro' }, el('span', { class: 'simbolo' }, simboloKPantografo())),
      this.campoSeguridad(c.seguridad.k_pantografo, { 'data-accion': 'kPantografo', 'data-foco': 'kPantografo' }, t('seguridad.kPantografo.valor')));
    const cabecera = [
      el('th', { class: 'th-descripcion' }, t('seguridad.kPantografo.cabeceraDescripcion')),
      el('th', {}, t('seguridad.kPantografo.cabeceraSimbolo')),
      el('th', {}, t('seguridad.kPantografo.cabeceraValor')),
    ];
    const { descripcionPantografo, simbolo, valor } = ANCHO_SEGURIDAD;
    return this.tablaSeguridad([descripcionPantografo, simbolo, valor], cabecera, [fila], false);
  }

  /**
   * Description cells of each parameter, in two columns. A parameter without a group occupies both with its description. In a group (consecutive
   * parameters of the catalogue with a common description), the first one carries the group cell, which spans the rows of all of them, and each one
   * its description to the right.
   */
  private celdasDescripcion(ordenados: readonly DisposicionParametro[]): Map<string, HTMLTableCellElement[]> {
    const filasDe = (dp: DisposicionParametro) => (dp.problema ? 1 : Math.max(1, dp.filas));
    const grupoDe = (dp: DisposicionParametro | undefined) => (dp ? definicionDe(dp.parametro.id)?.grupo : undefined);
    const resultado = new Map<string, HTMLTableCellElement[]>();
    ordenados.forEach((dp, i) => {
      const id = dp.parametro.id;
      const descripcion = t(`parametrosVia.descripcion.${id}`);
      const grupo = grupoDe(dp);
      if (!grupo) {
        resultado.set(id, [el('td', { class: 'descripcion', colspan: 2, rowspan: filasDe(dp) }, descripcion)]);
        return;
      }
      const celdas: HTMLTableCellElement[] = [];
      if (grupoDe(ordenados[i - 1]) !== grupo) {
        let filas = 0;
        for (let j = i; j < ordenados.length && grupoDe(ordenados[j]) === grupo; j++) filas += filasDe(ordenados[j]!);
        celdas.push(el('td', { class: 'descripcion-grupo', rowspan: filas }, t(`parametrosVia.grupos.${grupo}`)));
      }
      celdas.push(el('td', { class: 'descripcion-sub', rowspan: filasDe(dp) }, descripcion));
      resultado.set(id, celdas);
    });
    return resultado;
  }

  private filasParametro(dp: DisposicionParametro, columnas: number, descripcion: readonly HTMLTableCellElement[]): HTMLTableRowElement[] {
    const id = dp.parametro.id;
    const celdaParametro = this.celdaParametro(dp);
    if (dp.problema) {
      return [el('tr', { class: 'primera' }, ...descripcion, celdaParametro, el('td', { class: 'v sin-tramos' }, t('tabla.sinTramos')),
        el('td', { class: 'no-representable', colspan: columnas }, t(`tabla.${dp.problema}`)))];
    }
    return Array.from({ length: dp.filas }, (_, f) => {
      const fila = el('tr', { class: `${f === 0 ? 'primera' : ''}${dp.filas > 1 ? ' con-tramos' : ''}`.trim() });
      if (f === 0) fila.append(...descripcion, celdaParametro);
      fila.append(this.celdaTramo(dp, f));
      for (const r of dp.rectangulos.filter((x) => x.fila === f).sort((a, b) => a.columna - b.columna)) fila.append(this.celdaValor(id, r));
      return fila;
    });
  }

  /** The symbol of the parameter and its unit. */
  private celdaParametro(dp: DisposicionParametro): HTMLTableCellElement {
    const p = dp.parametro;
    const unidad = definicionDe(p.id)?.unidad;
    return el('td', { class: 'parametro', rowspan: Math.max(1, dp.filas) },
      el('div', { class: 'linea-simbolo' },
        el('span'),
        el('span', { class: 'simbolo' }, simboloDe(p.id)),
        el('span', { class: 'unidad' }, unidad ? t(`parametrosVia.unidades.${unidad}`) : '')));
  }

  private celdaTramo(dp: DisposicionParametro, f: number): HTMLTableCellElement {
    const criterio = dp.criterioTramos;
    const tramo: FilaTramo | undefined = dp.tramos[f];
    if (!criterio || !tramo) return el('td', { class: 'v sin-tramos', 'data-param': dp.parametro.id }, t('tabla.sinTramos'));
    const datos = { 'data-param': dp.parametro.id, 'data-criterio': criterio, 'data-tramo': f };
    const final = tramo.hasta === null
      ? [el('span', { class: 'op' }, '<'), el('span', { class: 'infinito', title: t('tabla.tramoFinal') }, '∞')]
      : [
        el('button', { type: 'button', class: 'op op-boton', 'data-accion': 'incluido', 'data-incluido': String(tramo.incluido), title: t(tramo.incluido ? 'tabla.incluido' : 'tabla.noIncluido'), ...datos }, tramo.incluido ? '≤' : '<'),
        el('input', {
          type: 'text', inputmode: 'numeric', maxlength: 3, size: 3, class: 'campo-hasta', value: numero(tramo.hasta),
          'data-accion': 'hasta', 'data-foco': `hasta:${dp.parametro.id}:${f}`, 'aria-label': t('tabla.finalTramo', { n: f + 1 }), ...datos,
        }),
      ];
    const conProblema = this.tramosConProblemas.has(`${dp.parametro.id}|${criterio}|${f}`);
    return el('td', { class: `v${conProblema ? ' invalida' : ''}`, ...datos },
      el('div', { class: 'intervalo' },
        el('span', { class: 'num' }, numero(tramo.desde)),
        el('span', { class: 'op' }, tramo.desdeIncluido ? '≤' : '<'),
        el('span', { class: 'variable' }, criterio),
        ...final));
  }

  /** The value of a cell: parameters in metres, with at least three decimals. */
  private valorDeCelda(param: string, valor: number): string {
    return definicionDe(param)?.unidad === 'm' ? numeroConMinimoDecimales(valor, DECIMALES_METROS, separadorDecimal()) : numero(valor);
  }

  private celdaValor(param: string, r: Rectangulo): HTMLTableCellElement {
    const combinada = r.columnas > 1 || r.filas > 1;
    const invalido = !esValorValido(r.valor);
    return el('td', { class: `valor${combinada ? ' combinada' : ''}${invalido ? ' invalida' : ''}`, colspan: r.columnas, rowspan: r.filas, title: invalido ? t('edicion.valor_no_positivo') : formatearNumero(r.valor, 6, separadorDecimal()) },
      el('input', {
        type: 'text', inputmode: 'decimal', size: 6, value: this.valorDeCelda(param, r.valor), 'data-accion': 'valor', 'data-param': param,
        'data-camino': JSON.stringify(r.camino), 'data-foco': `valor:${param}:${r.fila}:${r.columna}`, 'aria-label': t('tabla.valorDe', { parametro: param }),
      }));
  }

  /** The speed segments that have a problem, to mark them in their cell. */
  private tramosDe(problemas: readonly Problema[]): Set<string> {
    const tramos = new Set<string>();
    for (const p of problemas) {
      const paso = p.donde.camino.at(-1);
      if (PROBLEMAS_EN_CELDA.has(p.codigo) && p.donde.parametro && paso && 'tramo' in paso) tramos.add(`${p.donde.parametro}|${paso.criterio}|${paso.tramo}`);
    }
    return tramos;
  }

  /**
   * The problems that have no cell to be flagged on (a group without a name, a value without a cell...): they only appear if there are any, with a
   * red background. Those of a cell are seen in the cell itself.
   */
  private pintarProblemas(c: GrupoParametrosVia, sinCelda: readonly Problema[]): void {
    vaciar(this.problemas);
    this.problemas.hidden = sinCelda.length === 0;
    if (sinCelda.length === 0) return;
    this.problemas.append(
      el('h2', {}, t('problemas.titulo')),
      el('p', {}, t('problemas.aviso')),
      el('ul', {}, ...sinCelda.map((p) => el('li', {}, `${this.ubicacion(c, p)}: ${t(`problemas.${p.codigo}`, { detalle: p.detalle ?? '' })}`))));
  }

  /** Where a problem is, in words: the parameter and the cells or segments of its path. */
  private ubicacion(c: GrupoParametrosVia, p: Problema): string {
    if (!p.donde.parametro) return t('problemas.enColeccion');
    const partes = [p.donde.parametro];
    let n: Nodo | undefined = c.parametros.find((x) => x.id === p.donde.parametro)?.arbol;
    for (const paso of p.donde.camino) {
      if ('rama' in paso && n && esNodoLista(n)) {
        const rama = n.ramas[paso.rama];
        partes.push((rama?.valores ?? []).map((v) => t(`criterios.valores.${v}`)).join(' + '));
        n = rama?.arbol;
      } else if ('tramo' in paso) {
        partes.push(`${t(`criterios.nombre.${paso.criterio}`)} ${paso.tramo + 1}`);
        n = n && 'tramos' in n ? n.tramos[paso.tramo] : undefined;
      }
    }
    return partes.join(' › ');
  }
}
