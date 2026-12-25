// The groups of the default track parameter collection, for the tests that need the track parameters of a project.
import { readFileSync } from 'node:fs';
import { readCollection } from '../src/core/trackParameters/file';
import type { TrackParameterCollection } from '../src/core/trackParameters/model';

const reading = readCollection(readFileSync(new URL('../data/default.track.json', import.meta.url), 'utf8'));
if (!reading.ok) throw new Error(JSON.stringify(reading.errors));
export const DEFAULT_COLLECTION: TrackParameterCollection = reading.collection;
export const STANDARD = DEFAULT_COLLECTION.groups[0]!;
