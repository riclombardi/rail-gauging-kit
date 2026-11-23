// Sección de configuración: las opciones de la aplicación. De momento, el idioma, el tema de colores y el modo de trabajo.
import { COMBINACIONES, EXPRESIONES_OSCILACION, type Combinacion, type ExpresionOscilacion } from '../../core/infraestructura/modelo';
import type { OpcionesProyectoNuevo } from '../../core/infraestructura/opcionesProyectoNuevo';
import { leerNumero } from '../../core/formato';
import { el, vaciar } from '../dom';
import { IDIOMAS, idiomaActual, separadorDecimal, t, type Idioma } from '../i18n/i18n';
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
  /** Las opciones con las que empieza un proyecto de infraestructura nuevo, y cómo se guardan. */
  opcionesProyectoNuevo(): OpcionesProyectoNuevo;
  alCambiarOpcionesProyectoNuevo(opciones: OpcionesProyectoNuevo): void;
  /** Los nombres de los grupos de parámetros de vía de la biblioteca, para elegir el de los proyectos nuevos. */
  gruposVia(): string[];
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
      el('h2', {}, t('configuracion.general')),
      el('section', { class: 'opciones' },
        this.opcion('opcion-idioma', t('configuracion.idioma'), idioma, t('configuracion.ayudaIdioma')),
        this.opcion('opcion-tema', t('configuracion.tema'), tema, t('configuracion.ayudaTema')),
        this.opcion('opcion-modo', t('configuracion.modo'), modo, t('configuracion.ayudaModo'))),
      el('h2', {}, t('configuracion.proyectoNuevo.titulo')),
      this.opcionesProyectoNuevo(),
    );
  }

  /** Las opciones con las que empieza un proyecto de infraestructura nuevo: se guardan al cambiar cada una. */
  private opcionesProyectoNuevo(): HTMLElement {
    let actuales = this.opciones.opcionesProyectoNuevo();
    const separador = separadorDecimal();
    const guardar = (cambio: Partial<OpcionesProyectoNuevo>) => {
      actuales = { ...actuales, ...cambio };
      this.opciones.alCambiarOpcionesProyectoNuevo(actuales);
    };
    // el grupo, entre los de la biblioteca; vacío, el primero (también si el elegido ya no existe)
    const grupos = this.opciones.gruposVia();
    const grupo = el('select', { id: 'nuevo-grupo' },
      el('option', { value: '' }, t('configuracion.proyectoNuevo.primeroDeLaBiblioteca')),
      ...grupos.map((g) => el('option', { value: g, selected: g === actuales.grupo_parametros_via }, g)));
    grupo.addEventListener('change', () => guardar({ grupo_parametros_via: grupo.value === '' ? null : grupo.value }));
    // el sobreancho en mm; en blanco, el máximo del gálibo
    const mostrar = (valor: number | null) => (valor === null ? '' : String(valor).replace('.', separador));
    const sobreancho = el('input', { type: 'text', inputmode: 'decimal', id: 'nuevo-sobreancho', class: 'campo-nuevo', placeholder: t('configuracion.proyectoNuevo.maximo'), autocomplete: 'off', value: mostrar(actuales.sobreancho) });
    sobreancho.addEventListener('change', () => {
      const leido = sobreancho.value.trim() === '' ? null : leerNumero(sobreancho.value);
      if (leido === 'invalido' || (leido !== null && leido < 0)) {
        sobreancho.value = mostrar(actuales.sobreancho);
        return;
      }
      guardar({ sobreancho: leido });
    });
    const combinacion = this.desplegable('nuevo-combinacion', COMBINACIONES, actuales.combinacion_efectos, (c) => t(`infraestructura.combinaciones.${c}`), (c: Combinacion) => guardar({ combinacion_efectos: c }));
    const expresion = this.desplegable('nuevo-expresion', EXPRESIONES_OSCILACION, actuales.expresion_oscilaciones, (x) => t(`infraestructura.expresiones.${x}`), (x: ExpresionOscilacion) => guardar({ expresion_oscilaciones: x }));
    const solidarios = this.desplegable('nuevo-solidarios', ['no', 'si'] as const, actuales.obstaculos_solidarios ? 'si' : 'no', (v) => t(`infraestructura.sino.${v}`), (v) => guardar({ obstaculos_solidarios: v === 'si' }));
    return el('section', { class: 'opciones opciones-nuevo' },
      el('p', { class: 'ayuda' }, t('configuracion.proyectoNuevo.ayuda')),
      this.opcion('nuevo-grupo', t('infraestructura.grupoVia'), grupo, ''),
      this.opcion('nuevo-sobreancho', t('infraestructura.sobreancho'), el('span', { class: 'con-unidad' }, sobreancho, 'mm'), t('configuracion.proyectoNuevo.ayudaSobreancho')),
      this.opcion('nuevo-combinacion', t('infraestructura.combinacion'), combinacion, ''),
      this.opcion('nuevo-expresion', t('infraestructura.expresionOscilaciones'), expresion, ''),
      this.opcion('nuevo-solidarios', t('infraestructura.obstaculosSolidarios'), solidarios, ''),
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
