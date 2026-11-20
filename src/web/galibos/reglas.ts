// Panel de las reglas asociadas a un gálibo, debajo de su dibujo y su tabla de puntos (SPEC.md, sección 6): de dónde
// salen sus datos básicos (ninguna regla, datos propios o «mismos datos que» otro gálibo), la tabla de esos datos, y la
// tabla de k_h con sus horquillas de altura. No sabe de ficheros ni de historial: cada gesto llama a una edición del
// núcleo a través de `AccionesReglas`, y el editor repinta el panel con la colección nueva.
import { type ErrorFormula, leerValor, textoDeFormula } from '../../core/formula';
import { leerNumero, numeroCompleto } from '../../core/formato';
import { dominioKh, resolverDatos } from '../../core/galibos/cinematica';
import { CATALOGO_DATOS, esReferencia, VARIABLE_ALTURA, VARIABLE_KH } from '../../core/galibos/datosBasicos';
import { ALTURA_DE_SEPARACION } from '../../core/galibos/rangos';
import { tienePuntosPPT } from '../../core/galibos/reglas';
import {
  activarKh,
  anadirHorquillaKh,
  escribirDato,
  escribirLimiteKh,
  escribirValorKh,
  quitarHorquillaKh,
  quitarKh,
  quitarReglas,
  usarDatosDe,
  usarDatosPropios,
} from '../../core/galibos/edicionReglas';
import type { ColeccionGalibos, IdDato, Galibo } from '../../core/galibos/modelo';
import type { Problema } from '../../core/galibos/validacion';
import { el, vaciar } from '../dom';
import { separadorDecimal, t } from '../i18n/i18n';
import { simboloMath } from '../parametrosVia/simbolo';

type Cambio = (c: ColeccionGalibos, i: number) => ColeccionGalibos;

/** Lo que el panel necesita del editor que lo contiene. */
export interface AccionesReglas {
  /** Aplica una edición a la colección y dice si se hizo; si no es válida, ya ha avisado y todo queda como estaba. */
  aplicar(cambio: Cambio): boolean;
  avisar(texto: string): void;
  /** Vuelve a pintar el panel con lo que hay (por ejemplo, tras escribir algo que no vale). */
  repintar(): void;
}

/** Ancho de la columna de s0, que puede llevar una fórmula; las demás se reparten el resto. */
const ANCHO_S0 = 120;

const numero = (valor: number) => numeroCompleto(valor, separadorDecimal());

/** El mensaje de una fórmula que no se lee, en el idioma actual. */
function textoErrorFormula(e: ErrorFormula): string {
  const parametros: Record<string, string> = {};
  if ('detalle' in e) parametros.detalle = e.detalle;
  if ('permitidas' in e) parametros.permitidas = e.permitidas.join(', ');
  if ('candidatas' in e) parametros.candidatas = e.candidatas.join(', ');
  if ('esperados' in e) parametros.esperados = e.esperados;
  return t(`formulas.${e.codigo}`, parametros);
}

export class PanelReglas {
  readonly elemento = el('section', { class: 'reglas', 'aria-label': t('reglas.titulo') });
  private readonly origen = el('select', { id: 'origen-datos', class: 'selector-origen', 'aria-label': t('reglas.origen') });
  private readonly cuerpo = el('div', { class: 'cuerpo-reglas' });
  private coleccion!: ColeccionGalibos;
  private indice = 0;
  private problemas: readonly Problema[] = [];

  constructor(private readonly acciones: AccionesReglas) {
    this.elemento.append(
      el('h2', {}, t('reglas.titulo')),
      el('div', { class: 'fila-barra' }, el('label', { for: 'origen-datos' }, t('reglas.origen')), this.origen),
      this.cuerpo,
    );
    this.elemento.addEventListener('change', (ev) => this.alCambiar(ev.target as HTMLElement));
    this.elemento.addEventListener('click', (ev) => this.alPulsar(ev.target as HTMLElement));
  }

  private get galibo(): Galibo {
    return this.coleccion.galibos[this.indice]!;
  }

