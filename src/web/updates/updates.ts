// Search for updates: the automatic one, once a day, and the one asked for in the settings. It knows nothing of the DOM or of Tauri: the platform,
// the storage, the clock and the window that announces the version are supplied from outside.
import type { AvailableUpdate, Platform } from '../../platform/platform';
import { isAnnounced, isCheckDue, postpone, recordCheck, type Reminder, type UpdatePreferences } from './schedule';

/** How often it looks at whether a check is due, for when the application stays open for days or there was no connection. */
const REVIEW_INTERVAL = 30 * 60 * 1000;

export type SearchResult = 'announced' | 'up_to_date' | 'failed';

export interface UpdateSurroundings {
  platform: Pick<Platform, 'checkUpdate'>;
  /** The stored preferences, and how they are stored. */
  preferences(): UpdatePreferences;
  store(preferences: UpdatePreferences): void;
  now(): Date;
  /**
   * Announces the version and, if the user wants, installs it, which closes the application. It gives the reminder chosen, or null if the window
   * was closed without reminders on offer.
   */
  announce(update: AvailableUpdate, withReminders: boolean): Promise<Reminder | null>;
}

export class Updates {
  private busy = false;

  constructor(private readonly around: UpdateSurroundings) {}

  private get preferences(): UpdatePreferences {
    return this.around.preferences();
  }

  get automatic(): boolean {
    return this.preferences.automatic;
  }

  setAutomatic(automatic: boolean): void {
    this.around.store({ ...this.preferences, automatic });
  }

  /** Starts the automatic search. */
  start(): void {
    void this.review();
    setInterval(() => void this.review(), REVIEW_INTERVAL);
  }

  /** Looks for updates if it is time to. Without a connection it says nothing, and the next review tries again. */
  async review(): Promise<void> {
    if (this.busy || !isCheckDue(this.preferences, this.around.now())) return;
    // it may have been switched off while waiting for the answer
    await this.search((update) => this.preferences.automatic && isAnnounced(this.preferences, update.version));
  }

  /** The search asked for by the user: it announces any later version, also a postponed or skipped one. Null if another one is under way. */
  async searchNow(): Promise<SearchResult | null> {
    return this.busy ? null : this.search(() => true);
  }

  private async search(isWanted: (update: AvailableUpdate) => boolean): Promise<SearchResult> {
    this.busy = true;
    try {
      let update: AvailableUpdate | null;
      try {
        update = await this.around.platform.checkUpdate();
      } catch {
        return 'failed';
      }
      this.around.store(recordCheck(this.preferences, this.around.now()));
      if (update === null || !isWanted(update)) return 'up_to_date';
      const reminder = await this.around.announce(update, this.preferences.automatic);
      if (reminder !== null) this.around.store(postpone(this.preferences, reminder, update.version, this.around.now()));
      return 'announced';
    } finally {
      this.busy = false;
    }
  }
}
