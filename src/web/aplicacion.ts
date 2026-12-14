// Application frame: the sections menu on the left, with an icon and a short text per section, and on the right the chosen section. All the sections
// are created at startup, each in its own container, and only the chosen one is visible: on returning to a section, it is as it was left.
//
// When the language changes, the application rebuilds all the sections with the new texts and returns to the one that was visible; what each section
// needs to keep (the collection and its history in the editor) lives outside it and is passed to the new section.
import type { Plataforma } from '../plataforma/plataforma';
import { el, vaciar } from './dom';
import { establecerIdioma, t, type Idioma } from './i18n/i18n';
import type { EntradaMenu, Seccion } from './secciones/seccion';

interface SeccionMontada {
  entrada: EntradaMenu;
  contenedor: HTMLElement;
  seccion: Seccion;
  boton: HTMLButtonElement;
}

export class Aplicacion {
  private montadas: SeccionMontada[] = [];
  private activa: string;

  /**
   * `alElegirIdioma` stores the choice for the next startup; the application changes the language and rebuilds without reloading the page, so nothing
   * that has not been saved is lost.
   */
  constructor(
    private readonly raiz: HTMLElement,
    plataforma: Plataforma,
    private readonly entradas: readonly EntradaMenu[],
    private readonly alElegirIdioma: (idioma: Idioma) => void,
  ) {
    if (entradas.length === 0) throw new Error('The application needs at least one section');
    this.activa = entradas[0]!.id;
    plataforma.alCerrar(() => this.puedeCerrar());
  }

  montar(): void {
    const menu = el('nav', { class: 'menu-secciones', 'aria-label': t('secciones.menu') });
    const contenido = el('main', { class: 'contenido' });
    this.montadas = this.entradas.map((entrada) => {
      const contenedor = el('div', { class: 'seccion', id: `seccion-${entrada.id}` });
      const boton = el('button', { type: 'button', class: 'boton-seccion', 'aria-controls': contenedor.id, title: t(entrada.texto) },
        entrada.icono(),
        el('span', { class: 'texto-seccion' }, t(entrada.texto)));
      boton.addEventListener('click', () => this.mostrar(entrada.id));
      menu.append(boton);
      if (entrada.separadorDespues) menu.append(el('hr', { class: 'separador-menu' }));
      contenido.append(contenedor);
      const seccion = entrada.crear(contenedor);
      return { entrada, contenedor, seccion, boton };
    });
    // Each section is mounted with its container already visible or hidden, so that it paints knowing whether it is in view.
    this.marcarActiva();
    for (const m of this.montadas) m.seccion.montar();
    this.raiz.append(menu, contenido);
    this.mostrar(this.activa);
  }

  /** Switches to section `id`. */
  mostrar(id: string): void {
    const m = this.montadas.find((x) => x.entrada.id === id);
    if (!m) return;
    this.activa = id;
    this.marcarActiva();
    document.title = `${m.seccion.tituloVentana()} · ${t('app.nombre')}`;
    m.seccion.alMostrar?.();
  }

  private marcarActiva(): void {
    for (const m of this.montadas) {
      const activa = m.entrada.id === this.activa;
      m.contenedor.hidden = !activa;
      if (activa) m.boton.setAttribute('aria-current', 'page');
      else m.boton.removeAttribute('aria-current');
    }
  }

  /** Changes the language and rebuilds the interface, in the same section. */
  cambiarIdioma(idioma: Idioma): void {
    this.alElegirIdioma(idioma);
    establecerIdioma(idioma);
    for (const m of this.montadas) m.seccion.desmontar();
    vaciar(this.raiz);
    this.montar();
  }

  /** It can be closed if all the sections allow it; they are asked starting with the one in view. */
  private async puedeCerrar(): Promise<boolean> {
    const enOrden = [...this.montadas].sort((a, b) => Number(b.entrada.id === this.activa) - Number(a.entrada.id === this.activa));
    for (const m of enOrden) {
      if (!(await m.seccion.puedeCerrar())) return false;
    }
    return true;
  }
}