  /** Pinta las reglas del gálibo `i`, con los problemas de la colección para marcar las celdas que no valen. */
  pintar(c: ColeccionGalibos, i: number, problemas: readonly Problema[]): void {
    this.coleccion = c;
    this.indice = i;
    this.problemas = problemas.filter((p) => p.donde.galibo === i);
    this.pintarOrigen();
    vaciar(this.cuerpo);
    const reglas = this.galibo.reglas;
    if (!reglas) return;
    const kh = this.contenidoKh();
    this.cuerpo.append(...this.contenidoDatos(), ...(kh ? [kh] : []));
  }

  // --- Origen de los datos ---

  /** El valor del desplegable del origen de los datos: ninguno, propios o `ref:<gálibo>`. */
  private origenActual(): string {
    const datos = this.galibo.reglas?.datos;
    if (!datos) return 'ninguno';
    return esReferencia(datos) ? `ref:${datos.mismos_datos_que}` : 'propios';
  }

  private pintarOrigen(): void {
    vaciar(this.origen);
    const otros = this.coleccion.galibos.filter((_, k) => k !== this.indice);
    const opciones = [
      { valor: 'ninguno', texto: t('reglas.sinReglas') },
      { valor: 'propios', texto: t('reglas.propios') },
      ...otros.map((g) => ({ valor: `ref:${g.nombre}`, texto: t('reglas.mismosQue', { galibo: g.nombre }) })),
    ];
    const actual = this.origenActual();
    if (!opciones.some((o) => o.valor === actual)) opciones.push({ valor: actual, texto: t('reglas.galiboInexistente', { galibo: actual.slice('ref:'.length) }) });
    for (const o of opciones) {
      const opcion = el('option', {}, o.texto);
      opcion.value = o.valor;
      this.origen.append(opcion);
    }
    this.origen.value = actual;
  }

  // --- Datos básicos ---

  /** El problema de un dato en este gálibo, si lo hay. */
  private problemaDeDato(id: IdDato): Problema | undefined {
    return this.problemas.find((p) => p.donde.dato === id);
  }

