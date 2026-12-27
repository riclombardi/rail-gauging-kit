// Interface startup. The desktop application uses the Tauri platform; in a browser, a platform without files that serves to develop and test the
// interface. The build for the desktop application (`__DESKTOP__`) leaves the browser one out, and with it its copy of the default files.
import type { GaugeCollection } from '../core/gauges/model';
import { resolveGauge, type ResolvedGauge } from '../core/gauges/resolved';
import { browserPlatform } from '../platform/browser';
import { inTauri, tauriPlatform } from '../platform/tauri';
import { AboutSection } from './about/about';
import { Application } from './application';
import { DEFAULT_GAUGES, DEFAULT_OVERHEAD, DEFAULT_TRACK, paintStartupFailure, readDefaultCollections, readDefaultSettings, type DefaultCollections } from './defaults';
import { WorkingFolder } from './folders';
import { SettingsSection } from './settings/settings';
import { SettingsStore, type Settings } from './settings/store';
import './styles.css';
import { setLanguage, t, type Language } from './i18n/i18n';
import { GaugeEditor, initialGaugeState } from './gauges/editor';
import { InfrastructureEditor, initialInfrastructureState, type InfrastructureSources } from './infrastructure/editor';
import { OverheadEditor, initialOverheadState } from './overhead/editor';
import { showNotice } from './notice';
import { addToCollection } from './trackParameters/addGroup';
import { TrackParameterEditor, initialEditorState } from './trackParameters/editor';
import { aboutIcon, settingsIcon, gaugesIcon, infrastructureIcon, overheadIcon, trackParametersIcon } from './sections/icons';
import type { Mode } from './mode';
import { announceUpdate } from './updates/dialog';
import { Updates } from './updates/updates';
import { applyTheme, windowTheme, type Theme } from './theme';

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found;
}
const root = element('app');

const desktop = __DESKTOP__ || inTauri();
const platform = desktop ? tauriPlatform() : browserPlatform(() => ({ yes: t('questions.yes'), no: t('questions.no') }));

function showTheme(theme: Theme): void {
  applyTheme(theme);
  platform.setWindowTheme(windowTheme(theme));
}

function start(settings: SettingsStore, defaults: DefaultCollections): void {
  const editorState = initialEditorState(defaults.trackParameters, DEFAULT_TRACK);
  const gaugeState = initialGaugeState(defaults.gauges, DEFAULT_GAUGES);
  const overheadState = initialOverheadState(defaults.overhead, DEFAULT_OVERHEAD);
  const mode = () => settings.value.mode;
  const changeMode = (fresh: Mode) => settings.change({ mode: fresh });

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
    overhead: () => overheadState.history.value,
    // what is added can only be edited and saved in the experimental mode
    async addTrackParameters(group) {
      const added = await addToCollection(editorState, platform, group);
      if (added.ok) changeMode('experimental');
      return added;
    },
    mode,
  };
  const newProjectOptions = () => settings.value.new_project;
  const infrastructureState = initialInfrastructureState(infrastructureSources.gauges(), defaults.trackParameters.groups[0]!, newProjectOptions(), defaults.overhead);

  const workingFolder = new WorkingFolder(platform, () => settings.value.last_folder, (folder) => settings.change({ last_folder: folder }));

  const updates = new Updates({
    platform,
    preferences: () => settings.value.updates,
    store: (preferences) => settings.change({ updates: preferences }),
    now: () => new Date(),
    announce: (update, withReminders) => announceUpdate(update, withReminders, () => application.canClose()),
  });

  const application: Application = new Application(root, platform, [
    { id: 'infrastructure', text: 'sections.infrastructure', icon: infrastructureIcon, separatorAfter: true, create: (c) => new InfrastructureEditor(c, platform, infrastructureState, infrastructureSources, newProjectOptions, workingFolder) },
    { id: 'trackParameters', text: 'sections.trackParameters', icon: trackParametersIcon, create: (c) => new TrackParameterEditor(c, platform, editorState, mode) },
    { id: 'gauges', text: 'sections.gauges', icon: gaugesIcon, create: (c) => new GaugeEditor(c, platform, gaugeState, mode) },
    { id: 'overhead', text: 'sections.overhead', icon: overheadIcon, create: (c) => new OverheadEditor(c, platform, overheadState) },
    { id: 'settings', text: 'sections.settings', icon: settingsIcon, separatorAfter: true, create: (c) => new SettingsSection(c, {
      onLanguageChange: (i) => application.changeLanguage(i),
      theme: () => settings.value.theme,
      mode,
      newProjectOptions,
      onNewProjectOptionsChange: (o) => settings.change({ new_project: o }),
      onModeChange: changeMode,
      onThemeChange: (x) => {
        settings.change({ theme: x });
        showTheme(x);
      },
      version: () => platform.version(),
      automaticUpdates: () => updates.automatic,
      onAutomaticUpdatesChange: (automatic) => {
        updates.setAutomatic(automatic);
        if (desktop) void updates.review();
      },
      searchUpdates: () => updates.searchNow(),
    }) },
    { id: 'about', text: 'sections.about', icon: aboutIcon, detail: async () => `v${await platform.version()}`, create: (c) => new AboutSection(c, () => platform.version()) },
  ], (language: Language) => settings.change({ language }));
  application.mount();
  // In a browser there is nothing to update: there the search, simulated, is only made from the settings.
  if (desktop) updates.start();
}

async function startWith(starting: Settings): Promise<void> {
  const settings = await SettingsStore.load(platform, starting, (failure, detail) => showNotice(t(`settings.${failure}`, { detail })));
  setLanguage(settings.value.language);
  showTheme(settings.value.theme);
  const defaults = await readDefaultCollections(platform);
  if (defaults.ok) start(settings, defaults);
  else paintStartupFailure(root, defaults);
  settings.reportUnreadable();
}

const starting = await readDefaultSettings(platform);
if (starting.ok) await startWith(starting.content);
else paintStartupFailure(root, starting);
