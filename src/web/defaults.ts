// The default collections, which the application opens at startup: two files of its folder, installed with it and replaced by each update.
import { readGaugeCollection } from '../core/gauges/file';
import type { GaugeCollection } from '../core/gauges/model';
import { readCollection } from '../core/trackParameters/file';
import type { TrackParameterCollection } from '../core/trackParameters/model';
import { isPlatformError, type Platform, type ProgramFile } from '../platform/platform';
import { el } from './dom';
import { fileErrorText } from './files';
import { t } from './i18n/i18n';

export const DEFAULT_GAUGES = 'default.gauge.json';
export const DEFAULT_TRACK = 'default.track.json';

export type Defaults = { ok: true; gauges: GaugeCollection; trackParameters: TrackParameterCollection } | { ok: false; file: string; reason: string };

export async function readDefaults(platform: Pick<Platform, 'readProgramFile'>): Promise<Defaults> {
  const read = async (file: ProgramFile) => {
    try {
      return (await platform.readProgramFile(file)) ?? { reason: t('startup.missing') };
    } catch (e) {
      return { reason: t('file.couldNotRead', { detail: isPlatformError(e) ? e.detail : String(e) }) };
    }
  };
  const gaugeText = await read('default_gauges');
  if (typeof gaugeText !== 'string') return { ok: false, file: DEFAULT_GAUGES, ...gaugeText };
  const trackText = await read('default_track');
  if (typeof trackText !== 'string') return { ok: false, file: DEFAULT_TRACK, ...trackText };
  const gauges = readGaugeCollection(gaugeText);
  if (!gauges.ok) return { ok: false, file: DEFAULT_GAUGES, reason: gauges.errors.map(fileErrorText).join(' ') };
  const track = readCollection(trackText);
  if (!track.ok) return { ok: false, file: DEFAULT_TRACK, reason: track.errors.map(fileErrorText).join(' ') };
  // the projects take their track parameters from the first group
  if (track.collection.groups.length === 0) return { ok: false, file: DEFAULT_TRACK, reason: t('problems.no_groups') };
  return { ok: true, gauges: gauges.collection, trackParameters: track.collection };
}

/** What is seen in place of the application if it cannot start without one of its files. */
export function paintStartupFailure(root: HTMLElement, failure: Defaults & { ok: false }, openFolder: () => void): void {
  const button = el('button', { type: 'button' }, t('settings.openFolder'));
  button.addEventListener('click', openFolder);
  root.append(el('main', { class: 'content startup-failure', role: 'alert' },
    el('h1', {}, t('startup.title')),
    el('p', {}, t('startup.file', { file: failure.file })),
    el('p', {}, failure.reason),
    el('p', {}, t('startup.reinstall')),
    button));
}
