// Gálibo de implantación de obstáculos, saliente horizontal (SPEC.md, sección 6): el contorno de referencia de un gálibo, ensanchado
// en cada punto por los salientes laterales que dependen del radio horizontal y por el sobreancho de vía. Es la primera de las
// fórmulas de implantación; las demás se sumarán a estas. Funciones puras: reciben el gálibo resuelto y los datos de la sección
// ya tratados (`entradaDeSeccion`: valores absolutos y lado del interior), sin signos ni colecciones.
import { salienteSobreancho } from '../galibos/cinematica';
import { contornoCompleto, type PuntoPlano } from '../galibos/geometria';
import { reglasEnCota, type ReglasEnCota } from '../galibos/reglasEnCota';
import type { GaliboResuelto } from '../galibos/resuelto';
import type { EntradaCalculo, LadoInterior } from './entrada';

/** Un vértice del contorno de referencia y el del contorno de implantación que sale de él (a la misma altura h). */
export interface VerticeImplantacion {
  referencia: PuntoPlano;
  implantacion: PuntoPlano;
}

/**
 * Dos magnitudes que no hay que confundir: el **sobreancho de vía** es l − l_nom (cuánto más ancha que la nominal es la vía) y el **saliente
 * debido al sobreancho** es (l − l_nom) / 2 (lo que se ensancha el contorno a cada lado del eje, `salienteSobreancho`).
 * El sobreancho máximo, en milímetros: l_max − l_nom de los datos básicos del gálibo.
 */
export function sobreanchoMaximo(galibo: GaliboResuelto): number {
  return Math.round((galibo.datos.lmax - galibo.datos.lnom) * 1e6) / 1e3;
}

/**
 * El saliente lateral por la curva en un lado del eje de vía: el interior en el lado del interior de la curva y el exterior en el
 * otro. En una recta, que no tiene lado interior, el mayor de los dos.
 */
function salienteDelLado(reglas: ReglasEnCota, lado: LadoInterior, interior: LadoInterior | null, radio: number): number {
  if (interior === null) return Math.max(reglas.lateral('interior', radio), reglas.lateral('exterior', radio));
  return reglas.lateral(lado === interior ? 'interior' : 'exterior', radio);
}

/**
 * El contorno de implantación del gálibo: cada vértice del contorno completo (de izquierda a derecha por arriba, como `contornoCompleto`)
 * se aparta del eje, sin cambiar de altura, el saliente de su lado por el radio más el saliente debido al sobreancho de vía,
 * S_l = [l − l_nom]₍>0₎ / 2. `sobreancho` es l − l_nom, en metros. Los vértices del eje (b = 0) no se mueven. NaN si una fórmula no se
 * puede evaluar.
 */
export function contornoImplantacion(galibo: GaliboResuelto, entrada: EntradaCalculo, sobreancho: number): VerticeImplantacion[] {
  const { lnom } = galibo.datos;
  const ancho = lnom + sobreancho; // l
  const salienteDelSobreancho = salienteSobreancho(ancho, lnom);
  const reglasPorAltura = new Map<number, ReglasEnCota>();
  const reglasEn = (h: number): ReglasEnCota => {
    let r = reglasPorAltura.get(h);
    if (!r) reglasPorAltura.set(h, (r = reglasEnCota(galibo, h)));
    return r;
  };
  return contornoCompleto(galibo.puntos, galibo.tipo).map((p) => {
    if (p.x === 0) return { referencia: p, implantacion: p };
    const lado: LadoInterior = p.x > 0 ? 'derecha' : 'izquierda';
    const desplazamiento = salienteDelLado(reglasEn(p.h), lado, entrada.interior, entrada.radioHorizontal) + salienteDelSobreancho;
    return { referencia: p, implantacion: { x: p.x + Math.sign(p.x) * desplazamiento, h: p.h } };
  });
}
