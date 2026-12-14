import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ErrorEdicion } from '../src/core/parametrosVia/edicion';
import { leerColeccion } from '../src/core/parametrosVia/fichero';
import { cambiarGrupo, duplicarGrupo, nombreLibre, quitarGrupo, renombrarGrupo } from '../src/core/parametrosVia/grupos';
import type { ColeccionParametrosVia } from '../src/core/parametrosVia/modelo';
import { problemasColeccion } from '../src/core/parametrosVia/validacion';

function standard(): ColeccionParametrosVia {
  const l = leerColeccion(readFileSync(new URL('../datos/default.track.json', import.meta.url), 'utf8'));
  if (!l.ok) throw new Error(JSON.stringify(l.errores));
  return l.coleccion;
}

const nombres = (c: ColeccionParametrosVia) => c.grupos.map((g) => g.nombre);
const codigoDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErrorEdicion) return e.codigo;
    throw e;
  }
  return 'sin_error';
};

describe('groups of a collection', () => {
  it('duplicating adds an independent copy right after, with a free name', () => {
    const c = duplicarGrupo(duplicarGrupo(standard(), 0), 0);
    expect(nombres(c)).toEqual(['standard', 'standard 3', 'standard 2']);
    const cambiada = cambiarGrupo(c, 1, (g) => ({ ...g, descripcion: 'otra' }));
    expect(cambiada.grupos.map((g) => g.descripcion)).toEqual(['Starting values to try the application', 'otra', 'Starting values to try the application']);
    expect(cambiada.grupos[0]!.parametros).toEqual(standard().grupos[0]!.parametros);
    expect(problemasColeccion(c)).toEqual([]);
  });

  it('the free name adds a number if the name already exists', () => {
    expect(nombreLibre(standard(), 'experimental')).toBe('experimental');
    expect(nombreLibre(standard(), 'standard')).toBe('standard 2');
  });

  it('renaming removes the spaces at the ends, and does not leave an empty or repeated name', () => {
    const c = duplicarGrupo(standard(), 0);
    expect(nombres(renombrarGrupo(c, 1, '  experimental '))).toEqual(['standard', 'experimental']);
    expect(codigoDe(() => renombrarGrupo(c, 1, ' '))).toBe('grupo_sin_nombre');
    expect(codigoDe(() => renombrarGrupo(c, 1, 'standard'))).toBe('grupo_repetido');
    expect(nombres(renombrarGrupo(c, 0, 'standard'))).toEqual(['standard', 'standard 2']);
  });

  it('removing always leaves at least one group', () => {
    const c = renombrarGrupo(duplicarGrupo(standard(), 0), 1, 'andenes');
    expect(nombres(quitarGrupo(c, 0))).toEqual(['andenes']);
    expect(codigoDe(() => quitarGrupo(standard(), 0))).toBe('ultimo_grupo');
    expect(codigoDe(() => quitarGrupo(c, 5))).toBe('grupo_inexistente');
  });
});
