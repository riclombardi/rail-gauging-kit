// Ediciones de los grupos de una colección: cambiar uno, renombrarlo, añadir otro como copia y quitarlo.
// Como las del resto de edicion.ts, devuelven una colección nueva sin tocar la anterior, y sus errores son
// códigos. El nombre identifica al grupo, así que nunca queda vacío ni repetido.
import { ErrorEdicion } from './edicion';
import type { ColeccionParametrosVia, GrupoParametrosVia } from './modelo';

function grupoEn(c: ColeccionParametrosVia, i: number): GrupoParametrosVia {
  const g = c.grupos[i];
  if (!g) throw new ErrorEdicion('grupo_inexistente', String(i));
  return g;
}

/** Aplica una edición al grupo `i`. */
export function cambiarGrupo(c: ColeccionParametrosVia, i: number, cambio: (g: GrupoParametrosVia) => GrupoParametrosVia): ColeccionParametrosVia {
  const nuevo = cambio(grupoEn(c, i));
  return { ...c, grupos: c.grupos.map((g, k) => (k === i ? nuevo : g)) };
}

const ocupado = (c: ColeccionParametrosVia, nombre: string, salvo: number) => c.grupos.some((g, k) => k !== salvo && g.nombre.trim() === nombre);

export function renombrarGrupo(c: ColeccionParametrosVia, i: number, nombre: string): ColeccionParametrosVia {
  const limpio = nombre.trim();
  if (limpio === '') throw new ErrorEdicion('grupo_sin_nombre');
  if (ocupado(c, limpio, i)) throw new ErrorEdicion('grupo_repetido', limpio);
  return cambiarGrupo(c, i, (g) => ({ ...g, nombre: limpio }));
}

/** `base` si ningún grupo se llama así; si no, `base 2`, `base 3`... */
export function nombreLibre(c: ColeccionParametrosVia, base: string): string {
  if (!ocupado(c, base, -1)) return base;
  let n = 2;
  while (ocupado(c, `${base} ${n}`, -1)) n++;
  return `${base} ${n}`;
}

/** Añade, justo después del grupo `i`, una copia suya con otro nombre. */
export function duplicarGrupo(c: ColeccionParametrosVia, i: number): ColeccionParametrosVia {
  const original = grupoEn(c, i);
  const copia: GrupoParametrosVia = { ...structuredClone(original), nombre: nombreLibre(c, original.nombre.trim()) };
  return { ...c, grupos: [...c.grupos.slice(0, i + 1), copia, ...c.grupos.slice(i + 1)] };
}

/** Quita el grupo `i`. Una colección conserva siempre al menos un grupo. */
export function quitarGrupo(c: ColeccionParametrosVia, i: number): ColeccionParametrosVia {
  grupoEn(c, i);
  if (c.grupos.length === 1) throw new ErrorEdicion('ultimo_grupo');
  return { ...c, grupos: c.grupos.filter((_, k) => k !== i) };
}
