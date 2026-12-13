// Sección «Gálibo de infraestructura» (SPEC.md, sección 6): un proyecto de gálibos de implantación. A la izquierda, un cuadro con los
// datos de entrada: los del proyecto, comunes a todas sus secciones (el método de cálculo, los gálibos de partes altas y bajas y el
// grupo de parámetros de vía), y los de la sección elegida (tipo de vía, velocidad, radios, peralte e insuficiencia de peralte). A la
// derecha, el dibujo, con los contornos de los dos gálibos de referencia. Por ahora no calcula: las fórmulas de implantación llegarán
// poco a poco. Los datos viven en el núcleo (`core/infraestructura`); esta sección solo los pinta y llama a sus ediciones, y toma las
// bibliotecas (gálibos y parámetros de vía) tal como están en memoria en sus editores, con los cambios aunque no se hayan guardado.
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

/** Lo que la sección no puede perder al rehacer la interfaz (por ejemplo, al cambiar de idioma). */
export interface EstadoInfraestructura {
  proyecto: ProyectoInfraestructura;
  /** Posición de la sección a la vista. Es de la interfaz, no del fichero. */
  seccion: number;
  /** Si el cuadro del proyecto está plegado (solo se ven el método y los dos gálibos), como empieza siempre. Es de la interfaz, no del fichero. */
  plegado: boolean;
}

/** De dónde toma la sección las bibliotecas: lo que hay en memoria en sus editores, con los cambios aunque no estén guardados. */
export interface FuentesInfraestructura {
  /** Los gálibos de la colección vigente con sus reglas resueltas (los de referencias rotas no están). */
  galibos(): readonly GaliboResuelto[];
  gruposVia(): string[];
  /** El grupo de parámetros de vía de ese nombre, si existe. */
  grupo(nombre: string): GrupoParametrosVia | undefined;
}

/** Estado de partida: un proyecto nuevo con una sección, sobre las bibliotecas dadas. */
export function estadoInicialInfraestructura(galibos: readonly GaliboResuelto[], gruposVia: readonly string[], opciones?: OpcionesProyectoNuevo): EstadoInfraestructura {
  return { proyecto: proyectoNuevo(galibos, gruposVia, t('infraestructura.nombreSeccion', { n: '1' }), opciones), seccion: 0, plegado: true };
}

