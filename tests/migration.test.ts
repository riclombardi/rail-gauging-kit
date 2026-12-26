// Conversion of the files saved by earlier versions (keys and values in Spanish) to the current format (scripts/migrate-files.mjs).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_PROJECT_OPTIONS, STANDARD } from './defaultFiles';
import { kindOf, migrate } from '../scripts/migrate-files.mjs';
import { readGaugeCollection } from '../src/core/gauges/file';
import { newProject } from '../src/core/infrastructure/edit';
import { readProject } from '../src/core/infrastructure/file';
import { readCollection } from '../src/core/trackParameters/file';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const json = (path: string) => JSON.parse(read(path)) as Record<string, unknown>;

describe('migration of files from earlier versions', () => {
  it('the old default gauge collection becomes exactly the current one, and the application reads it', () => {
    const migrated = migrate(json('./data/legacy/default.gauge.json'), 'gauge');
    expect(migrated).toEqual(json('../DefaultData/default.gauge.json'));
    expect(readGaugeCollection(JSON.stringify(migrated)).ok).toBe(true);
  });

  it('the old default track parameter collection becomes exactly the current one, and the application reads it', () => {
    const migrated = migrate(json('./data/legacy/default.track.json'), 'track');
    expect(migrated).toEqual(json('../DefaultData/default.track.json'));
    expect(readCollection(JSON.stringify(migrated)).ok).toBe(true);
  });

  it('an old infrastructure project is converted, and the names the user wrote are kept', () => {
    const old = {
      version_esquema: 1, metodo: 'verificacion', galibo_partes_altas: 'recta', galibo_partes_bajas: 'GI1', grupo_parametros_via: 'standard', sobreancho: 0, pantografo: false,
      expresion_oscilaciones: 'angulo', desplazamiento_via_manual: null, obstaculos_solidarios: true, combinacion_efectos: 'sin_combinacion',
      secciones: [{ nombre: 'recta', tipo_via: 'sin_balasto', velocidad: 120, radio_horizontal: null, peralte: 0, insuficiencia_peralte: 0, radio_vertical: null }],
    };
    const migrated = migrate(old, 'infrastructure');
    expect(migrated).toMatchObject({
      schema_version: 3, method: 'verification', upper_parts_gauge: 'recta', lower_parts_gauge: 'GI1', track_parameters: STANDARD, track_gauge_widening: 0,
      oscillations_expression: 'angle', attached_obstacles: true, effects_combination: 'no_combination',
      sections: [{ name: 'recta', track_type: 'no_ballast', speed: 120, horizontal_radius: null, cant: 0, cant_deficiency: 0, vertical_radius: null }],
    });
    expect(readProject(JSON.stringify(migrated)).ok).toBe(true);
  });

  it('a project that only carried the name of its track parameters receives their copy, if they are in the default collection', () => {
    const { track_parameters: _, ...rest } = newProject([], STANDARD, 'S', NEW_PROJECT_OPTIONS);
    const old = (name: string) => ({ ...rest, schema_version: 2, track_parameter_group: name });
    expect(readProject(JSON.stringify(migrate(old('standard'), 'infrastructure')))).toEqual({ ok: true, project: newProject([], STANDARD, 'S', NEW_PROJECT_OPTIONS) });
    expect(() => migrate(old('mine'), 'infrastructure')).toThrow('"mine" are not in');
  });

  it('it only converts the schema version of each kind that earlier versions wrote', () => {
    expect(() => migrate({ version_esquema: 2, galibos: [] }, 'gauge')).toThrow('schema version 2');
    expect(() => migrate({ version_esquema: 1, grupos: [] }, 'track')).toThrow('schema version 1');
  });

  it('the kind of file comes from its double extension', () => {
    expect(kindOf('a.gauge.json')).toBe('gauge');
    expect(kindOf('A.TRACK.JSON')).toBe('track');
    expect(kindOf('p.infra.json')).toBe('infrastructure');
    expect(kindOf('x.json')).toBeUndefined();
  });
});