  private contenidoDatos(): HTMLElement[] {
    const reglas = this.galibo.reglas!;
    const resuelto = resolverDatos(this.coleccion, this.indice);
    if (!resuelto?.ok) {
      const galibo = resuelto && !resuelto.ok ? resuelto.galibo : '';
      return [el('p', { class: 'ayuda ayuda-error' }, t('reglas.referenciaRota', { galibo }))];
    }
    const propios = !esReferencia(reglas.datos);
    const unidad = (u: 'm' | 'deg' | null) => (u === null ? '' : t(`reglas.unidades.${u}`));
    const cabecera = CATALOGO_DATOS.map((d) => el('th', {}, simboloMath(d.simbolo.base, d.simbolo.subindice, d.id), el('div', { class: 'unidad-dato' }, unidad(d.unidad))));
    const celdas = CATALOGO_DATOS.map(({ id }) => {
      const valor = resuelto.datos[id];
      const problema = this.problemaDeDato(id);
      return el('td', { class: `valor${problema ? ' invalida' : ''}${propios ? '' : ' de-referencia'}`, title: problema ? t(`problemasGalibos.${problema.codigo}`) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 6, value: typeof valor === 'string' ? textoDeFormula(valor) : numero(valor), readonly: !propios,
          'data-accion': 'dato', 'data-dato': id, 'data-foco': `r:dato:${id}`, 'aria-label': t('reglas.valorDe', { dato: id }),
        }));
    });
    const tabla = el('table', { class: 'tabla-parametros tabla-datos', 'aria-label': t('reglas.tablaDatos') },
      el('colgroup', {}, ...CATALOGO_DATOS.map(({ id }) => el('col', id === 's0' ? { style: `width: ${ANCHO_S0}px` } : {}))),
      el('thead', {}, el('tr', {}, ...cabecera)),
      el('tbody', {}, el('tr', {}, ...celdas)));
    const contenido: HTMLElement[] = [el('div', { class: 'marco-tabla marco-datos' }, tabla)];
    if (esReferencia(reglas.datos)) contenido.push(el('p', { class: 'ayuda' }, t('reglas.referenciaSolo', { galibo: reglas.datos.mismos_datos_que })));
    return contenido;
  }

  // --- Tabla de k_h ---

  /** Dónde tienen que caer los límites de la tabla de k_h, entre sus extremos fijos: `0,4 < hCR < 4,35 m`. */
  private textoDominio(): string {
    const dominio = dominioKh(this.galibo);
    return dominio ? `${numero(dominio.min)} < ${VARIABLE_ALTURA} < ${numero(dominio.max)} m` : '';
  }

  /**
   * La casilla para tener tabla de k_h y, si la hay, la tabla con sus botones. Solo los gálibos de partes altas la
   * tienen: en los demás no se enseña (salvo que ya la tuviera, para poder quitarla).
   */
  private contenidoKh(): HTMLElement | null {
    const kh = this.galibo.reglas!.kh;
    if (!kh && !tienePuntosPPT(this.galibo.tipo)) return null;
    const casilla = el('input', { type: 'checkbox', id: 'usa-kh', 'data-accion': 'usa-kh', 'data-foco': 'r:usa-kh' });
    casilla.checked = kh !== undefined;
    const bloque = el('div', { class: 'bloque-kh' }, el('label', { class: 'activar-kh' }, casilla, ' ', t('reglas.kh.activar'), ' ', simboloMath('k', 'h', 'k_h')));
    if (kh) bloque.append(this.botonesKh(), this.tablaKh());
    return bloque;
  }

  private botonesKh(): HTMLElement {
    const kh = this.galibo.reglas!.kh!;
    return el('div', { class: 'botones-puntos' },
      el('button', { type: 'button', class: 'boton-icono', 'data-accion': 'anadir-horquilla', title: t('reglas.kh.anadir'), 'aria-label': t('reglas.kh.anadir') }, '+'),
      el('button', { type: 'button', class: 'boton-icono', 'data-accion': 'quitar-horquilla', disabled: kh.limites.length <= 1, title: t('reglas.kh.quitar'), 'aria-label': t('reglas.kh.quitar') }, '−'));
  }

  /** Una tabla con una fila por horquilla, de la más alta a la más baja, como en la norma. */
  private tablaKh(): HTMLElement {
    const kh = this.galibo.reglas!.kh!;
    const n = kh.limites.length;
    const alturaCR = () => simboloMath('h', 'CR', VARIABLE_ALTURA);
    // Los extremos de la tabla no se cambian: 0,4 m por abajo y la cota del PT, que sale de los puntos del gálibo, por arriba.
    const dominio = dominioKh(this.galibo);
    const minimo = numero(dominio?.min ?? ALTURA_DE_SEPARACION);
    const maximo = dominio ? numero(dominio.max) : '—';
    const limite = (k: number) => {
      const problema = this.problemas.find((p) => p.donde.limite === k);
      return el('span', { class: `limite-kh${problema ? ' invalida' : ''}`, title: problema ? t(`problemasGalibos.${problema.codigo}`, { rango: this.textoDominio() }) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 5, value: numero(kh.limites[k]!), 'data-accion': 'limite-kh', 'data-k': k, 'data-foco': `r:limite:${k}`,
          'aria-label': t('reglas.kh.limite', { n: k + 1 }),
        }));
    };
    const condicion = (j: number): (Node | string)[] => {
      if (j === n) return [limite(n - 1), ' ≤ ', alturaCR(), ` ≤ ${maximo}`];
      if (j === 0) return [`${minimo} ≤ `, alturaCR(), ` < ${numero(kh.limites[0]!)}`];
      return [limite(j - 1), ' ≤ ', alturaCR(), ` < ${numero(kh.limites[j]!)}`];
    };
    const filas = Array.from({ length: n + 1 }, (_, orden) => {
      const j = n - orden;
      const valor = kh.valores[j]!;
      const problema = this.problemas.find((p) => p.donde.horquilla === j);
      return el('tr', {},
        el('td', { class: 'condicion-kh' }, ...condicion(j)),
        el('td', { class: `valor${problema ? ' invalida' : ''}`, title: problema ? t(`problemasGalibos.${problema.codigo}`) : undefined },
          el('input', {
            type: 'text', size: 16, value: typeof valor === 'string' ? textoDeFormula(valor) : numero(valor), 'data-accion': 'valor-kh', 'data-k': j, 'data-foco': `r:valor:${j}`,
            'aria-label': t('reglas.kh.valorHorquilla', { n: j + 1 }),
          })));
    });
    return el('div', { class: 'marco-tabla marco-kh' },
      el('table', { class: 'tabla-parametros tabla-kh' },
        el('colgroup', {}, el('col', { style: 'width: 190px' }), el('col', {})),
        el('thead', {}, el('tr', {}, el('th', {}, t('reglas.kh.altura'), ' ', alturaCR()), el('th', {}, simboloMath('k', 'h', 'k_h')))),
        el('tbody', {}, ...filas)));
  }

  // --- Eventos ---

  private alCambiar(destino: HTMLElement): void {
    if (destino === this.origen) return this.alElegirOrigen(this.origen.value);
    if (!(destino instanceof HTMLInputElement)) return;
    const { accion } = destino.dataset;
    if (accion === 'usa-kh') {
      this.acciones.aplicar((c, i) => (destino.checked ? activarKh(c, i) : quitarKh(c, i)));
    } else if (accion === 'dato') this.alEscribirDato(destino, destino.dataset.dato as IdDato);
    else if (accion === 'limite-kh') this.alEscribirLimite(destino, Number(destino.dataset.k));
    else if (accion === 'valor-kh') this.alEscribirValorKh(destino, Number(destino.dataset.k));
  }

  private alElegirOrigen(valor: string): void {
    if (valor === 'ninguno') this.acciones.aplicar((c, i) => quitarReglas(c, i));
    else if (valor === 'propios') this.acciones.aplicar((c, i) => usarDatosPropios(c, i));
    else if (valor.startsWith('ref:')) this.acciones.aplicar((c, i) => usarDatosDe(c, i, valor.slice('ref:'.length)));
  }

  /** Lo escrito en un campo que no vale: avisa y vuelve a pintar el panel, con lo que había. */
  private noVale(texto: string): void {
    this.acciones.avisar(texto);
    this.acciones.repintar();
  }

  /** Un número escrito en un campo, o `null` si no lo es (y ya se ha avisado). */
  private leerNumeroDe(campo: HTMLInputElement): number | null {
    const leido = leerNumero(campo.value);
    if (leido === null || leido === 'invalido') {
      this.noVale(t(leido === null ? 'valores.vacio' : 'valores.noEsNumero'));
      return null;
    }
    return leido;
  }

  /** Un número o una fórmula en las variables dadas, escrita en un campo, o `null` si no vale (y ya se ha avisado). */
  private leerValorDe(campo: HTMLInputElement, variables: readonly string[]): number | string | null {
    const leido = leerValor(campo.value, variables);
    if (!leido.ok) {
      this.noVale(textoErrorFormula(leido.error));
      return null;
    }
    if (leido.valor === null) {
      this.noVale(t('valores.vacio'));
      return null;
    }
    return leido.valor;
  }

  private alEscribirDato(campo: HTMLInputElement, id: IdDato): void {
    const valor = id === 's0' ? this.leerValorDe(campo, [VARIABLE_KH]) : this.leerNumeroDe(campo);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirDato(c, i, id, valor));
  }

  private alEscribirLimite(campo: HTMLInputElement, k: number): void {
    const valor = this.leerNumeroDe(campo);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirLimiteKh(c, i, k, valor));
  }

  private alEscribirValorKh(campo: HTMLInputElement, k: number): void {
    const valor = this.leerValorDe(campo, [VARIABLE_ALTURA]);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirValorKh(c, i, k, valor));
  }

  private alPulsar(destino: HTMLElement): void {
    const accion = destino.closest<HTMLButtonElement>('button[data-accion]')?.dataset.accion;
    if (accion === 'anadir-horquilla') this.acciones.aplicar((c, i) => anadirHorquillaKh(c, i));
    else if (accion === 'quitar-horquilla') this.acciones.aplicar((c, i) => quitarHorquillaKh(c, i));
  }
}
