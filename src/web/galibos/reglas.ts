// Panel de las reglas asociadas a un gálibo, debajo de su dibujo y su tabla de puntos (SPEC.md, sección 6): de dónde
// salen sus datos básicos (propios o una referencia a otro gálibo, que se elige en un segundo desplegable), la tabla
// de esos datos, la tabla de k_h con sus horquillas de altura, que solo se ve si algún valor lleva kh, y la tabla de
// salientes laterales con sus horquillas de radio y la nota del saliente por sobreancho de vía. No sabe de ficheros ni de historial: cada gesto llama a una edición del
// núcleo a través de `AccionesReglas`, y el editor repinta el panel con la colección nueva.
import { type ErrorFormula, leerValor, textoDeFormula } from '../../core/formula';
import { leerNumero, numeroCompleto } from '../../core/formato';
import { dominioAlturasSalientes, dominioKh, resolverDatos, resolverSalientes, resolverVerticales } from '../../core/galibos/cinematica';
import { CATALOGO_DATOS, esDatoOpcional, esReferencia, VARIABLE_ALTURA, VARIABLE_KH } from '../../core/galibos/datosBasicos';
import { ALTURA_DE_SEPARACION } from '../../core/galibos/rangos';
import {
  activarHorquillasAltura,
  anadirFilaSalientes,
  anadirHorquillaAltura,
  desactivarHorquillasAltura,
  escribirLimiteAltura,
  escribirLimiteSaliente,
  escribirSaliente,
  galibosConSalientesReferibles,
  quitarFilaSalientes,
  quitarHorquillaAltura,
  usarSalientesDe,
  usarSalientesPropios,
} from '../../core/galibos/edicionSalientes';
import {
  anadirHorquillaKh,
  escribirDato,
  escribirLimiteKh,
  escribirValorKh,
  galibosReferibles,
  quitarHorquillaKh,
  usarDatosDe,
  usarDatosPropios,
} from '../../core/galibos/edicionReglas';
import { CURVAS, type ColeccionGalibos, type Curva, type IdDato, type Galibo, type SalienteVertical, type SalientesPropios, type TablaSalientes, type TablaVerticales } from '../../core/galibos/modelo';
import { esReferenciaSalientes, tablasDeRadios, tieneHorquillasAltura, VARIABLE_RADIO, VARIABLES_SALIENTES } from '../../core/galibos/salientes';
import { esReferenciaVerticales, salientesVerticalesDe, tieneSalientesVerticales, VARIABLES_VERTICALES } from '../../core/galibos/salientesVerticales';
import { escribirSalienteVertical, galibosConVerticalesReferibles, usarVerticalesDe, usarVerticalesPropios } from '../../core/galibos/edicionVerticales';
import type { Problema } from '../../core/galibos/validacion';
import { MenuContextual } from '../componentes/menuContextual';
import { el, vaciar } from '../dom';
import { separadorDecimal, t } from '../i18n/i18n';
import { formulaSobreancho, simboloMath } from '../parametrosVia/simbolo';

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

