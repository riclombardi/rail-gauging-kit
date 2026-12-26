import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_PROJECT_OPTIONS, DEFAULT_COLLECTION, STANDARD } from './defaultFiles';
import { sectionInput } from '../src/core/infrastructure/input';
import {
  addSection,
  changeCombination,
  changeMethod,
  changePantograph,
  changeTrackParameters,
  duplicateSection,
  chooseUpperPartsGauge,
  chooseLowerPartsGauge,
  InfrastructureEditError,
  writeNumber,
  writeRadius,
  writeTrackType,
  freeSectionName,
  newProject,
  removeSection,
  renameSection,
  replacedGauges,
  blankSection,
} from '../src/core/infrastructure/edit';
import { withInfrastructureExtension, readProject, serializeProject } from '../src/core/infrastructure/file';
import { findGauge, correctGauges, upperPartsGauges, compatibleLowerPartsGauges, areCompatible } from '../src/core/infrastructure/gauges';
import { TRACK_TYPES, type InfrastructureProject } from '../src/core/infrastructure/model';
import { linkWithCollection } from '../src/core/infrastructure/trackGroup';
import { projectProblems } from '../src/core/infrastructure/validation';
import { readGaugeCollection } from '../src/core/gauges/file';
import { resolveGauge, type ResolvedGauge } from '../src/core/gauges/resolved';

const TEXT = readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8');
/** The gauges of the default collection, resolved. */
function gauges(): ResolvedGauge[] {
  const l = readGaugeCollection(TEXT);
  if (!l.ok) throw new Error(JSON.stringify(l.errors));
  return l.collection.gauges.flatMap((_, i) => resolveGauge(l.collection, i) ?? []);
}
const fresh = () => newProject(gauges(), STANDARD, 'Section 1', NEW_PROJECT_OPTIONS);
const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof InfrastructureEditError) return e.code;
    throw e;
  }
  return 'no_error';
};

describe('section data for the calculation', () => {
  // a straight with infinite vertical radius, which is what results from deleting the two radii
  const s = { ...blankSection('S'), horizontal_radius: null, vertical_radius: null, speed: 120, cant: 80, cant_deficiency: 60 };

  it('a positive horizontal radius puts the inside on the right and a negative one on the left, and the rules only see the absolute value', () => {
    expect(sectionInput({ ...s, horizontal_radius: 400 })).toMatchObject({ horizontalRadius: 400, inside: 'right' });
    expect(sectionInput({ ...s, horizontal_radius: -400 })).toMatchObject({ horizontalRadius: 400, inside: 'left' });
  });

  it('a straight, without radius, has infinite radius and no inside; the vertical radius is always an absolute value', () => {
    expect(sectionInput(s)).toMatchObject({ horizontalRadius: Number.POSITIVE_INFINITY, inside: null, verticalRadius: Number.POSITIVE_INFINITY });
    expect(sectionInput({ ...s, vertical_radius: 2000 }).verticalRadius).toBe(2000);
    expect(sectionInput({ ...s, vertical_radius: -2000 }).verticalRadius).toBe(2000);
  });

  it('the rest of the data pass as they are, with the names of the calculation', () => {
    expect(sectionInput({ ...s, track_type: 'no_ballast' })).toMatchObject({ trackType: 'no_ballast', speed: 120, cant: 80, cantDeficiency: 60 });
  });
});

