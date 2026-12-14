// Settings section: the options of the application. For the moment, the language, the colour theme and the working mode.
import { COMBINACIONES, EXPRESIONES_OSCILACION, METODOS, type Combinacion, type ExpresionOscilacion, type Metodo } from '../../core/infraestructura/modelo';
import type { OpcionesProyectoNuevo } from '../../core/infraestructura/opcionesProyectoNuevo';
import { el, vaciar } from '../dom';
import { IDIOMAS, idiomaActual, t, type Idioma } from '../i18n/i18n';
import type { Seccion } from '../secciones/seccion';
import type { Modo } from '../modo';
import { TEMAS, type Tema } from '../tema';

/** What the section needs from the application, which stores the choices and applies them. */
export interface OpcionesAplicacion {
  /** Stores the language and rebuilds the interface in the new language. */
  alCambiarIdioma(idioma: Idioma): void;
  tema(): Tema;
  alCambiarTema(tema: Tema): void;
  modo(): Modo;
  alCambiarModo(modo: Modo): void;
  /** The options a new infrastructure project starts with, and how they are stored. */
  opcionesProyectoNuevo(): OpcionesProyectoNuevo;
  alCambiarOpcionesProyectoNuevo(opciones: OpcionesProyectoNuevo): void;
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
    const modo = this.interruptor('opcion-modo', this.opciones.modo() === 'experimental', (activo) => this.opciones.alCambiarModo(activo ? 'experimental' : 'normal'));
    this.raiz.append(
      el('header', { class: 'cabecera-seccion' }, el('h1', {}, t('secciones.configuracion'))),
      el('h2', {}, t('configuracion.general')),
      el('section', { class: 'opciones' },
        this.opcion('opcion-idioma', t('configuracion.idioma'), idioma, t('configuracion.ayudaIdioma')),
        this.opcion('opcion-tema', t('configuracion.tema'), tema, t('configuracion.ayudaTema')),
        this.opcion('opcion-modo', t('configuracion.modo'), modo, t('configuracion.ayudaModo'))),
      el('h2', {}, t('configuracion.proyectoNuevo.titulo')),
      this.opcionesProyectoNuevo(),
    );
  }

  /** The options a new infrastructure project starts with: they are stored as each one changes. */
  private opcionesProyectoNuevo(): HTMLElement {
    let actuales = this.opciones.opcionesProyectoNuevo();
    const guardar = (cambio: Partial<OpcionesProyectoNuevo>) => {
      actuales = { ...actuales, ...cambio };
      this.opciones.alCambiarOpcionesProyectoNuevo(actuales);
    };
    const metodo = this.desplegable('nuevo-metodo', METODOS, actuales.metodo, (m) => t(`infraestructura.metodos.${m}`), (m: Metodo) => guardar({ metodo: m }));
    const combinacion = this.desplegable('nuevo-combinacion', COMBINACIONES, actuales.combinacion_efectos, (c) => t(`infraestructura.combinaciones.${c}`), (c: Combinacion) => guardar({ combinacion_efectos: c }));
    const expresion = this.desplegable('nuevo-expresion', EXPRESIONES_OSCILACION, actuales.expresion_oscilaciones, (x) => t(`infraestructura.expresiones.${x}`), (x: ExpresionOscilacion) => guardar({ expresion_oscilaciones: x }));
    const solidarios = this.desplegable('nuevo-solidarios', ['no', 'si'] as const, actuales.obstaculos_solidarios ? 'si' : 'no', (v) => t(`infraestructura.sino.${v}`), (v) => guardar({ obstaculos_solidarios: v === 'si' }));
    return el('section', { class: 'opciones opciones-nuevo' },
      el('p', { class: 'ayuda' }, t('configuracion.proyectoNuevo.ayuda')),
      this.opcion('nuevo-metodo', t('infraestructura.metodo'), metodo, t('configuracion.proyectoNuevo.ayudaMetodo')),
      this.opcion('nuevo-combinacion', t('infraestructura.combinacion'), combinacion, ''),
      this.opcion('nuevo-expresion', t('infraestructura.expresionOscilaciones'), expresion, ''),
      this.opcion('nuevo-solidarios', t('infraestructura.obstaculosSolidarios'), solidarios, ''),
    );
  }

  /** A yes-or-no option as a toggle: on at the right and in the accent colour, off at the left and in grey. */
  private interruptor(id: string, activo: boolean, alCambiar: (activo: boolean) => void): HTMLElement {
    const casilla = el('input', { type: 'checkbox', role: 'switch', id, checked: activo });
    casilla.addEventListener('change', () => alCambiar(casilla.checked));
    return el('label', { class: 'interruptor interruptor-opcion', for: id }, casilla, el('span', { class: 'pista' }));
  }

  private desplegable<T extends string>(id: string, valores: readonly T[], actual: T, texto: (v: T) => string, alCambiar: (v: T) => void): HTMLSelectElement {
    const selector = el('select', { id }, ...valores.map((v) => el('option', { value: v, selected: v === actual }, texto(v))));
    selector.addEventListener('change', () => alCambiar(selector.value as T));
    return selector;
  }

  private opcion(id: string, etiqueta: string, control: HTMLElement, ayuda: string): HTMLElement {
    return el('div', { class: 'opcion' },
      el('div', { class: 'fila' }, el('label', { for: id }, etiqueta), control),
      ...(ayuda === '' ? [] : [el('p', { class: 'ayuda' }, ayuda)]));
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
