// «Infrastructure gauge» section (SPEC.md, section 6): a project of installation gauges. On the left, a box with the input data: those of the
// project, common to all its sections (the calculation method, the upper-parts and lower-parts gauges and the track parameter group), and those of
// the chosen section (track type, speed, radii, cant and cant deficiency). On the right, the drawing, with the contours of the two reference gauges.
// It does not calculate yet: the installation formulas will arrive little by little. The data live in the core (`core/infraestructura`); this section
// only paints them and calls its edits, and takes the libraries (gauges and track parameters) as they are in memory in their editors, with the
// changes even if they have not been saved.
import { formatearNumero, leerNumero, numeroCompleto } from '../../core/formato';
import { contornoCompleto } from '../../core/galibos/geometria';
import type { GaliboResuelto } from '../../core/galibos/resuelto';
import { entradaDeSeccion } from '../../core/infraestructura/entrada';
import {
  anadirSeccion,
  cambiarCombinacion,
  cambiarDesplazamientoVia,
  cambiarExpresionOscilaciones,
  cambiarGrupoViaDelProyecto,
  cambiarObstaculosSolidarios,
  cambiarSobreancho,
  cambiarMetodoConSobreancho,
  cambiarPantografo,
  duplicarSeccion,
  elegirGaliboDePartesAltas,
  elegirGaliboDePartesBajas,
  ErrorEdicionInfraestructura,
  escribirNumero,
  escribirRadio,
  escribirTipoVia,
  proyectoNuevo,
  quitarSeccion,
  renombrarSeccion,
} from '../../core/infraestructura/edicion';
import { calculoAleatorio, configuracionAleatoria, type ConfiguracionAleatoria } from '../../core/infraestructura/aleatorios';
import { calculoCuasiestatico } from '../../core/infraestructura/cuasiestaticos';
import { contornoImplantacion, type VerticeImplantacion } from '../../core/infraestructura/implantacion';
import type { OpcionesProyectoNuevo } from '../../core/infraestructura/opcionesProyectoNuevo';
import type { GrupoParametrosVia } from '../../core/parametrosVia/modelo';
import { buscarGalibo, corregirGalibos, galibosDePartesAltas, galibosDePartesBajasCompatibles } from '../../core/infraestructura/galibos';
import { COMBINACIONES, EXPRESIONES_OSCILACION, METODOS, TIPOS_VIA, type CampoNumerico, type CampoRadio, type Combinacion, type ExpresionOscilacion, type Metodo, type ProyectoInfraestructura } from '../../core/infraestructura/modelo';
import { avisosProyecto, problemasProyecto } from '../../core/infraestructura/validacion';
import type { Plataforma } from '../../plataforma/plataforma';
import { DibujoConZoom } from '../componentes/dibujoConZoom';
import { SelectorGrupo } from '../componentes/selectorGrupo';
import { el, vaciar } from '../dom';
import { separadorDecimal, t } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';
import { dibujarInfraestructura, RANGO_INFRAESTRUCTURA, type ContornoDibujo } from './dibujo';

/** What the section cannot lose when the interface is rebuilt (for example, when the language changes). */
export interface EstadoInfraestructura {
  proyecto: ProyectoInfraestructura;
  /** Position of the section in view. It belongs to the interface, not to the file. */
  seccion: number;
  /** Whether the project box is collapsed (only the method and the two gauges are seen), as it always starts. It belongs to the interface, not to the file. */
  plegado: boolean;
}

/** Where the section takes the libraries from: what is in memory in their editors, with the changes even if they are not saved. */
export interface FuentesInfraestructura {
  /** The gauges of the current collection with their rules resolved (those with broken references are not included). */
  galibos(): readonly GaliboResuelto[];
  gruposVia(): string[];
  /** The track parameter group of that name, if it exists. */
  grupo(nombre: string): GrupoParametrosVia | undefined;
}

/** Starting state: a new project with one section, on the given libraries. */
export function estadoInicialInfraestructura(galibos: readonly GaliboResuelto[], gruposVia: readonly string[], opciones?: OpcionesProyectoNuevo): EstadoInfraestructura {
  return { proyecto: proyectoNuevo(galibos, gruposVia, t('infraestructura.nombreSeccion', { n: '1' }), opciones), seccion: 0, plegado: true };
}

const numero = (valor: number) => numeroCompleto(valor, separadorDecimal());
/** The name of a track type on a single line, for the dropdowns. */
const nombreTipoVia = (tipo: string) => t(`criterios.valores.${tipo}`).replace('\n', ' · ');

export class EditorInfraestructura implements Seccion {
  readonly id = 'infraestructura';
  private readonly oyentes = new AbortController();
  private temporizadorAviso: number | undefined;

