// The default files, which the application reads at startup: the starting options and the collections it opens. They are in the folder `DefaultData` of
// the application, installed with it and replaced by each update.
import { readGaugeCollection } from '../core/gauges/file';
import type { GaugeCollection } from '../core/gauges/model';
import { readOverheadCollection } from '../core/overhead/file';
import type { OverheadCollection } from '../core/overhead/model';
import { readCollection } from '../core/trackParameters/file';
import type { TrackParameterCollection } from '../core/trackParameters/model';
import { isPlatformError, type Platform, type ProgramFile } from '../platform/platform';
import { el } from './dom';
import { fileErrorText } from './files';
import { t } from './i18n/i18n';
import { readStartingSettings, type Settings } from './settings/store';

export const DEFAULT_GAUGES = 'default.gauge.json';
export const DEFAULT_TRACK = 'default.track.json';
export const DEFAULT_OVERHEAD = 'default.overhead.json';
export const DEFAULT_SETTINGS = 'default.settings.json';

/** The application cannot start without this file. */
export interface DefaultFailure {
  ok: false;
  file: string;
  reason: string;
}
type Reading = Pick<Platform, 'readProgramFile'>;

/** Reads a file and turns its text into its content; `parse` gives the reason if it cannot. */
async function readDefault<T>(platform: Reading, file: ProgramFile, name: string, parse: (text: string) => { content: T } | { reason: string }): Promise<{ ok: true; content: T } | DefaultFailure> {
  try {
    const text = await platform.readProgramFile(file);
    const result = text === null ? { reason: t('startup.missing') } : parse(text);
    return 'content' in result ? { ok: true, content: result.content } : { ok: false, file: name, reason: result.reason };
  } catch (e) {
    return { ok: false, file: name, reason: t('file.couldNotRead', { detail: isPlatformError(e) ? e.detail : String(e) }) };
  }
}

export const readDefaultSettings = (platform: Reading): Promise<{ ok: true; content: Settings } | DefaultFailure> =>
  readDefault(platform, 'default_settings', DEFAULT_SETTINGS, (text) => {
    const reading = readStartingSettings(text);
    if (reading === null) return { reason: t('file.invalid_json') };
    return reading.ok ? { content: reading.settings } : { reason: t('startup.optionsMissing', { options: reading.missing.join(', ') }) };
  });

export type DefaultCollections = { ok: true; gauges: GaugeCollection; trackParameters: TrackParameterCollection; overhead: OverheadCollection };

export async function readDefaultCollections(platform: Reading): Promise<DefaultCollections | DefaultFailure> {
  const gauges = await readDefault(platform, 'default_gauges', DEFAULT_GAUGES, (text) => {
    const reading = readGaugeCollection(text);
    return reading.ok ? { content: reading.collection } : { reason: reading.errors.map(fileErrorText).join(' ') };
  });
  if (!gauges.ok) return gauges;
  const track = await readDefault(platform, 'default_track', DEFAULT_TRACK, (text) => {
    const reading = readCollection(text);
    if (!reading.ok) return { reason: reading.errors.map(fileErrorText).join(' ') };
    // the projects take their track parameters from the first group
    return reading.collection.groups.length > 0 ? { content: reading.collection } : { reason: t('problems.no_groups') };
  });
  if (!track.ok) return track;
  const overhead = await readDefault(platform, 'default_overhead', DEFAULT_OVERHEAD, (text) => {
    const reading = readOverheadCollection(text);
    return reading.ok ? { content: reading.collection } : { reason: reading.errors.map(fileErrorText).join(' ') };
  });
  return overhead.ok ? { ok: true, gauges: gauges.content, trackParameters: track.content, overhead: overhead.content } : overhead;
}

/** What is seen in place of the application if it cannot start without one of its files. */
export function paintStartupFailure(root: HTMLElement, failure: DefaultFailure): void {
  root.append(el('main', { class: 'content', role: 'alert' },
    el('h1', {}, t('startup.title')),
    el('p', {}, t('startup.file', { file: failure.file })),
    el('p', {}, failure.reason),
    el('p', {}, t('startup.reinstall'))));
}