describe('choice of the gauges', () => {
  const c = gauges();
  const width = (name: string, type: 'upper_parts' | 'lower_parts') => findGauge(c, type, name)?.data.lnom;

  it('the nominal width comes from the basic data, also by reference', () => {
    expect(width('G1', 'upper_parts')).toBe(1.435);
    expect(width('G2', 'upper_parts')).toBe(1.435); // by reference to G1
    expect(width('GEA16', 'upper_parts')).toBe(1.668);
    expect(width('GI1', 'lower_parts')).toBe(1.435);
    expect(width('GEI2', 'lower_parts')).toBe(1.668); // by reference to GEI1
    expect(width('GEE10', 'lower_parts')).toBe(1);
  });

  it('the upper-parts ones, all of them; the lower-parts ones, only those of the same width, in collection order', () => {
    expect(upperPartsGauges(c)).toEqual(['G1', 'G2', 'GA', 'GB', 'GC', 'GEA16', 'GEB16', 'GEC16', 'GHE16', 'GEE10', 'GED10', 'BE1']);
    expect(compatibleLowerPartsGauges(c, 'G1')).toEqual(['GI1', 'GI2', 'GI3']);
    expect(compatibleLowerPartsGauges(c, 'GEA16')).toEqual(['GEI1', 'GEI2', 'GEI3']);
    expect(compatibleLowerPartsGauges(c, 'GED10')).toEqual(['GEE10']);
    expect(compatibleLowerPartsGauges(c, 'no exists')).toEqual([]);
  });

  it('two gauges are compatible if they have the same nominal width', () => {
    expect(areCompatible(c, 'G1', 'GI2')).toBe(true);
    expect(areCompatible(c, 'G1', 'GEI1')).toBe(false);
    expect(areCompatible(c, 'G1', 'no exists')).toBe(false);
  });
});

describe('project fresh', () => {
  it('it starts with the limit method, the first upper-parts gauge, the first compatible lower-parts one and the given track parameters', () => {
    expect(fresh()).toEqual({
      schema_version: 4, method: 'limit', upper_parts_gauge: 'G1', lower_parts_gauge: 'GI1', track_parameters: STANDARD, track_gauge_widening: 30, pantograph: true,
      pantograph_data: { country: '', pantograph_head: null, overhead_line: null, electrical_clearance: null, insulated_horns: false },
      oscillations_expression: 'cant', manual_track_displacement: null, attached_obstacles: false, effects_combination: 'no_combination',
      sections: [{ name: 'Section 1', track_type: TRACK_TYPES[0], speed: 0, horizontal_radius: null, cant: 0, cant_deficiency: 0, vertical_radius: null, contact_wire_height: null, overhead_position: 'worst_case' }],
    });
  });

  it('no has problems', () => {
    expect(projectProblems(fresh(), gauges())).toEqual([]);
  });
});