  private readonly metodo = this.selector('metodo-infra', t('infraestructura.metodo'));
  private readonly galiboAltas = this.selector('galibo-altas-infra', t('infraestructura.galiboAltas'));
  private readonly galiboBajas = this.selector('galibo-bajas-infra', t('infraestructura.galiboBajas'));
  private readonly grupoVia = this.selector('grupo-via-infra', t('infraestructura.grupoVia'));
  private readonly sobreancho = this.campo('sobreancho-infra', t('infraestructura.sobreancho'));
  private readonly lectura = el('div', { class: 'lectura-vertice', hidden: true, 'aria-live': 'polite' });
  /** The detail of a vertex, which is pinned when clicking on it: the basic values and each random phenomenon. */
  private readonly detalle = el('section', { class: 'detalle-vertice', hidden: true, 'aria-live': 'polite' });
  /** The installation vertices of the drawing, by their identifier (`data-vertice`), with the name of their gauge. */
  private vertices = new Map<string, { vertice: VerticeImplantacion; galibo: string }>();
  /** The pinned vertex, if there is one. */
  private fijado: string | null = null;
  /** Where and over which vertex the mouse press started, to tell a click from a drag. */
  private pulsacion: { id: string | null; x: number; y: number } | null = null;
  private readonly combinacion = this.selector('combinacion-infra', t('infraestructura.combinacion'));
  private readonly expresionOscilaciones = this.selector('expresion-osc-infra', t('infraestructura.expresionOscilaciones'));
  /** T_voie: the checkbox to override the value of the track parameters and, next to it, the cell (mm), which unchecked shows that of the chosen section. */
  private readonly desplazamientoViaMarca = el('input', { type: 'checkbox', id: 'desplazamiento-via-marca-infra' });
  private readonly desplazamientoViaValor = this.campo('desplazamiento-via-infra', t('infraestructura.desplazamientoViaValor'));
  /** T_voie of the track parameters for the chosen section, in mm; null if unknown. */
  private tvoieDeLosParametros: number | null = null;
  private readonly obstaculosSolidarios = this.selector('solidarios-infra', t('infraestructura.obstaculosSolidarios'));
  /** The pantograph gauge is a checkbox, at the right of its label and larger than that of T_voie. */
  private readonly pantografo = el('input', { type: 'checkbox', id: 'pantografo-infra', class: 'casilla-grande' });
  /** The whole header of the project box is the button that collapses and expands it. */
  private readonly botonPlegar = el('button', { type: 'button', class: 'cabecera-proyecto', 'aria-controls': 'opciones-proyecto-infra' });
  /** The tab with a V in the centre of the bottom edge of the box, which indicates that it expands downwards; it also collapses and expands. */
  private readonly asaPlegar = el('button', { type: 'button', class: 'asa-plegar', 'aria-controls': 'opciones-proyecto-infra' }, el('span', { class: 'v-plegar', 'aria-hidden': 'true' }));
  private readonly opcionesProyecto = el('div', { class: 'opciones-proyecto', id: 'opciones-proyecto-infra' });
  private readonly tipoVia = this.selector('tipo-via-infra', t('infraestructura.tipoVia'));
  private readonly campos = {
    velocidad: this.campo('velocidad-infra', t('infraestructura.velocidad')),
    radio_horizontal: this.campo('radio-horizontal-infra', t('infraestructura.radioHorizontal'), '∞'),
    peralte: this.campo('peralte-infra', t('infraestructura.peralte')),
    insuficiencia_peralte: this.campo('insuficiencia-infra', t('infraestructura.insuficienciaPeralte')),
    radio_vertical: this.campo('radio-vertical-infra', t('infraestructura.radioVertical'), '∞'),
  } as const;
  private readonly selectorSeccion = new SelectorGrupo({
    elegir: (i) => this.elegirSeccion(i),
    renombrar: (nombre) => this.aplicar((p) => renombrarSeccion(p, this.e.seccion, nombre)),
    anadir: () => this.nuevaSeccion(),
    duplicar: () => this.copiarSeccion(),
    quitar: () => void this.borrarSeccion(),
  }, 'seccion-infra', { nombre: t('infraestructura.nombreDeSeccion'), lista: t('infraestructura.listaSecciones'), anadir: t('infraestructura.anadirSeccion'), duplicar: t('infraestructura.duplicarSeccion'), quitar: t('infraestructura.quitarSeccion') });
  private readonly aviso = el('p', { class: 'aviso', role: 'alert' });
  /** The track gauge widening warning, next to its cell and not in the section: why what was written, or what a project brings, is not valid. */
  private readonly avisoSobreancho = el('p', { class: 'aviso aviso-campo', role: 'alert' });
  private temporizadorAvisoSobreancho: number | undefined;
  private readonly problemas = el('div', { class: 'problemas', hidden: true });
  /** The warnings, which do not prevent calculating. */
  private readonly avisos = el('div', { class: 'avisos', hidden: true });
  private readonly dibujo = new DibujoConZoom({ ampliar: t('galibos.zoom.ampliar'), reducir: t('galibos.zoom.reducir') }, RANGO_INFRAESTRUCTURA, this.oyentes.signal);

  constructor(
    private readonly contenedor: HTMLElement,
    private readonly plataforma: Plataforma,
    private readonly e: EstadoInfraestructura,
    private readonly fuentes: FuentesInfraestructura,
  ) {}

  // --- Elements ---

  private selector(id: string, etiqueta: string): HTMLSelectElement {
    return el('select', { id, class: 'selector-infra', 'aria-label': etiqueta });
  }

  private campo(id: string, etiqueta: string, marca = ''): HTMLInputElement {
    return el('input', { type: 'text', inputmode: 'decimal', id, class: 'campo-infra', size: 10, placeholder: marca, 'aria-label': etiqueta, autocomplete: 'off' });
  }

  /** A row of the box: the label, the control and, if there is one, the unit. */
  private fila(id: string, etiqueta: string, control: HTMLElement, unidad = ''): HTMLElement {
    return el('div', { class: 'fila-infra' }, el('label', { for: id }, etiqueta), control, el('span', { class: 'unidad-infra' }, unidad));
  }

  // --- Section ---