/** La horquilla de altura de un campo de la tabla de salientes, si la tabla las tiene. */
const bandaDe = (campo: HTMLElement): number | undefined => (campo.dataset.banda === undefined ? undefined : Number(campo.dataset.banda));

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
  /** El gálibo al que se refiere, si los datos son una referencia. */
  private readonly referido = el('select', { id: 'galibo-referido', class: 'selector-origen', 'aria-label': t('reglas.galiboReferido') });
  /** Lo mismo para la tabla de salientes, que tiene su propio origen: propia o referencia a la de otro gálibo. */
  private readonly origenSalientes = el('select', { id: 'origen-salientes', class: 'selector-origen', 'aria-label': t('reglas.salientes.origen') });
  private readonly referidoSalientes = el('select', { id: 'galibo-referido-salientes', class: 'selector-origen', 'aria-label': t('reglas.galiboReferido') });
  /** El interruptor de las horquillas de altura (h_CR) de los salientes laterales: la mayoría de los gálibos no las tiene. */
  private readonly interruptorAlturas = el('input', { type: 'checkbox', role: 'switch', id: 'alturas-salientes' });
  /** Y para las fórmulas de los salientes verticales. */
  private readonly origenVerticales = el('select', { id: 'origen-verticales', class: 'selector-origen', 'aria-label': t('reglas.verticales.origen') });
  private readonly referidoVerticales = el('select', { id: 'galibo-referido-verticales', class: 'selector-origen', 'aria-label': t('reglas.galiboReferido') });
  private readonly cuerpo = el('div', { class: 'cuerpo-reglas' });
  private readonly menu = new MenuContextual();
  private coleccion!: ColeccionGalibos;
  private indice = 0;
  private problemas: readonly Problema[] = [];

  constructor(private readonly acciones: AccionesReglas) {
    this.elemento.append(
      el('h2', {}, t('reglas.titulo')),
      el('div', { class: 'fila-barra' }, el('label', { for: 'origen-datos' }, t('reglas.origen')), this.origen, this.referido),
      this.cuerpo,
    );
    this.elemento.addEventListener('change', (ev) => this.alCambiar(ev.target as HTMLElement));
    this.elemento.addEventListener('contextmenu', (ev) => this.alMenuContextual(ev));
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
    this.pintarOrigenSalientes();
    this.pintarOrigenVerticales();
    vaciar(this.cuerpo);
    const kh = this.contenidoKh();
    this.cuerpo.append(...this.contenidoDatos(), ...(kh ? [kh] : []), ...this.contenidoSalientes(), ...this.contenidoVerticales());
  }

  // --- Origen de los datos ---

  /**
   * Los dos desplegables del origen de los datos: «Valores propios» o «Referencia a» y, en este caso, el gálibo. Solo se
   * puede hacer referencia a un gálibo con datos propios, y a ninguno si algún otro se refiere a este (`galibosReferibles`).
   */
  private pintarOrigen(): void {
    const datos = this.galibo.reglas.datos;
    this.pintarSelectores({
      origen: this.origen, referido: this.referido, propios: t('reglas.propios'), sinReferibles: t('reglas.sinReferibles'), referenciaNoValida: 'reglas.referenciaNoValida',
      referencia: esReferencia(datos) ? datos.mismos_datos_que : null, referibles: galibosReferibles(this.coleccion, this.indice),
    });
  }

  /** Lo mismo para la tabla de salientes, con sus propios gálibos referibles. */
  private pintarOrigenSalientes(): void {
    const salientes = this.galibo.reglas.salientes;
    this.pintarSelectores({
      origen: this.origenSalientes, referido: this.referidoSalientes, propios: t('reglas.salientes.propios'), sinReferibles: t('reglas.salientes.sinReferibles'),
      referenciaNoValida: 'reglas.salientes.referenciaNoValida', referencia: esReferenciaSalientes(salientes) ? salientes.mismos_salientes_que : null,
      referibles: galibosConSalientesReferibles(this.coleccion, this.indice),
    });
  }

  /** Lo mismo para las fórmulas de los salientes verticales, si el tipo de gálibo los tiene. */
  private pintarOrigenVerticales(): void {
    const verticales = this.galibo.reglas.salientes_verticales;
    this.pintarSelectores({
      origen: this.origenVerticales, referido: this.referidoVerticales, propios: t('reglas.propios'), sinReferibles: t('reglas.verticales.sinReferibles'),
      referenciaNoValida: 'reglas.verticales.referenciaNoValida', referencia: verticales && esReferenciaVerticales(verticales) ? verticales.mismos_salientes_verticales_que : null,
      referibles: galibosConVerticalesReferibles(this.coleccion, this.indice),
    });
  }

  /** Rellena una pareja de desplegables de origen: «propios» o «Referencia a» y, en este caso, el gálibo (los `referibles`, y el actual si ya no lo es). */
  private pintarSelectores(o: { origen: HTMLSelectElement; referido: HTMLSelectElement; propios: string; sinReferibles: string; referenciaNoValida: string; referencia: string | null; referibles: string[] }): void {
    const referencia = o.referencia !== null;
    vaciar(o.origen);
    const propios = el('option', {}, o.propios);
    propios.value = 'propios';
    const aReferencia = el('option', {}, t('reglas.referencia'));
    aReferencia.value = 'referencia';
    aReferencia.disabled = !referencia && o.referibles.length === 0;
    o.origen.append(propios, aReferencia);
    o.origen.value = referencia ? 'referencia' : 'propios';
    o.origen.title = aReferencia.disabled ? o.sinReferibles : '';
    vaciar(o.referido);
    o.referido.hidden = !referencia;
    if (o.referencia === null) return;
    const nombres = o.referibles.includes(o.referencia) ? o.referibles : [...o.referibles, o.referencia];
    for (const nombre of nombres) {
      const opcion = el('option', {}, o.referibles.includes(nombre) ? nombre : t(o.referenciaNoValida, { galibo: nombre }));
      opcion.value = nombre;
      o.referido.append(opcion);
    }
    o.referido.value = o.referencia;
  }

  // --- Datos básicos ---

  /** El problema de un dato en este gálibo, si lo hay. */
  private problemaDeDato(id: IdDato): Problema | undefined {
    return this.problemas.find((p) => p.donde.dato === id);
  }

  private contenidoDatos(): HTMLElement[] {
    const reglas = this.galibo.reglas;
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
          type: 'text', inputmode: 'decimal', size: 6, value: typeof valor === 'string' ? textoDeFormula(valor) : valor === undefined ? '' : numero(valor), readonly: !propios,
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
    const dominio = dominioAlturasSalientes(this.galibo);
    return dominio ? `${numero(dominio.min)} < ${VARIABLE_ALTURA} < ${numero(dominio.max)} m` : '';
  }

  /**
   * La tabla de k_h con sus botones, si el gálibo la tiene: la tiene si y solo si el s0 de sus datos lleva kh, y la
   * crea o quita el núcleo al escribir s0, así que no hay casilla.
   */
  private contenidoKh(): HTMLElement | null {
    if (!this.galibo.reglas.kh) return null;
    return el('div', { class: 'bloque-kh' }, this.tablaKh());
  }

  /** Una tabla con una fila por horquilla, de la más alta a la más baja, como en la norma. */
  private tablaKh(): HTMLElement {
    const kh = this.galibo.reglas.kh!;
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

  // --- Tabla de salientes ---

  /**
   * El bloque de los salientes laterales: su título con el origen de la tabla (propia o referencia, como los datos
   * básicos) y, debajo, la tabla con sus botones y a su derecha la nota del saliente por sobreancho de vía, cuya fórmula es fija.
   */
  private contenidoSalientes(): HTMLElement[] {
    const interruptor = el('label', { class: 'interruptor', for: 'alturas-salientes' }, this.interruptorAlturas, el('span', { class: 'pista' }), el('span', {}, t('reglas.salientes.alturas'), ' ', simboloMath('h', 'CR', VARIABLE_ALTURA)));
    const cabecera = el('div', { class: 'fila-barra' }, el('label', { for: 'origen-salientes' }, t('reglas.salientes.titulo')), this.origenSalientes, this.referidoSalientes, interruptor);
    const resuelta = resolverSalientes(this.coleccion, this.indice);
    if (!resuelta.ok) {
      this.interruptorAlturas.checked = false;
      this.interruptorAlturas.disabled = true;
      return [cabecera, el('p', { class: 'ayuda ayuda-error' }, t('reglas.salientes.referenciaRota', { galibo: resuelta.galibo }))];
    }
    const propia = !esReferenciaSalientes(this.galibo.reglas.salientes);
    this.interruptorAlturas.checked = tieneHorquillasAltura(resuelta.tabla);
    this.interruptorAlturas.disabled = !propia;
    const nota = el('p', { class: 'nota-salientes' }, t('reglas.salientes.sobreancho'), formulaSobreancho());
    const contenido = el('div', { class: 'bloque-salientes' }, el('div', { class: 'contenedor-salientes' }, this.tablaSalientes(resuelta.tabla, propia)), nota);
    const salientes = this.galibo.reglas.salientes;
    return [cabecera, contenido, ...(esReferenciaSalientes(salientes) ? [el('p', { class: 'ayuda' }, t('reglas.salientes.referenciaSolo', { galibo: salientes.mismos_salientes_que }))] : [])];
  }

  /**
   * Una fila por horquilla de radio, de la de mayor radio (hasta infinito) a la de menor, como en la norma: `∞ ≥ R ≥ 250`,
   * `250 > R ≥ 150`. El límite se edita en la fila en que es el inferior, y el extremo de abajo es el R_min de los datos básicos.
   * Con horquillas de altura, una columna más a la izquierda (`1,17 < h_CR ≤ 4,63`, una celda por horquilla, de la de mayor altura a la
   * de menor, como la tabla 51 de la norma) y, dentro de cada una, sus filas de radio; el límite de altura se edita en la celda de la
   * horquilla de la que es el inferior.
   */
  private tablaSalientes(salientes: SalientesPropios, propia: boolean): HTMLElement {
    const porAltura = tieneHorquillasAltura(salientes);
    const tablas = tablasDeRadios(salientes);
    const radio = () => simboloMath('R', '', VARIABLE_RADIO);
    const alturaCR = () => simboloMath('h', 'CR', VARIABLE_ALTURA);
    const datos = resolverDatos(this.coleccion, this.indice);
    const minimo = datos.ok ? numero(datos.datos.Rmin) : '—';
    const dominio = dominioAlturasSalientes(this.galibo);
    const enBanda = (p: Problema, banda: number | undefined) => p.donde.banda === banda;
    const campoLimite = (valor: number, accion: string, k: number, banda: number | undefined, problema: Problema | undefined, etiqueta: string) =>
      el('span', { class: `limite-kh${problema ? ' invalida' : ''}${propia ? '' : ' de-referencia'}`, title: problema ? t(`problemasGalibos.${problema.codigo}`, { rango: this.textoDominio() }) : undefined },
        el('input', {
          type: 'text', inputmode: 'decimal', size: 5, value: numero(valor), readonly: !propia, 'data-accion': accion, 'data-k': k, ...(banda === undefined ? {} : { 'data-banda': banda }),
          'data-foco': `r:${accion}:${banda ?? ''}:${k}`, 'aria-label': etiqueta,
        }));
    const limiteRadio = (tabla: TablaSalientes, banda: number | undefined, k: number) =>
      campoLimite(tabla.limites[k]!, 'limite-saliente', k, banda, this.problemas.find((p) => p.donde.limiteRadio === k && enBanda(p, banda)), t('reglas.salientes.limite', { n: k + 1 }));
    const celda = (tabla: TablaSalientes, banda: number | undefined, j: number, curva: Curva) => {
      const valor = tabla.filas[j]![curva];
      const problema = this.problemas.find((p) => p.donde.saliente?.fila === j && p.donde.saliente.curva === curva && enBanda(p, banda));
      return el('td', { class: `valor${problema ? ' invalida' : ''}${propia ? '' : ' de-referencia'}`, title: problema ? t(`problemasGalibos.${problema.codigo}`) : undefined },
        el('input', {
          type: 'text', size: 16, value: typeof valor === 'string' ? textoDeFormula(valor) : numero(valor), readonly: !propia, 'data-accion': 'saliente', 'data-fila': j, 'data-curva': curva,
          ...(banda === undefined ? {} : { 'data-banda': banda }), 'data-foco': `r:saliente:${banda ?? ''}:${j}:${curva}`,
          'aria-label': t('reglas.salientes.valorCelda', { curva: t(`reglas.salientes.${curva}`), n: j + 1 }),
        }));
    };
    const condicionRadio = (tabla: TablaSalientes, banda: number | undefined, j: number): (Node | string)[] => {
      const n = tabla.limites.length;
      const arriba = j === n ? '∞ ≥ ' : `${numero(tabla.limites[j]!)} > `;
      return [arriba, radio(), ' ≥ ', j === 0 ? minimo : limiteRadio(tabla, banda, j - 1)];
    };
    /** La condición de una horquilla de altura: `límite < h_CR ≤ límite` (el límite pertenece a la de abajo); los extremos de abajo y de arriba son los del dominio. */
    const condicionAltura = (b: number): (Node | string)[] => {
      const limites = (salientes as { limites_hcr: number[] }).limites_hcr;
      const n = limites.length;
      const arriba = b === n ? (dominio ? numero(dominio.max) : '—') : numero(limites[b]!);
      if (b === 0) return [`${dominio ? numero(dominio.min) : '—'} ≤ `, alturaCR(), ` ≤ ${arriba}`];
      return [campoLimite(limites[b - 1]!, 'limite-altura', b - 1, undefined, this.problemas.find((p) => p.donde.limiteAltura === b - 1), t('reglas.salientes.limiteAltura', { n: b })), ' < ', alturaCR(), ` ≤ ${arriba}`];
    };
    const cuerpo: HTMLElement[] = [];
    [...tablas.keys()].reverse().forEach((b) => {
      const tabla = tablas[b]!;
      const banda = porAltura ? b : undefined;
      const n = tabla.limites.length;
      for (let orden = 0; orden <= n; orden++) {
        const j = n - orden;
        const fila = el('tr', { ...(banda === undefined ? {} : { 'data-banda': banda }) },
          ...(porAltura && orden === 0 ? [el('td', { class: 'condicion-kh condicion-altura', rowspan: n + 1 }, ...condicionAltura(b))] : []),
          el('td', { class: 'condicion-kh' }, ...condicionRadio(tabla, banda, j)),
          ...CURVAS.map((curva) => celda(tabla, banda, j, curva)));
        cuerpo.push(fila);
      }
    });
    const simbolo = (curva: Curva) => (curva === 'interior' ? simboloMath('S', 'R,i', 'S_R,i') : simboloMath('S', 'R,a', 'S_R,a'));
    return el('div', { class: 'marco-tabla marco-salientes' },
      el('table', { class: 'tabla-parametros tabla-salientes', 'aria-label': t('reglas.salientes.tabla') },
        el('colgroup', {}, ...(porAltura ? [el('col', { style: 'width: 200px' })] : []), el('col', { style: `width: ${porAltura ? 150 : 130}px` }), el('col', {}), el('col', {})),
        el('thead', {}, el('tr', {}, ...(porAltura ? [el('th', {}, t('reglas.kh.altura'), ' ', alturaCR())] : []), el('th', {}, t('reglas.salientes.radio'), ' ', radio()), ...CURVAS.map((curva) => el('th', {}, t(`reglas.salientes.${curva}`), ' ', simbolo(curva))))),
        el('tbody', {}, ...cuerpo)));
  }

  // --- Salientes verticales ---

  /**
   * El bloque de los salientes verticales, solo en los tipos que los tienen: su título con el origen de las fórmulas (propias o
   * referencia) y una tabla con una columna por saliente del tipo (hacia abajo, S_v,u, y hacia arriba, S_v,o) y una fila con su fórmula.
   */
  private contenidoVerticales(): HTMLElement[] {
    if (!tieneSalientesVerticales(this.galibo.tipo)) return [];
    const cabecera = el('div', { class: 'fila-barra' }, el('label', { for: 'origen-verticales' }, t('reglas.verticales.titulo')), this.origenVerticales, this.referidoVerticales);
    const resuelta = resolverVerticales(this.coleccion, this.indice);
    if (!resuelta.ok) return [cabecera, el('p', { class: 'ayuda ayuda-error' }, t('reglas.verticales.referenciaRota', { galibo: resuelta.galibo }))];
    const verticales = this.galibo.reglas.salientes_verticales;
    const referido = verticales && esReferenciaVerticales(verticales) ? verticales.mismos_salientes_verticales_que : null;
    return [
      cabecera,
      el('div', { class: 'bloque-verticales' }, this.tablaVerticales(resuelta.tabla, referido === null)),
      el('p', { class: 'ayuda' }, referido === null ? t('reglas.verticales.ayuda') : t('reglas.verticales.referenciaSolo', { galibo: referido })),
    ];
  }

  private tablaVerticales(tabla: TablaVerticales, propias: boolean): HTMLElement {
    const salientes = salientesVerticalesDe(this.galibo.tipo);
    const simbolo = (cual: SalienteVertical) => (cual === 'inferior' ? simboloMath('S', 'v,u', 'S_v,u') : simboloMath('S', 'v,o', 'S_v,o'));
    const celda = (cual: SalienteVertical) => {
      const valor = tabla[cual];
      const problema = this.problemas.find((p) => p.donde.vertical === cual);
      return el('td', { class: `valor${problema ? ' invalida' : ''}${propias ? '' : ' de-referencia'}`, title: problema ? t(`problemasGalibos.${problema.codigo}`) : undefined },
        el('input', {
          type: 'text', size: 24, value: valor === undefined ? '' : typeof valor === 'string' ? textoDeFormula(valor) : numero(valor), readonly: !propias,
          'data-accion': 'vertical', 'data-vertical': cual, 'data-foco': `r:vertical:${cual}`, 'aria-label': t('reglas.verticales.valorDe', { saliente: t(`reglas.verticales.${cual}`) }),
        }));
    };
    return el('div', { class: 'marco-tabla marco-verticales' },
      el('table', { class: 'tabla-parametros tabla-verticales', 'aria-label': t('reglas.verticales.tabla') },
        el('colgroup', {}, ...salientes.map(() => el('col', { style: 'width: 280px' }))),
        el('thead', {}, el('tr', {}, ...salientes.map((cual) => el('th', {}, t(`reglas.verticales.${cual}`), ' ', simbolo(cual))))),
        el('tbody', {}, el('tr', {}, ...salientes.map(celda)))));
  }

  // --- Eventos ---

  private alCambiar(destino: HTMLElement): void {
    if (destino === this.origen) return this.alElegirOrigen(this.origen.value);
    if (destino === this.origenVerticales) return this.alElegirOrigenVerticales(this.origenVerticales.value);
    if (destino === this.referidoVerticales) {
      const nombre = this.referidoVerticales.value;
      this.acciones.aplicar((c, i) => usarVerticalesDe(c, i, nombre));
      return;
    }
    if (destino === this.origenSalientes) return this.alElegirOrigenSalientes(this.origenSalientes.value);
    if (destino === this.interruptorAlturas) {
      const activar = this.interruptorAlturas.checked;
      this.acciones.aplicar((c, i) => (activar ? activarHorquillasAltura(c, i) : desactivarHorquillasAltura(c, i)));
      return;
    }
    if (destino === this.referidoSalientes) {
      const nombre = this.referidoSalientes.value;
      this.acciones.aplicar((c, i) => usarSalientesDe(c, i, nombre));
      return;
    }
    if (destino === this.referido) {
      const nombre = this.referido.value;
      this.acciones.aplicar((c, i) => usarDatosDe(c, i, nombre));
      return;
    }
    if (!(destino instanceof HTMLInputElement)) return;
    const { accion } = destino.dataset;
    if (accion === 'dato') this.alEscribirDato(destino, destino.dataset.dato as IdDato);
    else if (accion === 'limite-kh') this.alEscribirLimite(destino, Number(destino.dataset.k));
    else if (accion === 'valor-kh') this.alEscribirValorKh(destino, Number(destino.dataset.k));
    else if (accion === 'limite-saliente') this.alEscribirLimiteSaliente(destino, Number(destino.dataset.k), bandaDe(destino));
    else if (accion === 'limite-altura') this.alEscribirLimiteAltura(destino, Number(destino.dataset.k));
    else if (accion === 'vertical') this.alEscribirVertical(destino, destino.dataset.vertical as SalienteVertical);
    else if (accion === 'saliente') this.alEscribirSaliente(destino, Number(destino.dataset.fila), destino.dataset.curva as Curva, bandaDe(destino));
  }

  /** «Valores propios», o «Referencia a», que empieza por el primer gálibo al que se puede hacer referencia. */
  private alElegirOrigen(valor: string): void {
    if (valor === 'propios') this.acciones.aplicar((c, i) => usarDatosPropios(c, i));
    else if (valor === 'referencia') {
      const primero = galibosReferibles(this.coleccion, this.indice)[0];
      if (primero !== undefined) this.acciones.aplicar((c, i) => usarDatosDe(c, i, primero));
    }
  }

  /** «Valores propios», o «Referencia a», que empieza por el primer gálibo al que se puede hacer referencia. */
  private alElegirOrigenVerticales(valor: string): void {
    if (valor === 'propios') this.acciones.aplicar((c, i) => usarVerticalesPropios(c, i));
    else if (valor === 'referencia') {
      const primero = galibosConVerticalesReferibles(this.coleccion, this.indice)[0];
      if (primero !== undefined) this.acciones.aplicar((c, i) => usarVerticalesDe(c, i, primero));
    }
  }

  /** «Valores propios», o «Referencia a», que empieza por el primer gálibo al que se puede hacer referencia. */
  private alElegirOrigenSalientes(valor: string): void {
    if (valor === 'propios') this.acciones.aplicar((c, i) => usarSalientesPropios(c, i));
    else if (valor === 'referencia') {
      const primero = galibosConSalientesReferibles(this.coleccion, this.indice)[0];
      if (primero !== undefined) this.acciones.aplicar((c, i) => usarSalientesDe(c, i, primero));
    }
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
    if (campo.value.trim() === '' && esDatoOpcional(this.galibo.tipo, id)) {
      this.acciones.aplicar((c, i) => escribirDato(c, i, id, null)); // un dato opcional se quita dejándolo en blanco
      return;
    }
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

  private alEscribirLimiteSaliente(campo: HTMLInputElement, k: number, banda: number | undefined): void {
    const valor = this.leerNumeroDe(campo);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirLimiteSaliente(c, i, k, valor, banda));
  }

  private alEscribirLimiteAltura(campo: HTMLInputElement, k: number): void {
    const valor = this.leerNumeroDe(campo);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirLimiteAltura(c, i, k, valor));
  }

  private alEscribirVertical(campo: HTMLInputElement, cual: SalienteVertical): void {
    const valor = this.leerValorDe(campo, VARIABLES_VERTICALES);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirSalienteVertical(c, i, cual, valor));
  }

  private alEscribirSaliente(campo: HTMLInputElement, fila: number, curva: Curva, banda: number | undefined): void {
    const valor = this.leerValorDe(campo, VARIABLES_SALIENTES);
    if (valor !== null) this.acciones.aplicar((c, i) => escribirSaliente(c, i, fila, curva, valor, banda));
  }

  /**
   * Clic derecho en una fila de la tabla de k_h o de salientes laterales (si son propias, no las de una referencia): añadir una
   * horquilla por arriba o quitar la de arriba, que sustituye a los botones + y − que había encima de cada tabla. En los salientes con
   * horquillas de altura, el menú ofrece las de radio de la horquilla de altura de la fila y, además, las de altura.
   */
  private alMenuContextual(ev: MouseEvent): void {
    const destino = ev.target as HTMLElement;
    const kh = !!destino.closest('.tabla-kh tbody tr');
    const fila = destino.closest<HTMLElement>('.tabla-salientes tbody tr');
    if (!kh && !fila) return;
    const tabla = kh ? this.galibo.reglas.kh : this.galibo.reglas.salientes;
    if (!tabla || ('mismos_salientes_que' in tabla)) return; // sin tabla, o es una referencia y no se edita
    ev.preventDefault();
    const opciones: { texto: string; accion: () => void }[] = [];
    if (kh) {
      opciones.push({ texto: t('reglas.kh.anadir'), accion: () => this.acciones.aplicar((c, i) => anadirHorquillaKh(c, i)) });
      if ('limites' in tabla && tabla.limites.length > 1) opciones.push({ texto: t('reglas.kh.quitar'), accion: () => this.acciones.aplicar((c, i) => quitarHorquillaKh(c, i)) });
    } else {
      const banda = fila!.dataset.banda === undefined ? undefined : Number(fila!.dataset.banda);
      const propia = tabla as SalientesPropios;
      const deRadios = tieneHorquillasAltura(propia) ? propia.tablas[banda ?? -1] : propia;
      const sufijo = banda === undefined ? '' : 'EnAltura';
      opciones.push({ texto: t(`reglas.salientes.anadir${sufijo}`), accion: () => this.acciones.aplicar((c, i) => anadirFilaSalientes(c, i, banda)) });
      if (deRadios && deRadios.limites.length > 1) opciones.push({ texto: t(`reglas.salientes.quitar${sufijo}`), accion: () => this.acciones.aplicar((c, i) => quitarFilaSalientes(c, i, banda)) });
      if (tieneHorquillasAltura(propia)) {
        opciones.push({ texto: t('reglas.salientes.anadirAltura'), accion: () => this.acciones.aplicar((c, i) => anadirHorquillaAltura(c, i)) });
        if (propia.limites_hcr.length > 1) opciones.push({ texto: t('reglas.salientes.quitarAltura'), accion: () => this.acciones.aplicar((c, i) => quitarHorquillaAltura(c, i)) });
      }
    }
    this.menu.abrir(ev.clientX, ev.clientY, opciones);
  }
}
