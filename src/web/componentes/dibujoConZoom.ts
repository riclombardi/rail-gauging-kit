// Frame of an SVG drawing with zoom: the + and − buttons, the mouse wheel (which zooms around the point under it), dragging to pan the zoomed drawing
// and double click to see it whole again. The part that is seen is a `Vista` (pure functions in `core/galibos/vista.ts`) that only changes the
// `viewBox` of the SVG, without repainting it. It is shared by the gauge editor and the infrastructure drawing.
//
// The texts and points of the drawing do not change size with the zoom: the stylesheet gives them in pixels via `--u`, the metres one pixel occupies
// with the current view, which this component updates.
import type { RangoDibujo } from '../../core/galibos/geometria';
import { ampliacionDe, AMPLIACION_MAXIMA, ampliar, centroDe, desplazar, metrosPorPixel, PASO_ZOOM, viewBoxDe, vistaCompleta, type Vista } from '../../core/galibos/vista';
import { el, vaciar } from '../dom';

export interface EtiquetasZoom {
  ampliar: string;
  reducir: string;
}

export class DibujoConZoom {
  readonly elemento: HTMLElement;
  private readonly lienzo = el('div', { class: 'lienzo' });
  private readonly botonAmpliar: HTMLButtonElement;
  private readonly botonReducir: HTMLButtonElement;
  private vista: Vista;
  /** The full view with which `vista` was calculated: when the drawing range changes, the zoom goes back to seeing everything. */
  private completa: Vista;
  /** Last point of the drag, in pixels, or null if not dragging. */
  private arrastre: { x: number; y: number } | null = null;

  /** `senal` cuts off what the component puts outside itself (the size observer) when the section is unmounted. */
  constructor(etiquetas: EtiquetasZoom, rango: RangoDibujo, senal: AbortSignal) {
    this.completa = vistaCompleta(rango);
    this.vista = this.completa;
    this.botonAmpliar = el('button', { type: 'button', 'data-zoom': 'ampliar', title: etiquetas.ampliar, 'aria-label': etiquetas.ampliar }, '+');
    this.botonReducir = el('button', { type: 'button', 'data-zoom': 'reducir', title: etiquetas.reducir, 'aria-label': etiquetas.reducir }, '−');
    this.elemento = el('figure', { class: 'marco-dibujo' }, this.lienzo, el('div', { class: 'controles-zoom' }, this.botonAmpliar, this.botonReducir));
    this.elemento.addEventListener('click', (ev) => this.alPulsarZoom(ev.target as HTMLElement));
    this.lienzo.addEventListener('wheel', (ev) => this.alRodar(ev), { passive: false });
    this.lienzo.addEventListener('pointerdown', (ev) => this.alEmpezarArrastre(ev));
    this.lienzo.addEventListener('dragstart', (ev) => ev.preventDefault()); // no native drag and drop (the «forbidden» cursor)
    this.lienzo.addEventListener('pointermove', (ev) => this.alArrastrar(ev));
    this.lienzo.addEventListener('pointerup', (ev) => this.alTerminarArrastre(ev));
    this.lienzo.addEventListener('pointercancel', (ev) => this.alTerminarArrastre(ev));
    this.lienzo.addEventListener('dblclick', () => this.aplicarVista(this.completa));
    // The size of texts and points depends on the on-screen width of the drawing, which changes with the window and when the section is shown.
    const observador = new ResizeObserver(() => this.aplicarVista(this.vista));
    observador.observe(this.lienzo);
    senal.addEventListener('abort', () => observador.disconnect());
  }

  /** The range covered by the drawing; if it changes, the zoom goes back to seeing everything. */
  fijarRango(rango: RangoDibujo): void {
    const completa = vistaCompleta(rango);
    if (completa.alto !== this.completa.alto || completa.ancho !== this.completa.ancho) {
      this.completa = completa;
      this.vista = completa;
    }
  }