  montar(): void {
    this.contenedor.classList.add('seccion-ancha');
    // What is common to all the sections goes at the top, full width: the method and the two gauges are always seen; the rest expands. The options
    // below go one per row (the group and T_voie ones together in the second), with labels of the same width so that the cells line up
    const ancha = (fila: HTMLElement) => {
      fila.classList.add('etiqueta-ancha');
      return fila;
    };
    const filaDe = (...filas: HTMLElement[]) => el('div', { class: 'fila-proyecto' }, ...filas);
    this.opcionesProyecto.append(
      filaDe(
        ancha(this.fila('grupo-via-infra', t('infraestructura.grupoVia'), this.grupoVia)),
        el('div', { class: 'fila-infra' },
          el('label', { class: 'etiqueta-casilla', title: t('infraestructura.desplazamientoViaAyuda') }, this.desplazamientoViaMarca, t('infraestructura.desplazamientoVia')),
          this.desplazamientoViaValor,
          el('span', { class: 'unidad-infra' }, 'mm'))),
      filaDe(ancha(this.fila('sobreancho-infra', t('infraestructura.sobreancho'), this.sobreancho, 'mm')), this.avisoSobreancho),
      filaDe(ancha(this.fila('combinacion-infra', t('infraestructura.combinacion'), this.combinacion))),
      filaDe(ancha(this.fila('expresion-osc-infra', t('infraestructura.expresionOscilaciones'), this.expresionOscilaciones))),
      filaDe(ancha(this.fila('solidarios-infra', t('infraestructura.obstaculosSolidarios'), this.obstaculosSolidarios))),
    );
    this.botonPlegar.append(el('span', { class: 'titulo-proyecto' }, t('infraestructura.proyecto')));
    const proyecto = el('section', { class: 'proyecto-infra', 'aria-label': t('infraestructura.proyecto') },
      this.botonPlegar,
      el('div', { class: 'cuerpo-proyecto' },
        el('div', { class: 'fila-proyecto fila-principal' },
          this.fila('metodo-infra', t('infraestructura.metodo'), this.metodo),
          this.fila('galibo-altas-infra', t('infraestructura.galiboAltas'), this.galiboAltas),
          this.fila('galibo-bajas-infra', t('infraestructura.galiboBajas'), this.galiboBajas),
          this.fila('pantografo-infra', t('infraestructura.pantografo'), this.pantografo)),
        this.opcionesProyecto),
      this.asaPlegar,
    );
    const panel = el('div', { class: 'panel-infra' },
      el('h2', {}, t('infraestructura.seccion')),
      el('div', { class: 'fila-infra' }, el('label', { for: 'nombre-seccion-infra' }, t('infraestructura.nombreDeSeccion')), this.selectorSeccion.elemento, el('span')),
      this.fila('tipo-via-infra', t('infraestructura.tipoVia'), this.tipoVia),
      this.fila('velocidad-infra', t('infraestructura.velocidad'), this.campos.velocidad, 'km/h'),
      this.fila('radio-horizontal-infra', t('infraestructura.radioHorizontal'), this.campos.radio_horizontal, 'm'),
      this.fila('peralte-infra', t('infraestructura.peralte'), this.campos.peralte, 'mm'),
      this.fila('insuficiencia-infra', t('infraestructura.insuficienciaPeralte'), this.campos.insuficiencia_peralte, 'mm'),
      this.fila('radio-vertical-infra', t('infraestructura.radioVertical'), this.campos.radio_vertical, 'm'),
      el('p', { class: 'ayuda' }, t('infraestructura.ayudaRadios')),
      this.aviso,
      this.problemas,
      this.avisos,
    );
    panel.addEventListener('keydown', (ev) => this.alNavegar(ev), { signal: this.oyentes.signal });
    this.contenedor.append(
      el('div', { class: 'cabecera-seccion' }, el('h1', {}, t('secciones.infraestructura'))),
      proyecto,
      el('div', { class: 'infra' }, el('div', { class: 'columna-infra' }, panel, this.detalle), this.dibujo.elemento),
    );
    this.dibujo.elemento.append(this.lectura);
    this.rellenarFijos();
    this.oyentesDeCampos();
    this.oyentesDeVertices();
    this.pintar();
  }

  desmontar(): void {
    this.oyentes.abort();
    window.clearTimeout(this.temporizadorAviso);
    vaciar(this.contenedor);
    this.contenedor.classList.remove('seccion-ancha');
  }

  tituloVentana(): string {
    return t('secciones.infraestructura');
  }

  async puedeCerrar(): Promise<boolean> {
    return true;
  }

  /** On switching to this section, the libraries may have changed in their editors: they are taken again. */
  alMostrar(): void {
    this.pintar();
  }

  private rellenarFijos(): void {
    vaciar(this.metodo);
    for (const m of METODOS) this.metodo.append(el('option', { value: m }, t(`infraestructura.metodos.${m}`)));
    vaciar(this.obstaculosSolidarios);
    for (const v of ['no', 'si']) this.obstaculosSolidarios.append(el('option', { value: v }, t(`infraestructura.sino.${v}`)));
    vaciar(this.expresionOscilaciones);
    for (const x of EXPRESIONES_OSCILACION) this.expresionOscilaciones.append(el('option', { value: x }, t(`infraestructura.expresiones.${x}`)));
    vaciar(this.combinacion);
    for (const c of COMBINACIONES) this.combinacion.append(el('option', { value: c }, t(`infraestructura.combinaciones.${c}`)));
    vaciar(this.tipoVia);
    for (const tipo of TIPOS_VIA) this.tipoVia.append(el('option', { value: tipo }, nombreTipoVia(tipo)));
  }

