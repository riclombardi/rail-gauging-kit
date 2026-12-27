// Icons of the sections menu, drawn in SVG with the text colour (`currentColor`), in a 24 × 24 box. They are generated here so as not to load files
// or icon fonts.

const SVG = 'http://www.w3.org/2000/svg';

function svg(...children: SVGElement[]): SVGSVGElement {
  const node = document.createElementNS(SVG, 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.classList.add('icon');
  node.append(...children);
  return node;
}

function stroke(d: string, attributes: Record<string, string>): SVGPathElement {
  const node = document.createElementNS(SVG, 'path');
  node.setAttribute('d', d);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

const point = (r: number, angle: number) => `${(12 + r * Math.cos(angle)).toFixed(2)} ${(12 + r * Math.sin(angle)).toFixed(2)}`;

/** Outline of a cog wheel: `teeth` trapezoids between the root radius and the tip radius, joined by arcs, with a central hole (even-odd fill). */
export function gearOutline(teeth = 8, tip = 10.5, root = 7.8, hole = 3.3): string {
  const step = (2 * Math.PI) / teeth;
  const rootWidth = step * 0.27;
  const tipWidth = step * 0.17;
  const parts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    parts.push(
      `${i === 0 ? 'M' : 'A'}${i === 0 ? '' : ` ${root} ${root} 0 0 1 `}${point(root, a - rootWidth)}`,
      `L${point(tip, a - tipWidth)}`,
      `L${point(tip, a + tipWidth)}`,
      `L${point(root, a + rootWidth)}`,
    );
  }
  parts.push(`A ${root} ${root} 0 0 1 ${point(root, -Math.PI / 2 - rootWidth)}Z`);
  parts.push(`M${12 + hole} 12A ${hole} ${hole} 0 1 0 ${12 - hole} 12A ${hole} ${hole} 0 1 0 ${12 + hole} 12Z`);
  return parts.join(' ');
}

/** Gear wheel: the settings. */
export function settingsIcon(): SVGSVGElement {
  return svg(stroke(gearOutline(), { fill: 'currentColor', 'fill-rule': 'evenodd' }));
}

/** Outline of a gauge: the symmetric silhouette of a vehicle (vertical sides, chamfered shoulders and flat roof) over the running table. The gauges. */
export function gaugesIcon(): SVGSVGElement {
  return svg(
    stroke('M5 20.5V15.5H3.5V9L7.5 4.5H16.5L20.5 9V15.5H19V20.5', { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    stroke('M2 20.5H22', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
  );
}

/**
 * Infrastructure gauge: the outline of a gauge (arch with straight sides) surrounded by a larger, dashed one, which is the space the infrastructure
 * must leave free, over two rails.
 */
export function infrastructureIcon(): SVGSVGElement {
  return svg(
    stroke('M3 21V10.5C3 6 7 2.5 12 2.5S21 6 21 10.5V21', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-dasharray': '2.4 2', 'stroke-linecap': 'round' }),
    stroke('M7 18V12.5C7 10 9 8 12 8S17 10 17 12.5V18', { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    stroke('M2 21H22', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
  );
}

/** Track seen in perspective, like a capital A: two rails that converge upwards and sleepers increasingly longer and more widely spaced downwards. The track parameters. */
export function trackParametersIcon(): SVGSVGElement {
  const up = 2.5;
  const down = 21.5;
  const rail = (y: number, side: -1 | 1) => 12 + side * (1.6 + ((y - up) * 7.4) / (down - up));
  const sleeper = (y: number, overhang: number) => `M${(rail(y, -1) - overhang).toFixed(2)} ${y}H${(rail(y, 1) + overhang).toFixed(2)}`;
  return svg(
    stroke(`M${rail(up, -1)} ${up}L${rail(down, -1).toFixed(2)} ${down}M${rail(up, 1)} ${up}L${rail(down, 1).toFixed(2)} ${down}`, {
      fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round',
    }),
    stroke([sleeper(6.5, 0.8), sleeper(11, 1.1), sleeper(16.5, 1.5)].join(''), {
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round',
    }),
  );
}

/** Overhead contact line: a mast with its cantilever and, hanging from the messenger wire by the droppers, the contact wire. */
export function overheadIcon(): SVGSVGElement {
  const thin = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  return svg(
    stroke('M4.5 2.5V21.5', { ...thin, 'stroke-width': '2' }),
    stroke('M4.5 5H10L4.5 11.5M10 5V13', thin),
    stroke('M10 5C13 8.5 17 9.5 22 9.5M4.5 13H22M14 8.1V13M18 9.3V13M2 21.5H22', thin),
  );
}

/** A letter «i» in a circle: about the application. */
export function aboutIcon(): SVGSVGElement {
  return svg(
    stroke('M12 2.5A9.5 9.5 0 1 1 12 21.5A9.5 9.5 0 1 1 12 2.5Z', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }),
    stroke('M12 11V16.5M12 7.5V7.51', { fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round' }),
  );
}
