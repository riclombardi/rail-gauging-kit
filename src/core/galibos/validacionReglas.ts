// Problemas de las reglas asociadas a un gálibo (SPEC.md, sección 6): sus datos básicos, las referencias «mismos
// datos que» y la tabla de k_h. Son códigos con su ubicación, y los traduce la interfaz. Los que tienen una celda en el
// editor (un dato, un límite, el valor de una horquilla) se señalan en ella, y el resto va en la lista de problemas.
import { compilarFormula } from '../formula';
import { dominioKh, resolverDatos, type DominioKh } from './cinematica';
import { CATALOGO_DATOS, esReferencia, usaKh, VARIABLE_ALTURA, VARIABLE_KH } from './datosBasicos';
import type { ColeccionGalibos, TablaKh } from './modelo';
import type { Problema } from './validacion';

/** Los problemas de las reglas del gálibo `i`. */
export function problemasReglas(c: ColeccionGalibos, i: number): Problema[] {
  const g = c.galibos[i];
  if (!g) return [];
  const { datos, kh } = g.reglas;
  const problemas: Problema[] = [];

  // Los datos básicos propios: números positivos, y s0 también una fórmula en kh. Los de una referencia se revisan en el gálibo al que remite.
  if (!esReferencia(datos)) {
    for (const { id } of CATALOGO_DATOS) {
      const valor = datos[id];
      const donde = { galibo: i, dato: id };
      if (typeof valor === 'string') {
        if (!compilarFormula(valor, [VARIABLE_KH]).ok) problemas.push({ codigo: 'formula_no_valida', donde });
      } else if (!Number.isFinite(valor)) problemas.push({ codigo: 'dato_no_valido', donde });
      else if (valor <= 0) problemas.push({ codigo: 'dato_no_positivo', donde });
    }
  }

  // La tabla de k_h existe si y solo si el s0 de los datos, propios o los del gálibo al que se refiere, lleva kh.
  const resuelto = resolverDatos(c, i);
  if (!resuelto.ok) {
    problemas.push({ codigo: `referencia_${resuelto.error === 'inexistente' ? 'inexistente' : 'no_propia'}`, donde: { galibo: i }, detalle: resuelto.galibo });
  } else {
    const usa = usaKh(resuelto.datos.s0);
    if (usa && !kh) problemas.push({ codigo: 's0_sin_kh', donde: { galibo: i, dato: 's0' } });
    if (!usa && kh) problemas.push({ codigo: 'kh_sin_uso', donde: { galibo: i } });
  }

  if (kh && g.tipo !== 'partes_altas') problemas.push({ codigo: 'kh_solo_partes_altas', donde: { galibo: i } });
  if (kh) problemas.push(...problemasKh(i, kh, dominioKh(g)));
  return problemas;
}

function problemasKh(i: number, kh: TablaKh, dominio: DominioKh | null): Problema[] {
  if (kh.limites.length === 0) return [{ codigo: 'kh_sin_limites', donde: { galibo: i } }];
  if (kh.valores.length !== kh.limites.length + 1) return [{ codigo: 'kh_numero_de_valores', donde: { galibo: i }, detalle: `${kh.valores.length}/${kh.limites.length + 1}` }];
  const problemas: Problema[] = [];
  kh.limites.forEach((limite, k) => {
    const donde = { galibo: i, limite: k };
    if (!Number.isFinite(limite)) problemas.push({ codigo: 'kh_limite_no_valido', donde });
    else if (dominio && (limite <= dominio.min || limite >= dominio.max)) problemas.push({ codigo: 'kh_limite_fuera_de_rango', donde });
    else if (k > 0 && limite <= kh.limites[k - 1]!) problemas.push({ codigo: 'kh_limite_no_creciente', donde });
  });
  kh.valores.forEach((valor, k) => {
    const donde = { galibo: i, horquilla: k };
    if (typeof valor === 'string' ? !compilarFormula(valor, [VARIABLE_ALTURA]).ok : !Number.isFinite(valor)) problemas.push({ codigo: 'kh_valor_no_valido', donde });
  });
  return problemas;
}
