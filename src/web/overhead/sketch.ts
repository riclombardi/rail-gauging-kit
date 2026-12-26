// Sketch of a span of an overhead contact line seen from the side, for the header of the table: two supports, the messenger wire, the
// droppers and the contact wire, with the point the values belong to marked on the contact wire and an arrow upwards, which is the uplift.
import type { Position } from '../../core/overhead/model';
import { node } from '../gauges/drawing';

const WIDTH = 84;
const HEIGHT = 28;
const CONTACT_WIRE = 21;
/** Height of the messenger wire at the masts, and how much it sags at the midspan. */
const MESSENGER = 5;
const SAG = 9;
const MASTS = [12, 72] as const;
const MIDDLE = (MASTS[0] + MASTS[1]) / 2;
const HALF_SPAN = MIDDLE - MASTS[0];

const MARKED: Readonly<Record<Position, number>> = { midspan: MIDDLE, support: MASTS[0] };

/** The messenger wire hangs like a parabola between the masts. */
const messengerAt = (x: number) => MESSENGER + SAG * (1 - ((x - MIDDLE) / HALF_SPAN) ** 2);

export function spanSketch(position: Position): SVGSVGElement {
  const svg = node('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'span-sketch', 'aria-hidden': 'true' });
  const path = (d: string, styleClass: string) => svg.append(node('path', { d, class: styleClass }));
  for (const x of MASTS) path(`M${x} ${HEIGHT - 2}V2`, 'mast');
  // A quadratic curve with its control point at twice the sag is that parabola. The wires go on a little beyond the masts, towards the next spans.
  path(`M${MASTS[0]} ${MESSENGER}Q${MIDDLE} ${MESSENGER + 2 * SAG} ${MASTS[1]} ${MESSENGER}`, 'thin');
  path(`M${MASTS[0]} ${MESSENGER}L3 ${MESSENGER + 4}M${MASTS[1]} ${MESSENGER}L${WIDTH - 3} ${MESSENGER + 4}`, 'thin');
  path([-20, -10, 0, 10, 20].map((d) => `M${MIDDLE + d} ${messengerAt(MIDDLE + d).toFixed(1)}V${CONTACT_WIRE}`).join(''), 'dropper');
  path(`M3 ${CONTACT_WIRE}H${WIDTH - 3}`, 'contact-wire');
  const x = MARKED[position];
  path(`M${x} ${CONTACT_WIRE}V${CONTACT_WIRE - 18}M${x - 5} ${CONTACT_WIRE - 12.5}L${x} ${CONTACT_WIRE - 18}L${x + 5} ${CONTACT_WIRE - 12.5}`, 'uplift');
  svg.append(node('circle', { cx: x, cy: CONTACT_WIRE, r: 3.4, class: 'marked-point' }));
  return svg;
}