describe('gauges of the project: the lower-parts one is always compatible', () => {
  const c = gauges();

  it('when changing the upper-parts one to another width, the lower-parts one moves to the first compatible one', () => {
    const p = chooseUpperPartsGauge(fresh(), c, 'GEA16');
    expect(p).toMatchObject({ upper_parts_gauge: 'GEA16', lower_parts_gauge: 'GEI1' });
    expect(chooseUpperPartsGauge(p, c, 'GED10')).toMatchObject({ lower_parts_gauge: 'GEE10' });
    expect(chooseUpperPartsGauge(chooseUpperPartsGauge(fresh(), c, 'GED10'), c, 'G1')).toMatchObject({ lower_parts_gauge: 'GI1' });
  });

  it('if the width does not change, the chosen lower-parts one is kept', () => {
    const p = chooseLowerPartsGauge(fresh(), c, 'GI3');
    expect(chooseUpperPartsGauge(p, c, 'GA')).toMatchObject({ upper_parts_gauge: 'GA', lower_parts_gauge: 'GI3' });
  });

  it('only a compatible lower-parts gauge can be chosen, and an upper-parts one that exists', () => {
    expect(codeOf(() => chooseLowerPartsGauge(fresh(), c, 'GEI1'))).toBe('gauge_not_compatible');
    expect(codeOf(() => chooseLowerPartsGauge(fresh(), c, 'G1'))).toBe('gauge_not_compatible');
    expect(codeOf(() => chooseUpperPartsGauge(fresh(), c, 'GI1'))).toBe('gauge_missing');
    expect(codeOf(() => chooseUpperPartsGauge(fresh(), c, 'X'))).toBe('gauge_missing');
  });

  it('correcting leaves a consistent project as it is and fixes one that is not, also if a gauge disappears', () => {
    const p = fresh();
    expect(correctGauges(p, c)).toBe(p);
    expect(correctGauges({ ...p, lower_parts_gauge: 'GEI1' }, c).lower_parts_gauge).toBe('GI1');
    expect(correctGauges({ ...p, upper_parts_gauge: 'deleted' }, c)).toMatchObject({ upper_parts_gauge: 'G1', lower_parts_gauge: 'GI1' });
    const withoutLower = c.filter((g) => g.type !== 'lower_parts');
    expect(correctGauges(p, withoutLower).lower_parts_gauge).toBe('');
  });

  it('if no compatible lower-parts gauge remains, or no upper-parts one, it is said with its own warning', () => {
    const c = gauges();
    const withoutLower = correctGauges(fresh(), c.filter((g) => g.type !== 'lower_parts'));
    expect(projectProblems(withoutLower, c.filter((g) => g.type !== 'lower_parts')).map((p) => [p.code, p.detail])).toEqual([['no_compatible_lower_gauge', 'G1']]);
    const withoutUpper = correctGauges(fresh(), []);
    expect(projectProblems(withoutUpper, []).map((p) => p.code)).toEqual(['no_upper_gauge', 'no_compatible_lower_gauge']);
  });

  it('a project with incompatible gauges, which only a file can bring, is flagged and blocked', () => {
    const broken: InfrastructureProject = { ...fresh(), lower_parts_gauge: 'GEI1' };
    expect(projectProblems(broken, c).map((p) => [p.code, p.detail])).toEqual([['gauges_not_compatible', 'G1/GEI1']]);
    expect(projectProblems({ ...fresh(), upper_parts_gauge: 'X' }, c).map((p) => p.code)).toEqual(['upper_gauge_missing']);
    expect(projectProblems({ ...fresh(), lower_parts_gauge: 'X' }, c).map((p) => p.code)).toEqual(['lower_gauge_missing']);
  });
});

describe('method and track parameter group', () => {
  it('the method is nominal or limit', () => {
    expect(changeMethod(fresh(), 'limit').method).toBe('limit');
    expect(changeMethod(fresh(), 'verification').method).toBe('verification');
    expect(codeOf(() => changeMethod(fresh(), 'other' as never))).toBe('unknown_method');
  });
});

describe('pantograph gauge', () => {
  it('a new project calculates it if the options say so; it is switched on and off with a yes or a no, and anything else is not valid', () => {
    expect(fresh().pantograph).toBe(true);
    expect(newProject(gauges(), STANDARD, 'S', { ...NEW_PROJECT_OPTIONS, pantograph: false }).pantograph).toBe(false);
    expect(changePantograph(fresh(), false).pantograph).toBe(false);
    expect(changePantograph(fresh(), true).pantograph).toBe(true);
    expect(codeOf(() => changePantograph(fresh(), 'yes' as never))).toBe('invalid_value');
  });

  it('the file stores and reads it, and rejects what is not a yes or a no', () => {
    const p = changePantograph(fresh(), true);
    expect(readProject(serializeProject(p))).toEqual({ ok: true, project: p });
    expect(readProject(JSON.stringify({ ...JSON.parse(serializeProject(fresh())), pantograph: 'yes' })).ok).toBe(false);
    expect(projectProblems({ ...fresh(), pantograph: 'yes' as never }, gauges()).map((q) => [q.code, q.where.field])).toEqual([['invalid_value', 'pantograph']]);
  });
});

