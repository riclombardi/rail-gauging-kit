// When to look for updates and which ones to announce: pure functions over the stored choices. Days are calendar days in local time
// ('2026-03-09'), not periods of 24 hours: «tomorrow» starts at midnight.

export interface UpdatePreferences {
  /** Does the application look for new versions on its own? */
  readonly automatic: boolean;
  /** Day of the last check that got an answer. */
  readonly lastCheck: string | null;
  /** Until this day nothing is announced, whichever the version. */
  readonly remindOn: string | null;
  /** Version not to be announced again; later ones are. */
  readonly skippedVersion: string | null;
}

export const INITIAL_PREFERENCES: UpdatePreferences = { automatic: true, lastCheck: null, remindOn: null, skippedVersion: null };

export const REMINDERS = ['tomorrow', 'week', 'skip'] as const;
export type Reminder = (typeof REMINDERS)[number];

const DAYS_IN_WEEK = 7;

const twoDigits = (n: number) => String(n).padStart(2, '0');

/** The local calendar day of an instant, `days` later. */
export function localDay(now: Date, days = 0): string {
  // Through the calendar and not by adding hours, because the days of a clock change do not have 24. At noon, which exists every day.
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return `${d.getFullYear()}-${twoDigits(d.getMonth() + 1)}-${twoDigits(d.getDate())}`;
}

/** Is a reminder still pending? One further away than any that can be chosen comes from a wrong system clock, and is ignored. */
function isPostponed(p: UpdatePreferences, now: Date): boolean {
  return p.remindOn !== null && localDay(now) < p.remindOn && p.remindOn <= localDay(now, DAYS_IN_WEEK);
}

/** Is it time to look for updates? Once per calendar day, and not while a reminder is pending. */
export function isCheckDue(p: UpdatePreferences, now: Date): boolean {
  return p.automatic && p.lastCheck !== localDay(now) && !isPostponed(p, now);
}

/** Is version `a` later than `b`? Both are three numbers. */
export function isLater(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Is this version announced on its own? Not the skipped one, nor earlier ones. */
export function isAnnounced(p: UpdatePreferences, version: string): boolean {
  return p.skippedVersion === null || isLater(version, p.skippedVersion);
}

export const recordCheck = (p: UpdatePreferences, now: Date): UpdatePreferences => ({ ...p, lastCheck: localDay(now) });

const POSTPONE: Record<Reminder, (p: UpdatePreferences, version: string, now: Date) => UpdatePreferences> = {
  tomorrow: (p, _, now) => ({ ...p, remindOn: localDay(now, 1) }),
  week: (p, _, now) => ({ ...p, remindOn: localDay(now, DAYS_IN_WEEK) }),
  skip: (p, version) => ({ ...p, remindOn: null, skippedVersion: version }),
};

export function postpone(p: UpdatePreferences, reminder: Reminder, version: string, now: Date): UpdatePreferences {
  return POSTPONE[reminder](p, version, now);
}

const matching = (x: unknown, pattern: RegExp) => (typeof x === 'string' && pattern.test(x) ? x : null);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VERSION = /^\d+\.\d+\.\d+$/;

/** The stored preferences; whatever is missing or not valid takes its starting value. */
export function readPreferences(text: string | null): UpdatePreferences {
  let data: unknown;
  try {
    data = JSON.parse(text ?? '');
  } catch {
    return INITIAL_PREFERENCES;
  }
  if (typeof data !== 'object' || data === null) return INITIAL_PREFERENCES;
  const d = data as Record<string, unknown>;
  return {
    automatic: typeof d.automatic === 'boolean' ? d.automatic : INITIAL_PREFERENCES.automatic,
    lastCheck: matching(d.lastCheck, DAY),
    remindOn: matching(d.remindOn, DAY),
    skippedVersion: matching(d.skippedVersion, VERSION),
  };
}
