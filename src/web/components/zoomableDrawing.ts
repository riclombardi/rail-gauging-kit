// Frame of an SVG drawing with zoom: the + and − buttons, the mouse wheel (which zooms around the point under it), dragging to pan the zoomed drawing
// and double click to see it whole again. The part that is seen is a `View` (pure functions in `core/gauges/view.ts`) that only changes the
// `viewBox` of the SVG, without repainting it. It is shared by the gauge editor and the infrastructure drawing.
//
// The texts and points of the drawing do not change size with the zoom: the stylesheet gives them in pixels via `--u`, the metres one pixel occupies
// with the current view, which this component updates.
import type { DrawingRange } from '../../core/gauges/geometry';
import { zoomOf, MAX_ZOOM, zoomIn, centerOf, pan, metresPerPixel, ZOOM_STEP, viewBoxOf, fullView, type View } from '../../core/gauges/view';
import { el, clear } from '../dom';

export interface ZoomLabels {
  zoomIn: string;
  zoomOut: string;
}

export class ZoomableDrawing {
  readonly element: HTMLElement;
  private readonly canvas = el('div', { class: 'canvas' });
  private readonly zoomInButton: HTMLButtonElement;
  private readonly zoomOutButton: HTMLButtonElement;
  private view: View;
  /** The full view with which `view` was calculated: when the drawing range changes, the zoom goes back to seeing everything. */
  private complete: View;
  /** Last point of the drag, in pixels, or null if not dragging. */
  private drag: { x: number; y: number } | null = null;

  /** `signal` cuts off what the component puts outside itself (the size observer) when the section is unmounted. */
  constructor(labels: ZoomLabels, range: DrawingRange, signal: AbortSignal) {
    this.complete = fullView(range);
    this.view = this.complete;
    this.zoomInButton = el('button', { type: 'button', 'data-zoom': 'zoomIn', title: labels.zoomIn, 'aria-label': labels.zoomIn }, '+');
    this.zoomOutButton = el('button', { type: 'button', 'data-zoom': 'zoomOut', title: labels.zoomOut, 'aria-label': labels.zoomOut }, '−');
    this.element = el('figure', { class: 'drawing-frame' }, this.canvas, el('div', { class: 'zoom-controls' }, this.zoomInButton, this.zoomOutButton));
    this.element.addEventListener('click', (ev) => this.onZoomPress(ev.target as HTMLElement));
    this.canvas.addEventListener('wheel', (ev) => this.onWheel(ev), { passive: false });
    this.canvas.addEventListener('pointerdown', (ev) => this.onDragStart(ev));
    this.canvas.addEventListener('dragstart', (ev) => ev.preventDefault()); // no native drag and drop (the «forbidden» cursor)
    this.canvas.addEventListener('pointermove', (ev) => this.onDrag(ev));
    this.canvas.addEventListener('pointerup', (ev) => this.onDragEnd(ev));
    this.canvas.addEventListener('pointercancel', (ev) => this.onDragEnd(ev));
    this.canvas.addEventListener('dblclick', () => this.applyView(this.complete));
    // The size of texts and points depends on the on-screen width of the drawing, which changes with the window and when the section is shown.
    const observer = new ResizeObserver(() => this.applyView(this.view));
    observer.observe(this.canvas);
    signal.addEventListener('abort', () => observer.disconnect());
  }

  /** The range covered by the drawing; if it changes, the zoom goes back to seeing everything. */
  clampRange(range: DrawingRange): void {
    const complete = fullView(range);
    if (complete.totalHeight !== this.complete.totalHeight || complete.width !== this.complete.width) {
      this.complete = complete;
      this.view = complete;
    }
  }

  /** Paints the drawing given by `create`, which receives the current view, and keeps the zoom. */
  paint(create: (view: View) => SVGSVGElement): void {
    clear(this.canvas);
    this.canvas.append(create(this.view));
    this.applyView(this.view);
  }

  /** The part of the drawing that is seen. */
  get currentView(): View {
    return this.view;
  }

  /** Shows that part of the drawing, without repainting it: only the `viewBox` changes. */
  private applyView(view: View): void {
    this.view = view;
    const svg = this.canvas.querySelector('svg');
    svg?.setAttribute('viewBox', viewBoxOf(view));
    svg?.style.setProperty('--u', String(metresPerPixel(view, view.width * this.scale(view))));
    const zoom = zoomOf(view, this.complete);
    this.zoomInButton.disabled = zoom >= MAX_ZOOM - 1e-9;
    this.zoomOutButton.disabled = zoom <= 1 + 1e-9;
    this.canvas.classList.toggle('zoomedIn', zoom > 1 + 1e-9);
  }

  /**
   * Screen pixels per metre of the drawing with this view: the smaller of the two given by the width and the height of the box, because if the box
   * does not have the proportions of the view, the SVG fits to it and leaves margins.
   */
  private scale(view: View): number {
    const carbody = this.canvas.getBoundingClientRect();
    return Math.min(carbody.width / view.width, carbody.height / view.totalHeight);
  }

  /** Point of the drawing (in metres) under the mouse, counting the margins the SVG leaves if it does not fill its box. */
  private drawingPoint(ev: MouseEvent): { x: number; y: number } {
    const carbody = this.canvas.getBoundingClientRect();
    const scale = this.scale(this.view);
    const marginX = (carbody.width - this.view.width * scale) / 2;
    const marginY = (carbody.height - this.view.totalHeight * scale) / 2;
    return { x: this.view.x + (ev.clientX - carbody.left - marginX) / scale, y: this.view.y + (ev.clientY - carbody.top - marginY) / scale };
  }

  private onWheel(ev: WheelEvent): void {
    ev.preventDefault();
    const p = this.drawingPoint(ev);
    this.applyView(zoomIn(this.view, Math.exp(-ev.deltaY * 0.002), p.x, p.y, this.complete));
  }

  private onZoomPress(target: HTMLElement): void {
    const action = target.closest<HTMLElement>('button[data-zoom]')?.dataset.zoom;
    if (!action) return;
    const center = centerOf(this.view);
    this.applyView(zoomIn(this.view, action === 'zoomIn' ? ZOOM_STEP : 1 / ZOOM_STEP, center.x, center.y, this.complete));
  }

  private onDragStart(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    this.drag = { x: ev.clientX, y: ev.clientY };
    this.canvas.setPointerCapture(ev.pointerId);
    this.canvas.classList.add('dragging');
  }

  /** Dragging with the mouse pans the drawing: it only has an effect with zoom, because when whole there is nowhere to go. */
  private onDrag(ev: PointerEvent): void {
    if (!this.drag) return;
    const scale = this.scale(this.view);
    const dx = (ev.clientX - this.drag.x) / scale;
    const dy = (ev.clientY - this.drag.y) / scale;
    this.drag = { x: ev.clientX, y: ev.clientY };
    this.applyView(pan(this.view, -dx, -dy, this.complete));
  }

  private onDragEnd(ev: PointerEvent): void {
    this.drag = null;
    this.canvas.classList.remove('dragging');
    if (this.canvas.hasPointerCapture(ev.pointerId)) this.canvas.releasePointerCapture(ev.pointerId);
  }
}