const numero = (valor: number) => numeroCompleto(valor, separadorDecimal());
/** El nombre de un tipo de vía en una sola línea, para los desplegables. */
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
  /** El detalle de un vértice, que se fija al hacer clic sobre él: los valores básicos y cada fenómeno aleatorio. */
  private readonly detalle = el('section', { class: 'detalle-vertice', hidden: true, 'aria-live': 'polite' });
  /** Los vértices de implantación del dibujo, por su identificador (`data-vertice`), con el nombre de su gálibo. */
  private vertices = new Map<string, { vertice: VerticeImplantacion; galibo: string }>();
  /** El vértice fijado, si lo hay. */
  private fijado: string | null = null;
  /** Dónde y sobre qué vértice empezó la pulsación del ratón, para distinguir un clic de un arrastre. */
  private pulsacion: { id: string | null; x: number; y: number } | null = null;
  private readonly combinacion = this.selector('combinacion-infra', t('infraestructura.combinacion'));
  private readonly expresionOscilaciones = this.selector('expresion-osc-infra', t('infraestructura.expresionOscilaciones'));
  /** T_voie: la casilla de sustituir el valor de los parámetros de vía y, al lado, la celda (mm), que sin marcar enseña el de la sección elegida. */
  private readonly desplazamientoViaMarca = el('input', { type: 'checkbox', id: 'desplazamiento-via-marca-infra' });
  private readonly desplazamientoViaValor = this.campo('desplazamiento-via-infra', t('infraestructura.desplazamientoViaValor'));
  /** T_voie de los parámetros de vía para la sección elegida, en mm; null si no se conoce. */
  private tvoieDeLosParametros: number | null = null;
  private readonly obstaculosSolidarios = this.selector('solidarios-infra', t('infraestructura.obstaculosSolidarios'));
  /** El gálibo del pantógrafo es una casilla, a la derecha de su etiqueta y más grande que la de T_voie. */
  private readonly pantografo = el('input', { type: 'checkbox', id: 'pantografo-infra', class: 'casilla-grande' });
  /** La cabecera del cuadro del proyecto entera es el botón que lo pliega y lo despliega. */
  private readonly botonPlegar = el('button', { type: 'button', class: 'cabecera-proyecto', 'aria-controls': 'opciones-proyecto-infra' });
  /** La pestaña con una V en el centro del borde inferior del cuadro, que indica que se despliega hacia abajo; también pliega y despliega. */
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
  /** El aviso del sobreancho de vía, junto a su celda y no en la sección: por qué no vale lo que se escribió o lo que trae un proyecto. */
  private readonly avisoSobreancho = el('p', { class: 'aviso aviso-campo', role: 'alert' });
  private temporizadorAvisoSobreancho: number | undefined;
  private readonly problemas = el('div', { class: 'problemas', hidden: true });
  /** Los avisos, que no impiden calcular. */
  private readonly avisos = el('div', { class: 'avisos', hidden: true });
  private readonly dibujo = new DibujoConZoom({ ampliar: t('galibos.zoom.ampliar'), reducir: t('galibos.zoom.reducir') }, RANGO_INFRAESTRUCTURA, this.oyentes.signal);

  constructor(
    private readonly contenedor: HTMLElement,
    private readonly plataforma: Plataforma,
    private readonly e: EstadoInfraestructura,
    private readonly fuentes: FuentesInfraestructura,
  ) {}

  // --- Elementos ---

  private selector(id: string, etiqueta: string): HTMLSelectElement {
    return el('select', { id, class: 'selector-infra', 'aria-label': etiqueta });
  }

  private campo(id: string, etiqueta: string, marca = ''): HTMLInputElement {
    return el('input', { type: 'text', inputmode: 'decimal', id, class: 'campo-infra', size: 10, placeholder: marca, 'aria-label': etiqueta, autocomplete: 'off' });
  }

  /** Una fila del cuadro: la etiqueta, el control y, si la hay, la unidad. */
  private fila(id: string, etiqueta: string, control: HTMLElement, unidad = ''): HTMLElement {
    return el('div', { class: 'fila-infra' }, el('label', { for: id }, etiqueta), control, el('span', { class: 'unidad-infra' }, unidad));
  }

  // --- Seccion ---

  montar(): void {
    this.contenedor.classList.add('seccion-ancha');
    // Lo común a todas las secciones va arriba, a todo el ancho: siempre se ven el método y los dos gálibos; el resto se despliega.
    // Las opciones de abajo van una por fila (la del grupo y T_voie, juntas en la segunda), con las etiquetas del mismo ancho para que las celdas queden alineadas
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

  /** Al pasar a esta sección, las bibliotecas pueden haber cambiado en sus editores: se toman de nuevo. */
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
    // al marcar la casilla, el valor de partida es el que se estaba viendo, el de los parámetros de vía; al desmarcarla, se descarta lo escrito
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

  /** Al pasar el ratón por un vértice de un contorno de implantación, se resalta y se dan sus coordenadas (b, h) y las del contorno de referencia. */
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
    // Un clic sobre un vértice fija su detalle (otro clic sobre él, o fuera de los vértices, o Escape, lo suelta); arrastrar el dibujo no cuenta como clic.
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

  /** Marca en el dibujo el vértice fijado y pinta su detalle; si ya no existe (el contorno cambió), lo suelta. */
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
   * El detalle de un vértice: sus coordenadas, los valores básicos de los que salen las fórmulas (b, k_h, s₀, L, h_c0, D₀, I₀, D e I) y el desglose
   * de cada dirección como un presupuesto: los componentes, con sangría, en la columna de la izquierda; los subtotales de cada grupo en la del medio y el
   * total de la dirección en la de la derecha. Los fenómenos aleatorios llevan cada término, con su combinación.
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
    // los valores básicos en tres columnas: h_CR ya está en las coordenadas del punto
    const basicos: readonly (readonly [string, number | null, string])[] = [
      ['b', datos.b, 'b'], ['k_h', datos.kh, 'kh'], ['s₀', datos.s0, 's0'],
      ['L', datos.L, 'L'], ['h_c0', datos.hc0, 'hc0'], ['D₀', datos.D0, 'D0'],
      ['I₀', datos.I0, 'I0'], ['D', datos.D, 'D'], ['I', datos.I, 'I'],
    ];
    // una fila del presupuesto: la etiqueta, con su nivel de sangría, y su valor en la columna de un componente, de un subtotal o del total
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
    /** Los fenómenos aleatorios de una dirección: el subtotal, cada término con el signo de la dirección y cómo se combinan. */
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

  // --- Cambios ---

  /** Aplica una edición al proyecto; si no es válida, avisa y deja todo como estaba. */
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

  /** Un radio vacío, o «∞», es infinito. */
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
    // un radio 0 se convierte en infinito: la celda se queda en blanco (se ve su marca, ∞) aunque conserve el foco
    if (leido === 0) this.campos[campo].value = '';
  }

  /** Los datos de la sección, en el orden en que se ven, para recorrerlos con las flechas. */
  private get datosDeLaSeccion(): HTMLElement[] {
    const c = this.campos;
    return [this.tipoVia, c.velocidad, c.radio_horizontal, c.peralte, c.insuficiencia_peralte, c.radio_vertical];
  }

  /**
   * Las flechas arriba y abajo pasan de un dato de la sección al anterior o al siguiente, como el tabulador. En el desplegable del tipo de vía no
   * hacen nada, porque ahí cambian la opción elegida.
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

  /** Un aviso junto a la celda del sobreancho, que se quita solo a los 8 s. */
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

  // --- Pintado ---

  private pintar(): void {
    const galibos = this.fuentes.galibos();
    const grupos = this.fuentes.gruposVia();
    // Las bibliotecas pueden haber cambiado desde la última vez: los gálibos se mantienen coherentes y el grupo, si ya no existe, pasa al primero.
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
    // los parámetros de vía de la sección: si el grupo no da un valor, no hay contornos de implantación y se avisa
    const grupo = seccion ? this.fuentes.grupo(proyecto.grupo_parametros_via) : undefined;
    const via = seccion && grupo ? configuracionAleatoria(proyecto, grupo, seccion) : null;
    const sinParametro = via && !via.ok ? [t('problemasInfraestructura.parametro_via_sin_valor', { detalle: via.parametro })] : [];
    this.pintarDesplazamientoVia(proyecto, via?.ok ? (via.configuracion.via.exterior.T_voie ?? null) : null);
    // los problemas del sobreancho se dicen junto a su celda; el resto, en la lista de la sección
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
   * T_voie: con la casilla marcada, la celda tiene el valor del proyecto, que se puede escribir; sin marcar, en gris y sin escribir, el de los parámetros de vía
   * para la sección elegida (`delGrupo`, en metros), que cambia con su tipo de vía.
   */
  private pintarDesplazamientoVia(proyecto: ProyectoInfraestructura, delGrupo: number | null): void {
    const manual = proyecto.desplazamiento_via_manual;
    this.tvoieDeLosParametros = delGrupo === null ? null : Math.round(delGrupo * 1e9) / 1e6;
    this.desplazamientoViaMarca.checked = manual !== null;
    this.desplazamientoViaValor.readOnly = manual === null;
    this.desplazamientoViaValor.classList.toggle('de-referencia', manual === null);
    this.poner(this.desplazamientoViaValor, manual ?? this.tvoieDeLosParametros);
  }

  /** Pliega o despliega el cuadro del proyecto: plegado, solo se ven el método y los dos gálibos. */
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

  /** Rellena un desplegable con los nombres dados y deja elegido el actual; sin nombres, queda vacío y desactivado. */
  private rellenar(selector: HTMLSelectElement, nombres: readonly string[], actual: string): void {
    vaciar(selector);
    for (const nombre of nombres) selector.append(el('option', { value: nombre }, nombre));
    selector.disabled = nombres.length === 0;
    selector.value = actual;
  }

  /** El valor de un campo, salvo si la persona está escribiendo en él. Un radio infinito se deja en blanco (se ve su marca, ∞). */
  private poner(campo: HTMLInputElement, valor: number | null): void {
    if (document.activeElement === campo) return;
    campo.value = valor === null ? '' : numero(valor);
  }

  /** Los avisos del proyecto (no impiden calcular), cada uno con el nombre de su sección. */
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
   * Los contornos de referencia de los dos gálibos elegidos, los de implantación que salen de ellos (el saliente horizontal y el sobreancho
   * de vía; solo si el proyecto no tiene problemas) y los lados de la curva.
   */
  private pintarDibujo(galibos: readonly GaliboResuelto[], proyecto: ProyectoInfraestructura, seccion: ProyectoInfraestructura['secciones'][number] | undefined, calculable: boolean, aleatorios: ConfiguracionAleatoria | null): void {
    const entrada = seccion ? entradaDeSeccion(seccion) : null;
    const contorno = (tipo: 'partes_altas' | 'partes_bajas', nombre: string, clase: 'galibo' | 'bajas'): ContornoDibujo[] => {
      const g = buscarGalibo(galibos, tipo, nombre);
      // un gálibo a medio escribir (puntos que no son números) no se dibuja
      if (!g || !g.puntos.every((p) => Number.isFinite(p.b) && Number.isFinite(p.h))) return [];
      const referencia: ContornoDibujo = { puntos: contornoCompleto(g.puntos, tipo), clase };
      if (!calculable || !entrada) return [referencia];
      // los efectos cuasiestáticos se suman cuando no hay combinación de efectos cuasiestáticos y aleatorios
      const cuasiestatico = proyecto.combinacion_efectos === 'sin_combinacion' ? calculoCuasiestatico(entrada) : undefined;
      const vertices = contornoImplantacion(g, entrada, proyecto.sobreancho / 1000, aleatorios ? calculoAleatorio(aleatorios) : undefined, cuasiestatico);
      return [referencia, { puntos: vertices.map((v) => v.implantacion), clase: `implantacion-${clase}`, vertices, galibo: g.nombre }];
    };
    const contornos = [...contorno('partes_altas', proyecto.galibo_partes_altas, 'galibo'), ...contorno('partes_bajas', proyecto.galibo_partes_bajas, 'bajas')];
    const interior = entrada?.interior ?? null;
    // los vértices por su identificador, el mismo que lleva cada uno en el dibujo (`${posición del contorno}-${posición del vértice}`)
    this.vertices = new Map();
    contornos.forEach((c, i) => c.vertices?.forEach((v, k) => this.vertices.set(`${i}-${k}`, { vertice: v, galibo: c.galibo ?? '' })));
    this.dibujo.pintar((vista) => dibujarInfraestructura(contornos, interior, vista, {
      titulo: t('infraestructura.dibujo'), ejeB: t('galibos.tabla.ejeB'), ejeH: t('galibos.tabla.ejeH'),
      interior: t('infraestructura.interior'), exterior: t('infraestructura.exterior'),
    }));
    this.aplicarFijado();
  }
}
