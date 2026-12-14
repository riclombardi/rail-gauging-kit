import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readGaugeCollection } from '../src/core/gauges/file';
import { resolveGauge } from '../src/core/gauges/resolved';
import { changeMethodWithTrackGaugeWidening, newProject, defaultTrackGaugeWidening } from '../src/core/infrastructure/edit';
import { NEW_PROJECT_OPTIONS, readNewProjectOptions, serializeNewProjectOptions, type NewProjectOptions } from '../src/core/infrastructure/newProjectOptions';
import { projectProblems } from '../src/core/infrastructure/validation';

const l = readGaugeCollection(readFileSync(new URL('../data/default.gauge.json', import.meta.url), 'utf8'));
if (!l.ok) throw new Error(JSON.stringify(l.errors));
const gauges = l.collection.gauges.flatMap((_, i) => resolveGauge(l.collection, i) ?? []);
const GROUPS = ['standard', 'other'];
const having = (change: Partial<NewProjectOptions>) => newProject(gauges, GROUPS, 'S', { ...NEW_PROJECT_OPTIONS, ...change });

describe('a new project with the settings options', () => {
  it('without options, or with the starting ones: the limit method, the first library group, the maximum track gauge widening, no combination, T_osc as cant deficiency and unattached obstacles', () => {
    const p = newProject(gauges, GROUPS, 'S');
    expect(p).toMatchObject({ method: 'limit', track_parameter_group: 'standard', track_gauge_widening: 30, effects_combination: 'no_combination', oscillations_expression: 'cant', attached_obstacles: false });
    expect(having({})).toEqual(p);
  });

  it('each option is applied to the project', () => {
    const p = having({ method: 'verification', effects_combination: 'en_15273_3_2025', oscillations_expression: 'angle', attached_obstacles: true });
    expect(p).toMatchObject({ method: 'verification', track_gauge_widening: 0, effects_combination: 'en_15273_3_2025', oscillations_expression: 'angle', attached_obstacles: true });
    expect(projectProblems(p, gauges, GROUPS)).toEqual([]);
  });

  it('the method can be any of the three', () => {
    for (const method of ['nominal', 'limit', 'verification'] as const) expect(having({ method }).method).toBe(method);
  });

  it('the track parameter group is always the first one of the default library', () => {
    expect(having({}).track_parameter_group).toBe('standard');
    expect(newProject(gauges, ['other', 'standard'], 'S').track_parameter_group).toBe('other');
    expect(newProject(gauges, [], 'S').track_parameter_group).toBe('');
  });

  it('the track gauge widening depends on the method: the maximum of the upper-parts gauge, l_max − l_nom (30 mm in G1), in the nominal and limit methods, and 0 in verification', () => {
    expect(having({ method: 'nominal' }).track_gauge_widening).toBe(30);
    expect(having({ method: 'limit' }).track_gauge_widening).toBe(30);
    expect(having({ method: 'verification' }).track_gauge_widening).toBe(0);
    expect(defaultTrackGaugeWidening('verification')).toBe(0);
  });

  it('when changing method in a project, the track gauge widening moves to the starting one of the new method', () => {
    const limit = having({ method: 'limit' });
    const verification = changeMethodWithTrackGaugeWidening(limit, gauges, 'verification');
    expect(verification).toMatchObject({ method: 'verification', track_gauge_widening: 0 });
    expect(changeMethodWithTrackGaugeWidening(verification, gauges, 'nominal')).toMatchObject({ method: 'nominal', track_gauge_widening: 30 });
  });

  it('a new section starts straight, with both radii infinite', () => {
    expect(having({}).sections[0]).toMatchObject({ horizontal_radius: null, vertical_radius: null });
  });
});

describe('reading and writing of the stored options', () => {
  it('what is stored is read the same', () => {
    const o: NewProjectOptions = { method: 'verification', effects_combination: 'en_15273_3_2014', oscillations_expression: 'angle', attached_obstacles: true };
    expect(readNewProjectOptions(serializeNewProjectOptions(o))).toEqual(o);
    expect(readNewProjectOptions(serializeNewProjectOptions(NEW_PROJECT_OPTIONS))).toEqual(NEW_PROJECT_OPTIONS);
  });

  it('with nothing stored, or with a text that is not JSON, the starting ones apply', () => {
    expect(readNewProjectOptions(null)).toEqual(NEW_PROJECT_OPTIONS);
    expect(readNewProjectOptions('this is not JSON')).toEqual(NEW_PROJECT_OPTIONS);
    expect(readNewProjectOptions('[1, 2]')).toEqual(NEW_PROJECT_OPTIONS);
  });

  it('an invalid value keeps the starting one and does not spoil the others', () => {
    const parsed = readNewProjectOptions(JSON.stringify({ method: 'other', effects_combination: 'other', oscillations_expression: 'angle', attached_obstacles: 'yes' }));
    expect(parsed).toEqual({ method: 'limit', effects_combination: 'no_combination', oscillations_expression: 'angle', attached_obstacles: false });
  });

  it('the old keys, the group and the track gauge widening, are ignored', () => {
    expect(readNewProjectOptions(JSON.stringify({ track_parameter_group: 'other', track_gauge_widening: 0, method: 'nominal' }))).toEqual({ ...NEW_PROJECT_OPTIONS, method: 'nominal' });
  });
});
