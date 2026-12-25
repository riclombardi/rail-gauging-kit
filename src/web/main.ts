// Interface startup. Inside the desktop application it uses the Tauri platform; in a browser, a platform without files that serves to develop and
// test the interface.
import exampleGauges from '../../data/default.gauge.json';
import example from '../../data/default.track.json';
import { readGaugeCollection } from '../core/gauges/file';
import type { GaugeCollection } from '../core/gauges/model';
import { resolveGauge, type ResolvedGauge } from '../core/gauges/resolved';
import { readCollection } from '../core/trackParameters/file';
import { browserPlatform } from '../platform/browser';
import { inTauri, tauriPlatform } from '../platform/tauri';
import { Application } from './application';
import { SettingsSection } from './settings/settings';
import './styles.css';
import { setLanguage, isLanguage, t, type Language } from './i18n/i18n';
import { GaugeEditor, initialGaugeState } from './gauges/editor';
import { InfrastructureEditor, initialInfrastructureState, type InfrastructureSources } from './infrastructure/editor';
import { addToCollection } from './trackParameters/addGroup';
import { TrackParameterEditor, initialEditorState } from './trackParameters/editor';
import { settingsIcon, gaugesIcon, infrastructureIcon, trackParametersIcon } from './sections/icons';
import { isMode, type Mode } from './mode';
import { readNewProjectOptions, serializeNewProjectOptions, type NewProjectOptions } from '../core/infrastructure/newProjectOptions';
import { announceUpdate } from './updates/dialog';
import { Updates } from './updates/updates';
import { applyTheme, isTheme, windowTheme, type Theme } from './theme';

const reading = readCollection(JSON.stringify(example));
if (!reading.ok) throw new Error(`The example collection is not valid: ${JSON.stringify(reading.errors)}`);

const gaugeReading = readGaugeCollection(JSON.stringify(exampleGauges));
if (!gaugeReading.ok) throw new Error(`The example gauge collection is not valid: ${JSON.stringify(gaugeReading.errors)}`);

const root = document.getElementById('app');
if (!root) throw new Error('Missing element #app');

// The language and the theme chosen in the settings are stored in the window storage, which may not be available: then the starting ones are used
// (Spanish and the system theme).
const LANGUAGE_KEY = 'rail-gauging-kit.language';
const THEME_KEY = 'rail-gauging-kit.theme';
const MODE_KEY = 'rail-gauging-kit.mode';
const NEW_PROJECT_KEY = 'rail-gauging-kit.newProject';
const UPDATES_KEY = 'rail-gauging-kit.updates';
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* no storage: the change lasts until closing */
  }
}
const savedLanguage = readStored(LANGUAGE_KEY);
if (savedLanguage && isLanguage(savedLanguage)) setLanguage(savedLanguage);
const savedTheme = readStored(THEME_KEY);
let theme: Theme = savedTheme && isTheme(savedTheme) ? savedTheme : 'system';
const savedMode = readStored(MODE_KEY);
// With no stored choice, the normal mode: the libraries read-only.
let mode: Mode = savedMode && isMode(savedMode) ? savedMode : 'normal';
const currentMode = () => mode;
function changeMode(fresh: Mode): void {
  mode = fresh;
  save(MODE_KEY, fresh);
}

const platform = inTauri() ? tauriPlatform() : browserPlatform(() => ({ yes: t('questions.yes'), no: t('questions.no') }));
const editorState = initialEditorState(reading.collection, 'default.track.json');
const gaugeState = initialGaugeState(gaugeReading.collection, 'default.gauge.json');

// The infrastructure gauge takes the libraries as they are in memory in their editors, with the unsaved changes. The gauges are resolved once for
// each version of the collection (edits return new collections, and identity says when it changed).
let resolvedGauges: { collection: GaugeCollection; resolved: readonly ResolvedGauge[] } | null = null;
const infrastructureSources: InfrastructureSources = {
  gauges: () => {
    const collection = gaugeState.history.value;
    if (resolvedGauges?.collection !== collection) resolvedGauges = { collection, resolved: collection.gauges.flatMap((_, i) => resolveGauge(collection, i) ?? []) };
    return resolvedGauges.resolved;
  },
  trackParameters: () => editorState.history.value,
  // what is added can only be edited and saved in the experimental mode
  async addTrackParameters(group) {
    const added = await addToCollection(editorState, platform, group);
    if (added.ok) changeMode('experimental');
    return added;
  },
  mode: currentMode,
};
// the options a new project starts with, from the settings
let newProjectOptions: NewProjectOptions = readNewProjectOptions(readStored(NEW_PROJECT_KEY));
const infrastructureState = initialInfrastructureState(infrastructureSources.gauges(), reading.collection.groups[0]!, newProjectOptions);

function changeTheme(fresh: Theme): void {
  theme = fresh;
  applyTheme(theme);
  platform.setWindowTheme(windowTheme(theme));
}
changeTheme(theme);

const updates = new Updates({
  platform,
  readStored: () => readStored(UPDATES_KEY),
  store: (text) => save(UPDATES_KEY, text),
  now: () => new Date(),
  announce: (update, withReminders) => announceUpdate(update, withReminders, () => application.canClose()),
});

const application: Application = new Application(root, platform, [
  { id: 'infrastructure', text: 'sections.infrastructure', icon: infrastructureIcon, separatorAfter: true, create: (c) => new InfrastructureEditor(c, platform, infrastructureState, infrastructureSources, () => newProjectOptions) },
  { id: 'trackParameters', text: 'sections.trackParameters', icon: trackParametersIcon, create: (c) => new TrackParameterEditor(c, platform, editorState, currentMode) },
  { id: 'gauges', text: 'sections.gauges', icon: gaugesIcon, create: (c) => new GaugeEditor(c, platform, gaugeState, currentMode) },
  { id: 'settings', text: 'sections.settings', icon: settingsIcon, create: (c) => new SettingsSection(c, {
    onLanguageChange: (i) => application.changeLanguage(i),
    theme: () => theme,
    mode: currentMode,
    newProjectOptions: () => newProjectOptions,
    onNewProjectOptionsChange: (o) => {
      newProjectOptions = o;
      save(NEW_PROJECT_KEY, serializeNewProjectOptions(o));
    },
    onModeChange: changeMode,
    onThemeChange: (x) => {
      save(THEME_KEY, x);
      changeTheme(x);
    },
    version: () => platform.version(),
    automaticUpdates: () => updates.automatic,
    onAutomaticUpdatesChange: (automatic) => {
      updates.setAutomatic(automatic);
      if (inTauri()) void updates.review();
    },
    searchUpdates: () => updates.searchNow(),
  }) },
], (i: Language) => save(LANGUAGE_KEY, i));
application.mount();
// In a browser there is nothing to update: there the search, simulated, is only made from the settings.
if (inTauri()) updates.start();
