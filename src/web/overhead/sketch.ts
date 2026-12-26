// Sketch of a span of an overhead contact line seen from the side, for the header of the table: two masts with their cantilevers, the messenger wire, the
// droppers and the contact wire, with the point the values belong to marked on the contact wire and an arrow upwards, which is the uplift.
import type { Position } from '../../core/overhead/model';
import { node } from '../gauges/drawing';

const WIDTH = 170;
const HEIGHT = 62;
const GROUND = 58;
const CONTACT_WIRE = 36;
/** Height of the messenger wire at the masts, and how much it sags at the midspan. */
const MESSENGER = 10;
const SAG = 16;
const MASTS = [25, 145] as const;
const MIDDLE = (MASTS[0] + MASTS[1]) / 2;
const HALF_SPAN = MIDDLE - MASTS[0];

const MARKED: Readonly<Record<Position, number>> = { midspan: MIDDLE, support: MASTS[0] };

/** The messenger wire hangs like a parabola between the masts. */
const messengerAt = (x: number) => MESSENGER + SAG * (1 - ((x - MIDDLE) / HALF_SPAN) ** 2);

export function spanSketch(position: Position): SVGSVGElement {
  const svg = node('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'span-sketch', 'aria-hidden': 'true' });
  const path = (d: string, styleClass: string) => svg.append(node('path', { d, class: styleClass }));
  path(`M4 ${GROUND}H${WIDTH - 4}`, 'thin');
  for (const x of MASTS) path(`M${x} ${GROUND}V4`, 'mast');
  // A quadratic curve with its control point at twice the sag is that parabola. The wires go on a little beyond the masts, towards the next spans.
  path(`M${MASTS[0]} ${MESSENGER}Q${MIDDLE} ${MESSENGER + 2 * SAG} ${MASTS[1]} ${MESSENGER}`, 'thin');
  path(`M${MASTS[0]} ${MESSENGER}L6 ${MESSENGER + 8}M${MASTS[1]} ${MESSENGER}L${WIDTH - 6} ${MESSENGER + 8}`, 'thin');
  path([-40, -20, 0, 20, 40].map((d) => `M${MIDDLE + d} ${messengerAt(MIDDLE + d).toFixed(1)}V${CONTACT_WIRE}`).join(''), 'dropper');
  path(`M6 ${CONTACT_WIRE}H${WIDTH - 6}`, 'contact-wire');
  const x = MARKED[position];
  path(`M${x} ${CONTACT_WIRE}V${CONTACT_WIRE - 19}M${x - 4} ${CONTACT_WIRE - 14}L${x} ${CONTACT_WIRE - 19}L${x + 4} ${CONTACT_WIRE - 14}`, 'uplift');
  svg.append(node('circle', { cx: x, cy: CONTACT_WIRE, r: 3.5, class: 'marked-point' }));
  return svg;
}
