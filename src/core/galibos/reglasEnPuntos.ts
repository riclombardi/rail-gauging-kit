// La matriz de reglas por punto de un gálibo (SPEC.md, sección 6): para cada punto del contorno de referencia, las reglas asociadas ya
// resueltas a su altura (`reglasEnCota`) y lo que solo se sabe mirando el punto dentro del contorno, que no es de todo el gálibo. Hoy
// eso es si el punto es el **PT** y su **exposición**: si el punto está expuesto hacia arriba o hacia abajo, es decir, si al desplazarse desde él en ese sentido se
// sale del contorno de referencia. Quien necesite saber si un punto está expuesto lo pregunta aquí; la regla de la exposición no sale de este
// módulo. Funciones puras.
import type { PuntoGalibo, TipoGalibo } from './modelo';
import { nombresDePuntos, puntosCompletos } from './reglas';
import { reglasEnCota, type ReglasEnCota } from './reglasEnCota';
import type { GaliboResuelto } from './resuelto';

/** Las reglas de un gálibo en uno de sus puntos: las de su altura, y la información del punto en el contorno. */
export interface ReglasEnPunto extends ReglasEnCota {
  /** La coordenada lateral b del punto en la mitad guardada del contorno; 0 en el punto del eje. El punto simétrico hereda todo lo demás. */
  readonly b: number;
  /** Si el punto es el PT (también si es P y PT a la vez): los efectos del balanceo solo cuentan en él. */
  readonly esPT: boolean;
  /** Si al desplazarse hacia arriba desde el punto se sale del contorno de referencia. */
  readonly expuestoArriba: boolean;
  /** Si al desplazarse hacia abajo desde el punto se sale del contorno de referencia. */
  readonly expuestoAbajo: boolean;
}

interface Exposicion {
  arriba: boolean;
  abajo: boolean;
}

/**
 * ¿Está expuesto el punto (de coordenada `b`) hacia el lado del `vecino`, el siguiente punto en ese sentido? Si b se reduce hacia ese lado,
 * sí; si aumenta, no; si queda constante, solo si hacia el lado contrario (`contrario`) aumenta. Sin vecino, no se puede decir: no.
 */
function expuestoHacia(b: number, vecino: PuntoGalibo | undefined, contrario: PuntoGalibo | undefined): boolean {
  if (!vecino) return false;
  if (vecino.b < b) return true;
  if (vecino.b > b) return false;
  return contrario !== undefined && contrario.b > b;
}

/**
 * Partes altas: los puntos van de abajo arriba (el anterior es el de abajo y el siguiente el de arriba). El primero se considera siempre
 * expuesto hacia abajo y el último (el del eje) hacia arriba; los demás, por el comportamiento de b hacia sus vecinos.
 */
function exposicionDePartesAltas(puntos: readonly PuntoGalibo[]): Exposicion[] {
  const ultimo = puntos.length - 1;
  return puntos.map((p, k) => {
    const abajo = puntos[k - 1];
    const arriba = puntos[k + 1];
    return { arriba: k === ultimo || expuestoHacia(p.b, arriba, abajo), abajo: k === 0 || expuestoHacia(p.b, abajo, arriba) };
  });
}

/** Partes bajas: el contorno mira hacia abajo, y todos sus puntos se consideran expuestos hacia abajo y ninguno hacia arriba. */
const exposicionDePartesBajas = (puntos: readonly PuntoGalibo[]): Exposicion[] => puntos.map(() => ({ arriba: false, abajo: true }));

/** El pantógrafo no tiene salientes verticales, de momento: ningún punto está expuesto. */
const exposicionDelPantografo = (puntos: readonly PuntoGalibo[]): Exposicion[] => puntos.map(() => ({ arriba: false, abajo: false }));

const EXPOSICION: Readonly<Record<TipoGalibo, (puntos: readonly PuntoGalibo[]) => Exposicion[]>> = {
  partes_altas: exposicionDePartesAltas,
  partes_bajas: exposicionDePartesBajas,
  pantografo: exposicionDelPantografo,
};

/**
 * Las reglas del gálibo en cada punto de la mitad guardada del contorno, en el orden de la tabla y, al final, el punto del eje si lo hay
 * (`puntosCompletos`). Un punto expuesto por los dos lados sigue siendo una sola entrada, con los dos campos activos.
 */
export function reglasEnPuntos(galibo: GaliboResuelto): ReglasEnPunto[] {
  const puntos = puntosCompletos(galibo.puntos, galibo.tipo);
  const exposicion = EXPOSICION[galibo.tipo](puntos);
  const nombres = nombresDePuntos(galibo.puntos, galibo.tipo); // el punto del eje, si lo hay, no tiene nombre
  const porAltura = new Map<number, ReglasEnCota>();
  const reglasEn = (h: number): ReglasEnCota => {
    let r = porAltura.get(h);
    if (!r) porAltura.set(h, (r = reglasEnCota(galibo, h)));
    return r;
  };
  return puntos.map((p, k) => ({ ...reglasEn(p.h), b: p.b, esPT: nombres[k]?.includes('PT') ?? false, expuestoArriba: exposicion[k]!.arriba, expuestoAbajo: exposicion[k]!.abajo }));
}
