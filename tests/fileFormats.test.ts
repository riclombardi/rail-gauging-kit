import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readGaugeCollection, serializeGaugeCollection } from '../src/core/gauges/file';
import { newProject } from '../src/core/infrastructure/edit';
import { readProject, serializeProject } from '../src/core/infrastructure/file';
import { openFormat, withSavedVersion } from '../src/core/jsonFile';
import { readCollection, serializeCollection } from '../src/core/trackParameters/file';
import { DEFAULT_COLLECTION, NEW_PROJECT_OPTIONS, STANDARD } from './defaultFiles';

const file = (contents: object) => JSON.stringify(contents);

describe('format of the files', () => {
  it('if it matches, the file is read whichever version saved it, or if it does not say', () => {
    for (const saved of [{}, { saved_with: '0.0.1' }, { saved_with: '9.9.9' }, { saved_with: 5 }]) {
      expect(openFormat(file({ schema_version: 4, ...saved, sections: [] }), 4, 'sections')).toEqual({ ok: true, contents: { schema_version: 4, sections: [] } });
    }
  });

  it('if it does not, it is said whether it is earlier or later, and which version saved it', () => {
    expect(openFormat(file({ schema_version: 3, saved_with: '0.2.14', sections: [] }), 4, 'sections')).toEqual({ ok: false, errors: [{ code: 'older_format', savedWith: '0.2.14' }] });
    expect(openFormat(file({ schema_version: 5, sections: [] }), 4, 'sections')).toEqual({ ok: false, errors: [{ code: 'newer_format', savedWith: null }] });
  });

  it('a file of another kind is not taken for one of another format', () => {
    for (const contents of [{ schema_version: 5, groups: [] }, { sections: [] }, [], null]) expect(openFormat(file(contents as object), 4, 'sections')).toEqual({ ok: false, errors: [{ code: 'not_recognised' }] });
    expect(openFormat('{', 4, 'sections')).toEqual({ ok: false, errors: [{ code: 'invalid_json' }] });
    expect(readGaugeCollection(serializeCollection(DEFAULT_COLLECTION))).toEqual({ ok: false, errors: [{ code: 'not_recognised' }] });
  });

  it('projects and collections are read the same after noting down the version that saves them', () => {
    const project = newProject([], STANDARD, 'S', NEW_PROJECT_OPTIONS);
    const text = withSavedVersion(serializeProject(project), '0.2.14');
    expect(Object.keys(JSON.parse(text)).slice(0, 2)).toEqual(['schema_version', 'saved_with']);
    expect(readProject(text)).toEqual({ ok: true, project });
    expect(readCollection(withSavedVersion(serializeCollection(DEFAULT_COLLECTION), '0.2.14'))).toEqual({ ok: true, collection: DEFAULT_COLLECTION });
    const gauges = readGaugeCollection(readFileSync(new URL('../DefaultData/default.gauge.json', import.meta.url), 'utf8'));
    if (!gauges.ok) throw new Error(JSON.stringify(gauges.errors));
    expect(readGaugeCollection(withSavedVersion(serializeGaugeCollection(gauges.collection), '0.2.14'))).toEqual(gauges);
  });
});
