// Sección de configuración: las opciones de la aplicación. De momento, el idioma, el tema de colores y el modo de trabajo.
import { el, vaciar } from '../dom';
import { IDIOMAS, idiomaActual, t, type Idioma } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';
import { MODOS, type Modo } from '../modo';
import { TEMAS, type Tema } from '../tema';

/** Lo que la sección necesita de la aplicación, que guarda las elecciones y las aplica. */
export interface OpcionesAplicacion {
  /** Guarda el idioma y rehace la interfaz en el idioma nuevo. */
  alCambiarIdioma(idioma: Idioma): void;
  tema(): Tema;
  alCambiarTema(tema: Tema): void;
  modo(): Modo;
  alCambiarModo(modo: Modo): void;
}

export class SeccionConfiguracion implements Seccion {
  readonly id = 'configuracion';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly opciones: OpcionesAplicacion,
  ) {}

  montar(): void {
    const idioma = this.desplegable('opcion-idioma', IDIOMAS, idiomaActual(), (i) => t(`idiomas.${i}`), (i) => this.opciones.alCambiarIdioma(i));
    const tema = this.desplegable('opcion-tema', TEMAS, this.opciones.tema(), (x) => t(`configuracion.temas.${x}`), (x) => this.opciones.alCambiarTema(x));
    const modo = this.desplegable('opcion-modo', MODOS, this.opciones.modo(), (x) => t(`configuracion.modos.${x}`), (x) => this.opciones.alCambiarModo(x));
    this.raiz.append(
      el('header', { class: 'cabecera-seccion' }, el('h1', {}, t('secciones.configuracion'))),
      el('section', { class: 'opciones' },
        this.opcion('opcion-idioma', t('configuracion.idioma'), idioma, t('configuracion.ayudaIdioma')),
        this.opcion('opcion-tema', t('configuracion.tema'), tema, t('configuracion.ayudaTema')),
        this.opcion('opcion-modo', t('configuracion.modo'), modo, t('configuracion.ayudaModo'))),
    );
  }

  private desplegable<T extends string>(id: string, valores: readonly T[], actual: T, texto: (v: T) => string, alCambiar: (v: T) => void): HTMLSelectElement {
    const selector = el('select', { id }, ...valores.map((v) => el('option', { value: v, selected: v === actual }, texto(v))));
    selector.addEventListener('change', () => alCambiar(selector.value as T));
    return selector;
  }

  private opcion(id: string, etiqueta: string, control: HTMLElement, ayuda: string): HTMLElement {
    return el('div', { class: 'opcion' },
      el('div', { class: 'fila' }, el('label', { for: id }, etiqueta), control),
      el('p', { class: 'ayuda' }, ayuda));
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