describe('combination of quasi-static and random effects', () => {
  it('a new project does not combine; that of EN 15273-3:2025 or that of 2014 can be chosen, and no other exists', () => {
    expect(fresh().effects_combination).toBe('no_combination');
    expect(changeCombination(fresh(), 'en_15273_3_2025').effects_combination).toBe('en_15273_3_2025');
    expect(changeCombination(fresh(), 'en_15273_3_2014').effects_combination).toBe('en_15273_3_2014');
    expect(codeOf(() => changeCombination(fresh(), 'other' as never))).toBe('unknown_combination');
  });

  it('the file stores and reads it, and rejects a value that is not in the list', () => {
    const p = changeCombination(fresh(), 'en_15273_3_2014');
    expect(readProject(serializeProject(p))).toEqual({ ok: true, project: p });
    const poor = JSON.stringify({ ...JSON.parse(serializeProject(fresh())), effects_combination: 'other' });
    expect(readProject(poor).ok).toBe(false);
    expect(projectProblems({ ...fresh(), effects_combination: 'other' as never }, gauges()).map((q) => q.code)).toEqual(['unknown_combination']);
  });
});

describe('starting values of a section', () => {
  it('a new section starts straight, with both radii infinite', () => {
    expect(blankSection('S')).toMatchObject({ horizontal_radius: null, vertical_radius: null });
    const p = addSection(fresh(), 'Otra');
    expect(p.sections[1]).toMatchObject({ horizontal_radius: null, vertical_radius: null });
    expect(sectionInput(p.sections[1]!)).toMatchObject({ horizontalRadius: Number.POSITIVE_INFINITY, inside: null, verticalRadius: Number.POSITIVE_INFINITY });
  });
});

describe('sections', () => {
  it('add, duplicate and remove: free names and always at least one', () => {
    const p = addSection(fresh(), 'Section 1');
    expect(p.sections.map((s) => s.name)).toEqual(['Section 1', 'Section 1 2']);
    const d = duplicateSection(writeNumber(p, 0, 'speed', 120), 0);
    expect(d.sections.map((s) => [s.name, s.speed])).toEqual([['Section 1', 120], ['Section 1 3', 120], ['Section 1 2', 0]]);
    expect(freeSectionName(d, 'Otra')).toBe('Otra');
    expect(removeSection(d, 1).sections).toHaveLength(2);
    expect(codeOf(() => removeSection(fresh(), 0))).toBe('last_section');
    expect(codeOf(() => removeSection(fresh(), 5))).toBe('section_missing');
  });

  it('renaming removes spaces and does not accept an empty or repeated name', () => {
    const p = addSection(fresh(), 'B');
    expect(renameSection(p, 1, ' PK 12 ').sections[1]!.name).toBe('PK 12');
    expect(codeOf(() => renameSection(p, 1, '  '))).toBe('section_without_name');
    expect(codeOf(() => renameSection(p, 1, 'Section 1'))).toBe('section_repeated');
    expect(renameSection(p, 0, 'Section 1').sections[0]!.name).toBe('Section 1');
  });

  it('each section has its track and dynamics data, and the others do not change', () => {
    const p = addSection(fresh(), 'B');
    const q = writeRadius(writeNumber(writeTrackType(p, 1, 'no_ballast'), 1, 'cant', 100), 1, 'horizontal_radius', -300);
    expect(q.sections[1]).toMatchObject({ track_type: 'no_ballast', cant: 100, horizontal_radius: -300 });
    expect(q.sections[0]).toEqual(p.sections[0]);
    expect(p.sections[1]!.cant).toBe(0); // the previous project does not change
  });

  it('radii accept null (infinity), and a radius of 0 becomes infinity; numbers, only finite values', () => {
    const p = fresh();
    expect(writeRadius(writeRadius(p, 0, 'vertical_radius', 3000), 0, 'vertical_radius', null).sections[0]!.vertical_radius).toBeNull();
    expect(writeRadius(writeRadius(p, 0, 'horizontal_radius', 400), 0, 'horizontal_radius', 0).sections[0]!.horizontal_radius).toBeNull();
    expect(writeRadius(writeRadius(p, 0, 'vertical_radius', 3000), 0, 'vertical_radius', 0).sections[0]!.vertical_radius).toBeNull();
    expect(writeRadius(p, 0, 'horizontal_radius', -250).sections[0]!.horizontal_radius).toBe(-250);
    expect(codeOf(() => writeRadius(p, 0, 'horizontal_radius', Number.NaN))).toBe('invalid_value');
    expect(codeOf(() => writeNumber(p, 0, 'speed', Number.POSITIVE_INFINITY))).toBe('invalid_value');
    expect(codeOf(() => writeTrackType(p, 0, 'cobblestones'))).toBe('unknown_track_type');
    expect(codeOf(() => writeNumber(p, 0, 'horizontal_radius' as never, 1))).toBe('unknown_field');
  });
});