  private oyentesDeCampos(): void {
    const { signal } = this.oyentes;
    const alCambiar = (elemento: HTMLElement, hacer: () => void) => elemento.addEventListener('change', hacer, { signal });
    alCambiar(this.metodo, () => this.aplicar((p, c) => cambiarMetodoConSobreancho(p, c, this.metodo.value as Metodo)));
    alCambiar(this.galiboAltas, () => this.aplicar((p, c) => elegirGaliboDePartesAltas(p, c, this.galiboAltas.value)));
    alCambiar(this.galiboBajas, () => this.aplicar((p, c) => elegirGaliboDePartesBajas(p, c, this.galiboBajas.value)));
    alCambiar(this.grupoVia, () => this.aplicar((p) => cambiarGrupoViaDelProyecto(p, this.grupoVia.value)));
    alCambiar(this.sobreancho, () => this.alEscribirSobreancho());
    this.pantografo.addEventListener('change', () => this.aplicar((p) => cambiarPantografo(p, this.pantografo.checked)), { signal });
    alCambiar(this.expresionOscilaciones, () => this.aplicar((p) => cambiarExpresionOscilaciones(p, this.expresionOscilaciones.value as ExpresionOscilacion)));
    // when checking the checkbox, the starting value is the one that was being seen, that of the track parameters; when unchecking it, what was
    // written is discarded
    this.desplazamientoViaMarca.addEventListener('change', () => this.aplicar((p) => cambiarDesplazamientoVia(p, this.desplazamientoViaMarca.checked ? (this.tvoieDeLosParametros ?? 0) : null)), { signal });
    alCambiar(this.desplazamientoViaValor, () => this.alEscribirDesplazamientoVia());
    alCambiar(this.obstaculosSolidarios, () => this.aplicar((p) => cambiarObstaculosSolidarios(p, this.obstaculosSolidarios.value === 'si')));
    alCambiar(this.combinacion, () => this.aplicar((p) => cambiarCombinacion(p, this.combinacion.value as Combinacion)));
    for (const boton of [this.botonPlegar, this.asaPlegar]) {
      boton.addEventListener('click', () => {
        this.e.plegado = !this.e.plegado;
        this.pintarPlegado();
      }, { signal });
    }
    alCambiar(this.tipoVia, () => this.aplicar((p) => escribirTipoVia(p, this.e.seccion, this.tipoVia.value)));
    for (const campo of ['velocidad', 'peralte', 'insuficiencia_peralte'] as const) alCambiar(this.campos[campo], () => this.alEscribirNumero(campo));
    for (const campo of ['radio_horizontal', 'radio_vertical'] as const) alCambiar(this.campos[campo], () => this.alEscribirRadio(campo));
  }