  /** Paints the drawing given by `crear`, which receives the current view, and keeps the zoom. */
  pintar(crear: (vista: Vista) => SVGSVGElement): void {
    vaciar(this.lienzo);
    this.lienzo.append(crear(this.vista));
    this.aplicarVista(this.vista);
  }

  /** The part of the drawing that is seen. */
  get vistaActual(): Vista {
    return this.vista;
  }

  /** Shows that part of the drawing, without repainting it: only the `viewBox` changes. */
  private aplicarVista(vista: Vista): void {
    this.vista = vista;
    const svg = this.lienzo.querySelector('svg');
    svg?.setAttribute('viewBox', viewBoxDe(vista));
    svg?.style.setProperty('--u', String(metrosPorPixel(vista, vista.ancho * this.escala(vista))));
    const ampliacion = ampliacionDe(vista, this.completa);
    this.botonAmpliar.disabled = ampliacion >= AMPLIACION_MAXIMA - 1e-9;
    this.botonReducir.disabled = ampliacion <= 1 + 1e-9;
    this.lienzo.classList.toggle('ampliado', ampliacion > 1 + 1e-9);
  }

  /**
   * Screen pixels per metre of the drawing with this view: the smaller of the two given by the width and the height of the box, because if the box
   * does not have the proportions of the view, the SVG fits to it and leaves margins.
   */
  private escala(vista: Vista): number {
    const caja = this.lienzo.getBoundingClientRect();
    return Math.min(caja.width / vista.ancho, caja.height / vista.alto);
  }

  /** Point of the drawing (in metres) under the mouse, counting the margins the SVG leaves if it does not fill its box. */
  private puntoDelDibujo(ev: MouseEvent): { x: number; y: number } {
    const caja = this.lienzo.getBoundingClientRect();
    const escala = this.escala(this.vista);
    const margenX = (caja.width - this.vista.ancho * escala) / 2;
    const margenY = (caja.height - this.vista.alto * escala) / 2;
    return { x: this.vista.x + (ev.clientX - caja.left - margenX) / escala, y: this.vista.y + (ev.clientY - caja.top - margenY) / escala };
  }

  private alRodar(ev: WheelEvent): void {
    ev.preventDefault();
    const p = this.puntoDelDibujo(ev);
    this.aplicarVista(ampliar(this.vista, Math.exp(-ev.deltaY * 0.002), p.x, p.y, this.completa));
  }

  private alPulsarZoom(destino: HTMLElement): void {
    const accion = destino.closest<HTMLElement>('button[data-zoom]')?.dataset.zoom;
    if (!accion) return;
    const centro = centroDe(this.vista);
    this.aplicarVista(ampliar(this.vista, accion === 'ampliar' ? PASO_ZOOM : 1 / PASO_ZOOM, centro.x, centro.y, this.completa));
  }

  private alEmpezarArrastre(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    this.arrastre = { x: ev.clientX, y: ev.clientY };
    this.lienzo.setPointerCapture(ev.pointerId);
    this.lienzo.classList.add('arrastrando');
  }

  /** Dragging with the mouse pans the drawing: it only has an effect with zoom, because when whole there is nowhere to go. */
  private alArrastrar(ev: PointerEvent): void {
    if (!this.arrastre) return;
    const escala = this.escala(this.vista);
    const dx = (ev.clientX - this.arrastre.x) / escala;
    const dy = (ev.clientY - this.arrastre.y) / escala;
    this.arrastre = { x: ev.clientX, y: ev.clientY };
    this.aplicarVista(desplazar(this.vista, -dx, -dy, this.completa));
  }

  private alTerminarArrastre(ev: PointerEvent): void {
    this.arrastre = null;
    this.lienzo.classList.remove('arrastrando');
    if (this.lienzo.hasPointerCapture(ev.pointerId)) this.lienzo.releasePointerCapture(ev.pointerId);
  }
}
