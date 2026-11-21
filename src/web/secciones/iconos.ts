// Iconos del menú de secciones, dibujados en SVG con el color del texto (`currentColor`), en una caja
// de 24 × 24. Se generan aquí para no cargar ficheros ni fuentes de iconos.

const SVG = 'http://www.w3.org/2000/svg';

function svg(...hijos: SVGElement[]): SVGSVGElement {
  const nodo = document.createElementNS(SVG, 'svg');
  nodo.setAttribute('viewBox', '0 0 24 24');
  nodo.setAttribute('aria-hidden', 'true');
  nodo.classList.add('icono');
  nodo.append(...hijos);
  return nodo;
}

function trazo(d: string, atributos: Record<string, string>): SVGPathElement {
  const nodo = document.createElementNS(SVG, 'path');
  nodo.setAttribute('d', d);
  for (const [nombre, valor] of Object.entries(atributos)) nodo.setAttribute(nombre, valor);
  return nodo;
}

const punto = (r: number, angulo: number) => `${(12 + r * Math.cos(angulo)).toFixed(2)} ${(12 + r * Math.sin(angulo)).toFixed(2)}`;

/**
 * Contorno de una rueda dentada: `dientes` trapecios entre el radio de la raíz y el de la punta, unidos
 * por arcos, con un agujero central (relleno par-impar).
 */
export function contornoEngranaje(dientes = 8, punta = 10.5, raiz = 7.8, agujero = 3.3): string {
  const paso = (2 * Math.PI) / dientes;
  const anchoRaiz = paso * 0.27;
  const anchoPunta = paso * 0.17;
  const partes: string[] = [];
  for (let i = 0; i < dientes; i++) {
    const a = i * paso - Math.PI / 2;
    partes.push(
      `${i === 0 ? 'M' : 'A'}${i === 0 ? '' : ` ${raiz} ${raiz} 0 0 1 `}${punto(raiz, a - anchoRaiz)}`,
      `L${punto(punta, a - anchoPunta)}`,
      `L${punto(punta, a + anchoPunta)}`,
      `L${punto(raiz, a + anchoRaiz)}`,
    );
  }
  partes.push(`A ${raiz} ${raiz} 0 0 1 ${punto(raiz, -Math.PI / 2 - anchoRaiz)}Z`);
  partes.push(`M${12 + agujero} 12A ${agujero} ${agujero} 0 1 0 ${12 - agujero} 12A ${agujero} ${agujero} 0 1 0 ${12 + agujero} 12Z`);
  return partes.join(' ');
}

/** Rueda de engranaje: la configuración. */
export function iconoConfiguracion(): SVGSVGElement {
  return svg(trazo(contornoEngranaje(), { fill: 'currentColor', 'fill-rule': 'evenodd' }));
}

/**
 * Contorno de un gálibo: la silueta simétrica de un vehículo (laterales verticales, hombros achaflanados y techo
 * plano) sobre el plano de rodadura. Los gálibos.
 */
export function iconoGalibos(): SVGSVGElement {
  return svg(
    trazo('M5 20.5V15.5H3.5V9L7.5 4.5H16.5L20.5 9V15.5H19V20.5', { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    trazo('M2 20.5H22', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
  );
}

/**
 * Gálibo de infraestructura: el contorno de un gálibo (arco con los laterales rectos) rodeado por otro mayor, discontinuo, que es
 * el espacio que la infraestructura debe dejar libre, sobre dos carriles.
 */
export function iconoInfraestructura(): SVGSVGElement {
  return svg(
    trazo('M3 21V10.5C3 6 7 2.5 12 2.5S21 6 21 10.5V21', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-dasharray': '2.4 2', 'stroke-linecap': 'round' }),
    trazo('M7 18V12.5C7 10 9 8 12 8S17 10 17 12.5V18', { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    trazo('M2 21H22', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
  );
}

/**
 * Vía vista en perspectiva, como una A mayúscula: dos carriles que convergen hacia arriba y traviesas
 * cada vez más largas y separadas hacia abajo. Los parámetros de vía.
 */
export function iconoParametrosVia(): SVGSVGElement {
  const arriba = 2.5;
  const abajo = 21.5;
  const carril = (y: number, lado: -1 | 1) => 12 + lado * (1.6 + ((y - arriba) * 7.4) / (abajo - arriba));
  const traviesa = (y: number, vuelo: number) => `M${(carril(y, -1) - vuelo).toFixed(2)} ${y}H${(carril(y, 1) + vuelo).toFixed(2)}`;
  return svg(
    trazo(`M${carril(arriba, -1)} ${arriba}L${carril(abajo, -1).toFixed(2)} ${abajo}M${carril(arriba, 1)} ${arriba}L${carril(abajo, 1).toFixed(2)} ${abajo}`, {
      fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round',
    }),
    trazo([traviesa(6.5, 0.8), traviesa(11, 1.1), traviesa(16.5, 1.5)].join(''), {
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round',
    }),
  );
}
