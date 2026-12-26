// When to look for updates and which ones to announce: pure functions over the stored choices. Days are calendar days in local time
// ('2026-03-09'), not periods of 24 hours: «tomorrow» starts at midnight.

export interface UpdatePreferences {
  /** Does the application look for new versions on its own? */
  readonly automatic: boolean;
  /** Day of the last check that got an answer. */
  readonly last_check: string | null;
  /** Until this day nothing is announced, whichever the version. */
  readonly remind_on: string | null;
  /** Version not to be announced again; later ones are. */
  readonly skipped_version: string | null;
}

/** Nothing checked, postponed or skipped yet. */
export const NO_HISTORY: Omit<UpdatePreferences, 'automatic'> = { last_check: null, remind_on: null, skipped_version: null };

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
  return p.remind_on !== null && localDay(now) < p.remind_on && p.remind_on <= localDay(now, DAYS_IN_WEEK);
}

/** Is it time to look for updates? Once per calendar day, and not while a reminder is pending. */
export function isCheckDue(p: UpdatePreferences, now: Date): boolean {
  return p.automatic && p.last_check !== localDay(now) && !isPostponed(p, now);
}

/** Is version `a` later than `b`? Both are three numbers. */
export function isLater(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Is this version announced on its own? Not the skipped one, nor earlier ones. */
export function isAnnounced(p: UpdatePreferences, version: string): boolean {
  return p.skipped_version === null || isLater(version, p.skipped_version);
}

export const recordCheck = (p: UpdatePreferences, now: Date): UpdatePreferences => ({ ...p, last_check: localDay(now) });

const POSTPONE: Record<Reminder, (p: UpdatePreferences, version: string, now: Date) => UpdatePreferences> = {
  tomorrow: (p, _, now) => ({ ...p, remind_on: localDay(now, 1) }),
  week: (p, _, now) => ({ ...p, remind_on: localDay(now, DAYS_IN_WEEK) }),
  skip: (p, version) => ({ ...p, remind_on: null, skipped_version: version }),
};

export function postpone(p: UpdatePreferences, reminder: Reminder, version: string, now: Date): UpdatePreferences {
  return POSTPONE[reminder](p, version, now);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const isTextOrNull = (x: unknown, pattern: RegExp): x is string | null => x === null || (typeof x === 'string' && pattern.test(x));

/** The valid preferences of what a settings file has; those that are missing or not valid are left out. */
export function preferenceChoices(data: unknown): Partial<UpdatePreferences> {
  if (typeof data !== 'object' || data === null) return {};
  const { automatic, last_check, remind_on, skipped_version } = data as Record<string, unknown>;
  return {
    ...(typeof automatic === 'boolean' ? { automatic } : {}),
    ...(isTextOrNull(last_check, DAY) ? { last_check } : {}),
    ...(isTextOrNull(remind_on, DAY) ? { remind_on } : {}),
    ...(isTextOrNull(skipped_version, VERSION) ? { skipped_version } : {}),
  };
}