describe('validation of the sections', () => {
  // a curve: on a straight there can be no cant deficiency
  const having = (change: (p: InfrastructureProject) => InfrastructureProject) => projectProblems(change(writeRadius(fresh(), 0, 'horizontal_radius', 300)), gauges()).map((p) => [p.code, p.where.section, p.where.field]);

  it('flags a negative speed or cant deficiency, in its field, and accepts a negative cant (the body tilted towards the outside)', () => {
    expect(having((p) => writeNumber(p, 0, 'cant', -1))).toEqual([]);
    expect(having((p) => writeNumber(p, 0, 'speed', -1))).toEqual([['negative_value', 0, 'speed']]);
    expect(having((p) => writeNumber(p, 0, 'cant_deficiency', -1))).toEqual([['negative_value', 0, 'cant_deficiency']]);
  });

  it('flags empty or repeated names, a track type that does not exist and a radius of 0, which only a file can bring', () => {
    const p = addSection(fresh(), 'B');
    const poor = { ...p, sections: [{ ...p.sections[0]!, name: ' ', track_type: 'x', horizontal_radius: 0 }, { ...p.sections[1]!, name: 'Section 1' }, { ...p.sections[1]!, name: 'Section 1' }] };
    expect(projectProblems(poor, gauges()).map((q) => [q.code, q.where.section, q.where.field])).toEqual([
      ['section_without_name', 0, 'name'], ['unknown_track_type', 0, 'track_type'], ['zero_radius', 0, 'horizontal_radius'], ['section_repeated', 2, 'name'],
    ]);
  });

  it('a project without sections is flagged', () => {
    expect(projectProblems({ ...fresh(), sections: [] }, gauges()).map((p) => p.code)).toEqual(['no_sections']);
  });

  it('a value that is not finite, which only a file can bring, is flagged', () => {
    const p = fresh();
    const poor = { ...p, sections: [{ ...p.sections[0]!, speed: Number.NaN, vertical_radius: Number.POSITIVE_INFINITY }] };
    expect(projectProblems(poor, gauges()).map((q) => [q.code, q.where.field])).toEqual([['invalid_value', 'speed'], ['invalid_value', 'vertical_radius']]);
  });
});

