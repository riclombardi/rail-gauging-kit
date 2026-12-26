// The default files, for the tests: the groups of the track parameter collection and the starting options.
import { readFileSync } from 'node:fs';
import { readCollection } from '../src/core/trackParameters/file';
import type { TrackParameterCollection } from '../src/core/trackParameters/model';
import { readStartingSettings, type Settings } from '../src/web/settings/store';

const reading = readCollection(readFileSync(new URL('../defaultdata/default.track.json', import.meta.url), 'utf8'));
if (!reading.ok) throw new Error(JSON.stringify(reading.errors));
export const DEFAULT_COLLECTION: TrackParameterCollection = reading.collection;
export const STANDARD = DEFAULT_COLLECTION.groups[0]!;

const starting = readStartingSettings(readFileSync(new URL('../defaultdata/default.settings.json', import.meta.url), 'utf8'));
if (!starting?.ok) throw new Error(JSON.stringify(starting));
export const STARTING_SETTINGS: Settings = starting.settings;
export const NEW_PROJECT_OPTIONS = STARTING_SETTINGS.new_project;