  /** When the mouse moves over a vertex of an installation contour, it is highlighted and its coordinates (b, h) and those of the reference contour are given. */
  private oyentesDeVertices(): void {
    const { signal } = this.oyentes;
    const marco = this.dibujo.elemento;
    const vertice = (ev: Event) => (ev.target as Element).closest<SVGGElement>('.vertice-infra');
    marco.addEventListener('pointerover', (ev) => {
      const v = vertice(ev);
      if (v) this.mostrarVertice(v);
    }, { signal });
    marco.addEventListener('pointerout', (ev) => {
      if (vertice(ev)) this.ocultarVertice();
    }, { signal });
    // A click on a vertex pins its detail (another click on it, or outside the vertices, or Escape, releases it); dragging the drawing does not count
    // as a click.
    marco.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || (ev.target as Element).closest('.controles-zoom')) return;
      this.pulsacion = { id: vertice(ev)?.dataset.vertice ?? null, x: ev.clientX, y: ev.clientY };
    }, { signal });
    marco.addEventListener('pointerup', (ev) => {
      const p = this.pulsacion;
      this.pulsacion = null;
      if (!p || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 4) return;
      this.fijar(p.id === this.fijado ? null : p.id);
    }, { signal });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && this.fijado !== null) this.fijar(null);
    }, { signal });
  }

  private fijar(id: string | null): void {
    this.fijado = id;
    this.aplicarFijado();
  }

  /** Marks the pinned vertex in the drawing and paints its detail; if it no longer exists (the contour changed), it releases it. */
  private aplicarFijado(): void {
    this.dibujo.elemento.querySelectorAll('.vertice-infra.fijado').forEach((x) => x.classList.remove('fijado'));
    const id = this.fijado;
    const elemento = id === null ? null : this.dibujo.elemento.querySelector(`[data-vertice="${id}"]`);
    const datos = id === null ? undefined : this.vertices.get(id);
    if (!elemento || !datos) {
      this.fijado = null;
      this.detalle.hidden = true;
      vaciar(this.detalle);
      return;
    }
    elemento.classList.add('fijado');
    this.pintarDetalle(datos.vertice, datos.galibo);
  }

  /**
   * The detail of a vertex: its coordinates, the basic values the formulas come from (b, k_h, s₀, L, h_c0, D₀, I₀, D and I) and the breakdown of each
   * direction as a budget: the components, indented, in the left column; the subtotals of each group in the middle one and the total of the direction
   * in the right one. The random phenomena carry each term, with its combination.
   */
  private pintarDetalle(v: VerticeImplantacion, galibo: string): void {
    const sep = separadorDecimal();
    const m = (x: number) => formatearNumero(x, 4, sep);
    const d = v.desglose;
    const lado = v.referencia.x === 0 ? '' : ` (${t(`infraestructura.lado.${v.referencia.x > 0 ? 'derecha' : 'izquierda'}`)})`;
    const nombres = (clave: string) => t(`infraestructura.detalle.${clave}`);
    const rejilla = (filas: readonly (readonly [string, string])[]) => el('div', { class: 'detalle-rejilla' },
      ...filas.flatMap(([etiqueta, valor]) => [el('span', { class: 'termino' }, etiqueta), el('span', { class: 'valor-termino' }, valor)]));
    const datos = d.datos;
    // the basic values in three columns: h_CR is already in the coordinates of the point
    const basicos: readonly (readonly [string, number | null, string])[] = [
      ['b', datos.b, 'b'], ['k_h', datos.kh, 'kh'], ['s₀', datos.s0, 's0'],
      ['L', datos.L, 'L'], ['h_c0', datos.hc0, 'hc0'], ['D₀', datos.D0, 'D0'],
      ['I₀', datos.I0, 'I0'], ['D', datos.D, 'D'], ['I', datos.I, 'I'],
    ];
    // a row of the budget: the label, with its indentation level, and its value in the column of a component, a subtotal or the total
    type Columna = 'componente' | 'subtotal' | 'total';
    const fila = (nivel: 0 | 1 | 2, etiqueta: string, columna: Columna, valor: number, opciones: { ayuda?: string; noCuenta?: boolean } = {}) => {
      const col = { componente: 1, subtotal: 2, total: 3 }[columna];
      const clase = `p-nivel-${nivel}${opciones.noCuenta ? ' no-cuenta' : ''}`;
      return [
        el('span', { class: `p-etiqueta ${clase}`, ...(opciones.ayuda ? { title: opciones.ayuda } : {}) }, etiqueta),
        ...[1, 2, 3].map((c) => el('span', { class: `p-valor ${c === col ? clase : ''}`.trim() }, c === col ? m(valor) : '')),
      ];
    };
    const nota = (texto: string) => [el('span', { class: 'p-nota' }, texto)];
    const simbolo = (f: string) => ({ T_No: 'T_N,o', T_Nu: 'T_N,u' })[f] ?? f;
    /** The random phenomena of a direction: the subtotal, each term with the sign of the direction and how they are combined. */
    const aleatorios = (direccion: 'lateral' | 'vertical', subtotal: number, signo: number) => {
      const a = d.aleatorios;
      if (!a) return [...fila(1, t('infraestructura.desglose.aleatorios'), 'subtotal', subtotal), ...nota(nombres('sinAleatorios'))];
      const K = a.K[direccion];
      return [
        ...fila(1, t('infraestructura.desglose.aleatorios'), 'subtotal', subtotal),
        ...a[direccion].flatMap((x) => fila(2, `${simbolo(x.fenomeno)}${x.cuenta ? '' : ` ${nombres('noCuenta')}`}`, 'componente', signo * x.valor, { ayuda: nombres(`fenomenos.${x.fenomeno}`), noCuenta: !x.cuenta })),
        ...nota(nombres(`combinacion.${a.metodo}`).replace('{K}', K === null ? '' : numero(K))),
      ];
    };
    const lateral = d.lateral;
    const sentido = d.aleatorios?.sentido ?? null;
    const presupuesto = [
      ...fila(0, t('infraestructura.desglose.lateral'), 'total', lateral.sobreancho + lateral.saliente + lateral.cuasiestatico + lateral.aleatorio),
      ...fila(1, t('infraestructura.desglose.saliente'), 'subtotal', lateral.saliente + lateral.sobreancho),
      ...fila(2, nombres('saliente.geometrico'), 'componente', lateral.saliente, { ayuda: nombres('saliente.ayudaGeometrico') }),
      ...fila(2, nombres('saliente.sobreancho'), 'componente', lateral.sobreancho, { ayuda: t('infraestructura.desglose.ayudaSobreancho') }),
      ...fila(1, t('infraestructura.desglose.qs'), 'subtotal', lateral.cuasiestatico),
      ...aleatorios('lateral', lateral.aleatorio, Math.sign(v.referencia.x) || 1),
      ...fila(0, `${t('infraestructura.desglose.vertical')}${sentido === null ? '' : ` · ${nombres(`sentido.${sentido}`)}`}`, 'total', d.vertical.saliente + d.vertical.cuasiestatico + d.vertical.aleatorio),
      ...fila(1, t('infraestructura.desglose.saliente'), 'subtotal', d.vertical.saliente),
      ...fila(1, t('infraestructura.desglose.qs'), 'subtotal', d.vertical.cuasiestatico),
      ...aleatorios('vertical', d.vertical.aleatorio, sentido === 'abajo' ? -1 : 1),
    ];
    vaciar(this.detalle);
    this.detalle.append(
      el('div', { class: 'cabecera-detalle' },
        el('strong', {}, `${galibo} · ${t('infraestructura.vertice')}${lado}`),
        el('button', { type: 'button', class: 'cerrar-detalle', title: nombres('cerrar'), 'aria-label': nombres('cerrar') }, '×')),
      rejilla([
        [t('infraestructura.referencia'), `b = ${m(v.referencia.x)} · h = ${m(v.referencia.h)}`],
        [t('infraestructura.implantacion'), `b = ${m(v.implantacion.x)} · h = ${m(v.implantacion.h)}`],
        ['Δ', `Δb = ${m(v.implantacion.x - v.referencia.x)} · Δh = ${m(v.implantacion.h - v.referencia.h)}`],
      ]),
      el('h3', {}, nombres('datos.titulo')),
      el('div', { class: 'detalle-basicos' }, ...basicos.map(([simb, valor, clave]) => el('span', { class: 'basico', title: nombres(`datos.${clave}`) },
        el('span', { class: 'termino' }, simb), el('span', { class: 'valor-termino' }, valor === null ? '—' : m(valor))))),
      el('h3', {}, nombres('presupuesto')),
      el('div', { class: 'detalle-presupuesto' }, ...presupuesto),
    );
    this.detalle.querySelector('.cerrar-detalle')?.addEventListener('click', () => this.fijar(null));
    this.detalle.hidden = false;
  }

  private mostrarVertice(v: SVGGElement): void {
    this.ocultarVertice();
    v.classList.add('activo');
    const decimales = 4;
    const dato = (nombre: string) => Number(v.dataset[nombre]);
    const m = (valor: number) => formatearNumero(valor, decimales, separadorDecimal());
    const lado = v.dataset.lado ? ` (${t(`infraestructura.lado.${v.dataset.lado}`)})` : '';
    const b = (valor: number) => (v.dataset.lado === 'izquierda' ? -valor : valor);
    const fila = (etiqueta: string, bValor: number, hValor: number) => [el('span', {}, etiqueta), el('span', {}, `b = ${m(b(bValor))}`), el('span', {}, `h = ${m(hValor)}`)];
    vaciar(this.lectura);
    this.lectura.append(
      el('strong', {}, `${t('infraestructura.vertice')}${lado}`),
      el('div', { class: 'vertice-datos' },
        ...fila(t('infraestructura.referencia'), dato('refB'), dato('refH')),
        ...fila(t('infraestructura.implantacion'), dato('impB'), dato('impH')),
        el('span', {}, 'Δ'), el('span', {}, `Δb = ${m(b(dato('impB')) - b(dato('refB')))}`), el('span', {}, `Δh = ${m(dato('impH') - dato('refH'))}`),
      ),
      el('p', { class: 'pista-detalle' }, t('infraestructura.detalle.pista')),
    );
    this.lectura.hidden = false;
  }

  private ocultarVertice(): void {
    this.dibujo.elemento.querySelectorAll('.vertice-infra.activo').forEach((v) => v.classList.remove('activo'));
    this.lectura.hidden = true;
  }

  // --- Changes ---

  /** Applies an edit to the project; if it is not valid, it notifies and leaves everything as it was. */
  private aplicar(cambio: (p: ProyectoInfraestructura, galibos: readonly GaliboResuelto[]) => ProyectoInfraestructura): void {
    try {
      this.e.proyecto = cambio(this.e.proyecto, this.fuentes.galibos());
    } catch (error) {
      if (!(error instanceof ErrorEdicionInfraestructura)) throw error;
      this.avisar(t(`edicionInfraestructura.${error.codigo}`, { detalle: error.detalle ?? '' }));
    }
    this.pintar();
  }

  private avisar(texto: string): void {
    this.aviso.textContent = texto;
    window.clearTimeout(this.temporizadorAviso);
    this.temporizadorAviso = window.setTimeout(() => (this.aviso.textContent = ''), 8000);
  }

  private alEscribirNumero(campo: CampoNumerico): void {
    const leido = leerNumero(this.campos[campo].value);
    if (leido === null || leido === 'invalido') {
      this.avisar(t(leido === null ? 'valores.vacio' : 'valores.noEsNumero'));
      this.pintar();
      return;
    }
    this.aplicar((p) => escribirNumero(p, this.e.seccion, campo, leido));
  }

  /** An empty radius, or «∞», is infinite. */
  private alEscribirRadio(campo: CampoRadio): void {
    const texto = this.campos[campo].value.trim();
    const infinito = texto === '' || texto === '∞' || /^inf(inito|inity)?$/i.test(texto);
    const leido = infinito ? null : leerNumero(texto);
    if (leido === 'invalido') {
      this.avisar(t('valores.noEsNumero'));
      this.pintar();
      return;
    }
    this.aplicar((p) => escribirRadio(p, this.e.seccion, campo, leido));
    // a radius of 0 becomes infinity: the cell is left blank (its mark, ∞, is seen) even if it keeps the focus
    if (leido === 0) this.campos[campo].value = '';
  }

  /** The data of the section, in the order in which they are seen, to move through them with the arrows. */
  private get datosDeLaSeccion(): HTMLElement[] {
    const c = this.campos;
    return [this.tipoVia, c.velocidad, c.radio_horizontal, c.peralte, c.insuficiencia_peralte, c.radio_vertical];
  }

  /**
   * The up and down arrows move from one datum of the section to the previous or next one, like the tab key. In the track type dropdown they do
   * nothing, because there they change the chosen option.
   */
  private alNavegar(ev: KeyboardEvent): void {
    if ((ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const datos = this.datosDeLaSeccion;
    const i = datos.indexOf(ev.target as HTMLElement);
    if (i === -1 || !(ev.target instanceof HTMLInputElement)) return;
    const destino = datos[i + (ev.key === 'ArrowDown' ? 1 : -1)];
    if (!destino) return;
    ev.preventDefault();
    destino.focus();
    if (destino instanceof HTMLInputElement) destino.select();
  }

  /** A warning next to the track gauge widening cell, which goes away on its own after 8 s. */
  private avisarSobreancho(texto: string): void {
    this.avisoSobreancho.textContent = texto;
    window.clearTimeout(this.temporizadorAvisoSobreancho);
    this.temporizadorAvisoSobreancho = window.setTimeout(() => (this.avisoSobreancho.textContent = ''), 8000);
  }

  private alEscribirSobreancho(): void {
    const leido = leerNumero(this.sobreancho.value);
    if (leido === null || leido === 'invalido') {
      this.avisarSobreancho(t(leido === null ? 'valores.vacio' : 'valores.noEsNumero'));
      this.pintar();
      return;
    }
    try {
      this.e.proyecto = cambiarSobreancho(this.e.proyecto, this.fuentes.galibos(), leido);
      this.avisoSobreancho.textContent = '';
    } catch (error) {
      if (!(error instanceof ErrorEdicionInfraestructura)) throw error;
      this.avisarSobreancho(t(`edicionInfraestructura.${error.codigo}`, { detalle: error.detalle ?? '' }));
    }
    this.pintar();
  }

  private alEscribirDesplazamientoVia(): void {
    const leido = leerNumero(this.desplazamientoViaValor.value);
    if (leido === null || leido === 'invalido') {
      this.avisar(t(leido === null ? 'valores.vacio' : 'valores.noEsNumero'));
      this.pintar();
      return;
    }
    this.aplicar((p) => cambiarDesplazamientoVia(p, leido));
  }

  private elegirSeccion(i: number): void {
    this.e.seccion = i;
    this.pintar();
  }

  private nuevaSeccion(): void {
    this.aplicar((p) => anadirSeccion(p, t('infraestructura.nombreSeccion', { n: String(p.secciones.length + 1) })));
    this.e.seccion = this.e.proyecto.secciones.length - 1;
    this.pintar();
    this.selectorSeccion.editarNombre();
  }

  private copiarSeccion(): void {
    this.aplicar((p) => duplicarSeccion(p, this.e.seccion));
    this.e.seccion += 1;
    this.pintar();
    this.selectorSeccion.editarNombre();
  }

  private async borrarSeccion(): Promise<void> {
    const nombre = this.e.proyecto.secciones[this.e.seccion]?.nombre ?? '';
    if (!(await this.plataforma.preguntar(t('infraestructura.preguntaQuitar', { seccion: nombre }), t('preguntas.titulo')))) return;
    this.aplicar((p) => quitarSeccion(p, this.e.seccion));
    this.e.seccion = Math.min(this.e.seccion, this.e.proyecto.secciones.length - 1);
    this.pintar();
  }

  // --- Painting ---

  private pintar(): void {
    const galibos = this.fuentes.galibos();
    const grupos = this.fuentes.gruposVia();
    // The libraries may have changed since the last time: the gauges are kept consistent and the group, if it no longer exists, moves to the first
    // one.
    let proyecto = corregirGalibos(this.e.proyecto, galibos);
    if (!grupos.includes(proyecto.grupo_parametros_via) && grupos[0] !== undefined) proyecto = cambiarGrupoViaDelProyecto(proyecto, grupos[0]);
    this.e.proyecto = proyecto;
    this.e.seccion = Math.min(Math.max(this.e.seccion, 0), proyecto.secciones.length - 1);
    const seccion = proyecto.secciones[this.e.seccion];

    this.metodo.value = proyecto.metodo;
    this.combinacion.value = proyecto.combinacion_efectos;
    this.pantografo.checked = proyecto.pantografo;
    this.expresionOscilaciones.value = proyecto.expresion_oscilaciones;
    this.obstaculosSolidarios.value = proyecto.obstaculos_solidarios ? 'si' : 'no';
    this.pintarPlegado();
    this.rellenar(this.galiboAltas, galibosDePartesAltas(galibos), proyecto.galibo_partes_altas);
    this.rellenar(this.galiboBajas, galibosDePartesBajasCompatibles(galibos, proyecto.galibo_partes_altas), proyecto.galibo_partes_bajas);
    this.rellenar(this.grupoVia, grupos, proyecto.grupo_parametros_via);
    this.poner(this.sobreancho, proyecto.sobreancho);
    this.selectorSeccion.pintar(proyecto.secciones.map((s) => s.nombre), this.e.seccion);
    if (seccion) {
      this.tipoVia.value = seccion.tipo_via;
      this.poner(this.campos.velocidad, seccion.velocidad);
      this.poner(this.campos.radio_horizontal, seccion.radio_horizontal);
      this.poner(this.campos.peralte, seccion.peralte);
      this.poner(this.campos.insuficiencia_peralte, seccion.insuficiencia_peralte);
      this.poner(this.campos.radio_vertical, seccion.radio_vertical);
    }
    const problemas = problemasProyecto(proyecto, galibos, grupos);
    // the track parameters of the section: if the group does not give a value, there are no installation contours and a warning is given
    const grupo = seccion ? this.fuentes.grupo(proyecto.grupo_parametros_via) : undefined;
    const via = seccion && grupo ? configuracionAleatoria(proyecto, grupo, seccion) : null;
    const sinParametro = via && !via.ok ? [t('problemasInfraestructura.parametro_via_sin_valor', { detalle: via.parametro })] : [];
    this.pintarDesplazamientoVia(proyecto, via?.ok ? (via.configuracion.via.exterior.T_voie ?? null) : null);
    // the problems of the track gauge widening are stated next to its cell; the rest, in the section list
    const delSobreancho = problemas.filter((p) => p.donde.campo === 'sobreancho' || p.codigo === 'sobreancho_fuera_de_rango');
    this.sobreancho.setAttribute('aria-invalid', String(delSobreancho.length > 0));
    if (delSobreancho.length === 0 && this.avisoSobreancho.dataset.persistente) {
      this.avisoSobreancho.textContent = '';
      delete this.avisoSobreancho.dataset.persistente;
    }
    if (delSobreancho.length > 0) this.avisoSobreancho.dataset.persistente = '1';
    if (delSobreancho.length > 0) this.avisoSobreancho.textContent = t(`problemasInfraestructura.${delSobreancho[0]!.codigo}`, { detalle: delSobreancho[0]!.detalle ?? '', campo: t('infraestructura.campos.sobreancho') });
    this.pintarAvisos();
    this.pintarProblemas(problemas.filter((p) => !delSobreancho.includes(p)), sinParametro);
    this.pintarDibujo(galibos, proyecto, seccion, problemas.length === 0 && sinParametro.length === 0, via?.ok ? via.configuracion : null);
  }

  /**
   * T_voie: with the checkbox checked, the cell has the project value, which can be written; unchecked, in grey and not writable, that of the track
   * parameters for the chosen section (`delGrupo`, in metres), which changes with its track type.
   */
  private pintarDesplazamientoVia(proyecto: ProyectoInfraestructura, delGrupo: number | null): void {
    const manual = proyecto.desplazamiento_via_manual;
    this.tvoieDeLosParametros = delGrupo === null ? null : Math.round(delGrupo * 1e9) / 1e6;
    this.desplazamientoViaMarca.checked = manual !== null;
    this.desplazamientoViaValor.readOnly = manual === null;
    this.desplazamientoViaValor.classList.toggle('de-referencia', manual === null);
    this.poner(this.desplazamientoViaValor, manual ?? this.tvoieDeLosParametros);
  }

  /** Collapses or expands the project box: collapsed, only the method and the two gauges are seen. */
  private pintarPlegado(): void {
    const plegado = this.e.plegado;
    this.opcionesProyecto.hidden = plegado;
    const texto = t(plegado ? 'infraestructura.desplegarProyecto' : 'infraestructura.plegarProyecto');
    for (const boton of [this.botonPlegar, this.asaPlegar]) {
      boton.title = texto;
      boton.setAttribute('aria-label', texto);
      boton.setAttribute('aria-expanded', String(!plegado));
    }
  }

  /** Fills a dropdown with the given names and leaves the current one chosen; without names, it stays empty and disabled. */
  private rellenar(selector: HTMLSelectElement, nombres: readonly string[], actual: string): void {
    vaciar(selector);
    for (const nombre of nombres) selector.append(el('option', { value: nombre }, nombre));
    selector.disabled = nombres.length === 0;
    selector.value = actual;
  }

  /** The value of a field, unless the person is typing in it. An infinite radius is left blank (its mark, ∞, is seen). */
  private poner(campo: HTMLInputElement, valor: number | null): void {
    if (document.activeElement === campo) return;
    campo.value = valor === null ? '' : numero(valor);
  }

  /** The warnings of the project (they do not prevent calculating), each with the name of its section. */
  private pintarAvisos(): void {
    const avisos = avisosProyecto(this.e.proyecto);
    vaciar(this.avisos);
    this.avisos.hidden = avisos.length === 0;
    if (avisos.length === 0) return;
    const lineas = avisos.map((a) => `${this.e.proyecto.secciones[a.donde.seccion ?? -1]?.nombre.trim() || (a.donde.seccion ?? 0) + 1}: ${t(`avisosInfraestructura.${a.codigo}`, { detalle: a.detalle ?? '' })}`);
    this.avisos.append(el('h2', {}, t('infraestructura.avisos')), el('ul', {}, ...lineas.map((l) => el('li', {}, l))));
  }

  private pintarProblemas(problemas: ReturnType<typeof problemasProyecto>, extra: readonly string[]): void {
    vaciar(this.problemas);
    this.problemas.hidden = problemas.length === 0 && extra.length === 0;
    if (this.problemas.hidden) return;
    const lineas = problemas.map((p) => {
      const donde = p.donde.seccion === undefined ? '' : `${this.e.proyecto.secciones[p.donde.seccion]?.nombre.trim() || p.donde.seccion + 1}: `;
      const texto = t(`problemasInfraestructura.${p.codigo}`, { detalle: p.detalle ?? '', campo: p.donde.campo ? t(`infraestructura.campos.${p.donde.campo}`) : '' });
      return donde === '' ? texto.charAt(0).toUpperCase() + texto.slice(1) : `${donde}${texto}`;
    });
    this.problemas.append(el('h2', {}, t('problemas.titulo')), el('ul', {}, ...[...lineas, ...extra].map((l) => el('li', {}, l))));
  }

  /**
   * The reference contours of the two chosen gauges, the installation ones that come from them (the horizontal projection and the track gauge
   * widening; only if the project has no problems) and the sides of the curve.
   */
  private pintarDibujo(galibos: readonly GaliboResuelto[], proyecto: ProyectoInfraestructura, seccion: ProyectoInfraestructura['secciones'][number] | undefined, calculable: boolean, aleatorios: ConfiguracionAleatoria | null): void {
    const entrada = seccion ? entradaDeSeccion(seccion) : null;
    const contorno = (tipo: 'partes_altas' | 'partes_bajas', nombre: string, clase: 'galibo' | 'bajas'): ContornoDibujo[] => {
      const g = buscarGalibo(galibos, tipo, nombre);
      // a half-written gauge (points that are not numbers) is not drawn
      if (!g || !g.puntos.every((p) => Number.isFinite(p.b) && Number.isFinite(p.h))) return [];
      const referencia: ContornoDibujo = { puntos: contornoCompleto(g.puntos, tipo), clase };
      if (!calculable || !entrada) return [referencia];
      // the quasi-static effects are added when there is no combination of quasi-static and random effects
      const cuasiestatico = proyecto.combinacion_efectos === 'sin_combinacion' ? calculoCuasiestatico(entrada) : undefined;
      const vertices = contornoImplantacion(g, entrada, proyecto.sobreancho / 1000, aleatorios ? calculoAleatorio(aleatorios) : undefined, cuasiestatico);
      return [referencia, { puntos: vertices.map((v) => v.implantacion), clase: `implantacion-${clase}`, vertices, galibo: g.nombre }];
    };
    const contornos = [...contorno('partes_altas', proyecto.galibo_partes_altas, 'galibo'), ...contorno('partes_bajas', proyecto.galibo_partes_bajas, 'bajas')];
    const interior = entrada?.interior ?? null;
    // the vertices by their identifier, the same one each carries in the drawing (`${contour position}-${vertex position}`)
    this.vertices = new Map();
    contornos.forEach((c, i) => c.vertices?.forEach((v, k) => this.vertices.set(`${i}-${k}`, { vertice: v, galibo: c.galibo ?? '' })));
    this.dibujo.pintar((vista) => dibujarInfraestructura(contornos, interior, vista, {
      titulo: t('infraestructura.dibujo'), ejeB: t('galibos.tabla.ejeB'), ejeH: t('galibos.tabla.ejeH'),
      interior: t('infraestructura.interior'), exterior: t('infraestructura.exterior'),
    }));
    this.aplicarFijado();
  }
}
