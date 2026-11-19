// Sección de configuración: las opciones de la aplicación. De momento, el idioma de la interfaz.
import { el, vaciar } from '../dom';
import { IDIOMAS, idiomaActual, t, type Idioma } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';

export class SeccionConfiguracion implements Seccion {
  readonly id = 'configuracion';

  /** `alCambiarIdioma` lo da la aplicación, que guarda la elección y rehace la interfaz en el idioma nuevo. */
  constructor(
    private readonly raiz: HTMLElement,
    private readonly alCambiarIdioma: (idioma: Idioma) => void,
  ) {}

  montar(): void {
    const selector = el('select', { id: 'opcion-idioma' },
      ...IDIOMAS.map((i) => el('option', { value: i, selected: i === idiomaActual() }, t(`idiomas.${i}`))));
    selector.addEventListener('change', () => this.alCambiarIdioma(selector.value as Idioma));
    this.raiz.append(
      el('header', { class: 'cabecera-seccion' }, el('h1', {}, t('secciones.configuracion'))),
      el('section', { class: 'opciones' },
        el('div', { class: 'opcion' },
          el('div', { class: 'fila' }, el('label', { for: 'opcion-idioma' }, t('configuracion.idioma')), selector),
          el('p', { class: 'ayuda' }, t('configuracion.ayudaIdioma')))),
    );
  }

  desmontar(): void {
    vaciar(this.raiz);
  }

  tituloVentana(): string {
    return t('secciones.configuracion');
  }

  async puedeCerrar(): Promise<boolean> {
    return true;
  }
}