describe('project file', () => {
  const large = (): InfrastructureProject => {
    let p = chooseUpperPartsGauge(changeMethod(fresh(), 'limit'), gauges(), 'GEA16');
    p = writeRadius(p, 0, 'vertical_radius', null); // the first section, with infinite vertical radius (null)
    for (let i = 2; i <= 100; i++) p = writeRadius(writeNumber(addSection(p, `Section ${i}`), i - 1, 'speed', i), i - 1, 'horizontal_radius', i % 2 ? i * 10 : -i * 10);
    return p;
  };

  it('it is read again the same, also with a hundred sections and with infinite radii (null)', () => {
    const p = large();
    expect(p.sections).toHaveLength(100);
    expect(readProject(serializeProject(p))).toEqual({ ok: true, project: p });
    expect(serializeProject(p)).toContain('"vertical_radius": null');
  });

  it('only the current version is read, and unknown keys and invalid shapes are rejected', () => {
    const json = JSON.parse(serializeProject(fresh()));
    expect(readProject('{').ok).toBe(false);
    expect(readProject(JSON.stringify({ ...json, schema_version: 2 }))).toEqual({ ok: false, errors: [{ code: 'older_format', savedWith: null }] });
    expect(readProject(JSON.stringify({ ...json, other: 1 }))).toEqual({ ok: false, errors: [{ code: 'unknown_key', jsonPath: '$.other' }] });
    expect(readProject(JSON.stringify({ ...json, method: 'other' })).ok).toBe(false);
    const odd = { ...json, sections: [{ ...json.sections[0], speed: 'rápido' }] };
    expect(readProject(JSON.stringify(odd))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.sections[0].speed', expected: 'number' }] });
  });

  it('the file stores only user data, without results', () => {
    expect(Object.keys(JSON.parse(serializeProject(fresh())))).toEqual(['schema_version', 'method', 'upper_parts_gauge', 'lower_parts_gauge', 'track_parameters', 'track_gauge_widening', 'pantograph', 'pantograph_data', 'oscillations_expression', 'manual_track_displacement', 'attached_obstacles', 'effects_combination', 'sections']);
  });

  it('it carries the complete copy of its track parameters, without the override of T_voie, and their errors come with their path', () => {
    const p = { ...fresh(), manual_track_displacement: 40 };
    const json = JSON.parse(serializeProject(p));
    expect(json.track_parameters).toEqual(STANDARD);
    json.track_parameters.safety.pantograph_k = 'x';
    expect(readProject(JSON.stringify(json))).toEqual({ ok: false, errors: [{ code: 'invalid_shape', jsonPath: '$.track_parameters.safety.pantograph_k', expected: 'number' }] });
  });

  it('the double extension is .infra.json', () => {
    expect(withInfrastructureExtension('obra')).toBe('obra.infra.json');
    expect(withInfrastructureExtension('obra.json')).toBe('obra.infra.json');
    expect(withInfrastructureExtension('obra.infra.json')).toBe('obra.infra.json');
  });
});

describe('project on other libraries', () => {
  it('the gauges that are missing are replaced, and it is known which ones', () => {
    const p: InfrastructureProject = { ...fresh(), upper_parts_gauge: 'Mine' };
    const corrected = correctGauges(p, gauges());
    expect(replacedGauges(p, corrected)).toEqual([{ from: 'Mine', to: upperPartsGauges(gauges())[0] }]);
    expect(replacedGauges(corrected, corrected)).toEqual([]);
  });

  const other = { ...STANDARD, safety: { ...STANDARD.safety, pantograph_k: STANDARD.safety.pantograph_k + 1 } };
  const collection = (...groups: (typeof STANDARD)[]) => ({ ...DEFAULT_COLLECTION, groups });

  it('the track parameters of the project may be in the collection, with their name or with another one', () => {
    expect(linkWithCollection(structuredClone(STANDARD), DEFAULT_COLLECTION)).toEqual({ kind: 'same', group: STANDARD });
    expect(linkWithCollection({ ...STANDARD, name: 'mine' }, DEFAULT_COLLECTION)).toEqual({ kind: 'other_name', group: STANDARD });
  });

  it('or another group may have their name and other values, or they may be missing', () => {
    expect(linkWithCollection(other, DEFAULT_COLLECTION)).toMatchObject({ kind: 'conflict', group: STANDARD, differences: [{ kind: 'pantograph_k' }] });
    expect(linkWithCollection({ ...other, name: 'mine' }, DEFAULT_COLLECTION)).toEqual({ kind: 'missing' });
  });

  it('identical values prevail over the name: if they are there with another name, there is no conflict', () => {
    const renamed = { ...other, name: 'standard 2' };
    expect(linkWithCollection(other, collection(STANDARD, renamed))).toEqual({ kind: 'other_name', group: renamed });
  });

  it('choosing a group copies it into the project', () => {
    expect(changeTrackParameters(fresh(), other).track_parameters).toEqual(other);
  });
});
