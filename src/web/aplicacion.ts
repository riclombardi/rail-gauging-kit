// Marco de la aplicación: el menú de secciones a la izquierda, con un icono y un texto corto por
// sección, y a la derecha la sección elegida. Todas las secciones se crean al arrancar, cada una en su
// contenedor, y solo se ve la elegida: al volver a una sección, está como se dejó.
//
// Al cambiar de idioma, la aplicación rehace todas las secciones con los textos nuevos y vuelve a la
// que estaba a la vista; lo que cada sección necesita conservar (la colección y su historial en el
// editor) vive fuera de ella y pasa a la sección nueva.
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
   * `alElegirIdioma` guarda la elección para el próximo arranque; la aplicación cambia el idioma y se
   * rehace sin recargar la página, de modo que no se pierde nada de lo que no se ha guardado.
   */
  constructor(
    private readonly raiz: HTMLElement,
    plataforma: Plataforma,
    private readonly entradas: readonly EntradaMenu[],
    private readonly alElegirIdioma: (idioma: Idioma) => void,
  ) {
    if (entradas.length === 0) throw new Error('La aplicación necesita al menos una sección');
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
    // Cada sección se monta con su contenedor ya visible u oculto, para que pinte sabiendo si está a la vista.
    this.marcarActiva();
    for (const m of this.montadas) m.seccion.montar();
    this.raiz.append(menu, contenido);
    this.mostrar(this.activa);
  }

  /** Pasa a la sección `id`. */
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

  /** Cambia el idioma y rehace la interfaz, en la misma sección. */
  cambiarIdioma(idioma: Idioma): void {
    this.alElegirIdioma(idioma);
    establecerIdioma(idioma);
    for (const m of this.montadas) m.seccion.desmontar();
    vaciar(this.raiz);
    this.montar();
  }

  /** Se puede cerrar si todas las secciones lo permiten; se pregunta empezando por la que está a la vista. */
  private async puedeCerrar(): Promise<boolean> {
    const enOrden = [...this.montadas].sort((a, b) => Number(b.entrada.id === this.activa) - Number(a.entrada.id === this.activa));
    for (const m of enOrden) {
      if (!(await m.seccion.puedeCerrar())) return false;
    }
    return true;
  }
}
