import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REPOSITORY, updateManifest } from '../scripts/update-manifest.mjs';
import { isSignedWith } from '../scripts/verify-signature.mjs';
import type { AvailableUpdate } from '../src/platform/platform';
import {
  NO_HISTORY, isAnnounced, isCheckDue, isLater, localDay, postpone, preferenceChoices, recordCheck, type Reminder, type UpdatePreferences,
} from '../src/web/updates/schedule';
import schemaVersions from '../src/core/schemaVersions.json';
import { changedFormats } from '../src/web/updates/formats';
import { Updates } from '../src/web/updates/updates';

const INITIAL_PREFERENCES: UpdatePreferences = { automatic: true, ...NO_HISTORY };

/** Local time: month from 1 to 12. */
const at = (year: number, month: number, day: number, hour = 10, minute = 0) => new Date(year, month - 1, day, hour, minute);

describe('when to look for updates', () => {
  it('days are those of the local calendar, across months, years and clock changes', () => {
    expect(localDay(at(2026, 3, 9, 0, 0))).toBe('2026-03-09');
    expect(localDay(at(2026, 3, 9, 23, 59))).toBe('2026-03-09');
    expect(localDay(at(2026, 12, 31, 23, 59), 1)).toBe('2027-01-01');
    expect(localDay(at(2028, 2, 28), 1)).toBe('2028-02-29');
    expect(localDay(at(2026, 3, 28, 23, 30), 1)).toBe('2026-03-29');
    expect(localDay(at(2026, 10, 25, 0, 30), 1)).toBe('2026-10-26');
  });

  it('once per calendar day, although fewer than 24 hours have passed', () => {
    const checked = recordCheck(INITIAL_PREFERENCES, at(2026, 3, 9, 23, 50));
    expect(isCheckDue(INITIAL_PREFERENCES, at(2026, 3, 9))).toBe(true);
    expect(isCheckDue(checked, at(2026, 3, 9, 23, 59))).toBe(false);
    expect(isCheckDue(checked, at(2026, 3, 10, 0, 0))).toBe(true);
  });

  it('never when it is switched off', () => {
    expect(isCheckDue({ ...INITIAL_PREFERENCES, automatic: false }, at(2026, 3, 9))).toBe(false);
  });

  it('«tomorrow» is from midnight, not in 24 hours', () => {
    const p = postpone(INITIAL_PREFERENCES, 'tomorrow', '0.2.12', at(2026, 3, 9, 23, 50));
    expect(isCheckDue(p, at(2026, 3, 9, 23, 59))).toBe(false);
    expect(isCheckDue(p, at(2026, 3, 10, 0, 0))).toBe(true);
  });

  it('«in a week» is from midnight of the same day of the next week', () => {
    const p = postpone(INITIAL_PREFERENCES, 'week', '0.2.12', at(2026, 3, 9, 18));
    expect(isCheckDue(p, at(2026, 3, 15, 23, 59))).toBe(false);
    expect(isCheckDue(p, at(2026, 3, 16, 0, 0))).toBe(true);
  });

  it('a reminder beyond a week, from a wrong system clock, does not silence the search', () => {
    expect(isCheckDue({ ...INITIAL_PREFERENCES, remind_on: '2050-01-01' }, at(2026, 3, 9))).toBe(true);
  });
});

describe('which versions are announced', () => {
  it('versions are compared by number, not as text', () => {
    expect(isLater('0.2.10', '0.2.9')).toBe(true);
    expect(isLater('0.3.0', '0.2.99')).toBe(true);
    expect(isLater('0.2.9', '0.2.9')).toBe(false);
    expect(isLater('0.2.9', '0.2.10')).toBe(false);
  });

  it('a skipped version is not announced again, and a later one is', () => {
    const p = postpone(INITIAL_PREFERENCES, 'skip', '0.2.12', at(2026, 3, 9));
    expect(isAnnounced(p, '0.2.12')).toBe(false);
    expect(isAnnounced(p, '0.2.13')).toBe(true);
    expect(isCheckDue(p, at(2026, 3, 9))).toBe(true); // it keeps looking, for later ones
  });
});

describe('stored preferences', () => {
  it('are read as they were written', () => {
    const p: UpdatePreferences = { automatic: false, last_check: '2026-03-09', remind_on: '2026-03-10', skipped_version: '0.2.12' };
    expect(preferenceChoices(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('whatever is missing or not valid is left out', () => {
    for (const data of [undefined, null, 'x', [], 3]) expect(preferenceChoices(data)).toEqual({});
    expect(preferenceChoices({ automatic: 'no', last_check: 5, remind_on: 'soon', skipped_version: 'latest' })).toEqual({});
    expect(preferenceChoices({ automatic: false, remind_on: null })).toEqual({ automatic: false, remind_on: null });
  });
});

/** A search with doubles: the published version (null if none, an error if there is no connection), the clock and what the user answers. */
function setUp(stored: Partial<UpdatePreferences> = {}) {
  const world = {
    published: '0.2.12' as string | null | Error,
    now: at(2026, 3, 9),
    reply: 'tomorrow' as Reminder | null,
    stored: { ...INITIAL_PREFERENCES, ...stored } as UpdatePreferences,
    checks: 0,
    announced: [] as { version: string; withReminders: boolean }[],
    whileChecking: () => {},
  };
  const updates = new Updates({
    platform: {
      async checkUpdate(): Promise<AvailableUpdate | null> {
        world.checks++;
        world.whileChecking();
        if (world.published instanceof Error) throw world.published;
        return world.published === null ? null : { installedVersion: '0.2.11', version: world.published, formats: null, install: async () => {} };
      },
    },
    preferences: () => world.stored,
    store: (preferences) => { world.stored = preferences; },
    now: () => world.now,
    announce: async (update, withReminders) => {
      world.announced.push({ version: update.version, withReminders });
      return world.reply;
    },
  });
  return { world, updates };
}

describe('search for updates', () => {
  it('announces the new version once a day', async () => {
    const { world, updates } = setUp();
    await updates.review();
    await updates.review();
    expect(world.checks).toBe(1);
    expect(world.announced).toEqual([{ version: '0.2.12', withReminders: true }]);
    world.now = at(2026, 3, 10, 0, 5);
    await updates.review();
    expect(world.announced).toHaveLength(2);
  });

  it('without a connection it says nothing and tries again at the next review', async () => {
    const { world, updates } = setUp();
    world.published = new Error('offline');
    await updates.review();
    expect(world.announced).toEqual([]);
    world.published = '0.2.12';
    await updates.review();
    expect(world.announced).toHaveLength(1);
  });

  it('in a week it announces the latest version, also if it came out in the meantime', async () => {
    const { world, updates } = setUp();
    world.reply = 'week';
    await updates.review();
    world.published = '0.2.13';
    world.now = at(2026, 3, 12);
    await updates.review();
    expect(world.announced).toHaveLength(1);
    world.now = at(2026, 3, 16);
    await updates.review();
    expect(world.announced.map((a) => a.version)).toEqual(['0.2.12', '0.2.13']);
  });

  it('a skipped version stays silent, also after restarting, until there is a later one', async () => {
    const first = setUp();
    first.world.reply = 'skip';
    await first.updates.review();
    const { world, updates } = setUp(first.world.stored);
    world.now = at(2026, 3, 10);
    await updates.review();
    expect(world.announced).toEqual([]);
    world.published = '0.2.13';
    world.now = at(2026, 3, 11);
    await updates.review();
    expect(world.announced.map((a) => a.version)).toEqual(['0.2.13']);
  });

  it('switched off it does not connect, and if it is switched off while waiting it does not announce', async () => {
    const off = setUp({ automatic: false });
    await off.updates.review();
    expect(off.world.checks).toBe(0);
    const { world, updates } = setUp();
    world.whileChecking = () => updates.setAutomatic(false);
    await updates.review();
    expect(world.announced).toEqual([]);
    expect(world.stored.automatic).toBe(false);
  });

  it('the one asked for ignores reminders and skipped versions, and does not offer reminders if the automatic one is off', async () => {
    const { world, updates } = setUp({ automatic: false, skipped_version: '0.2.12', remind_on: '2026-03-12', last_check: '2026-03-09' });
    world.reply = null;
    expect(await updates.searchNow()).toBe('announced');
    expect(world.announced).toEqual([{ version: '0.2.12', withReminders: false }]);
    world.published = null;
    expect(await updates.searchNow()).toBe('up_to_date');
    world.published = new Error('offline');
    expect(await updates.searchNow()).toBe('failed');
  });

  it('there is only one search at a time', async () => {
    const { world, updates } = setUp();
    const [, second] = await Promise.all([updates.review(), updates.searchNow()]);
    expect(second).toBeNull();
    expect(world.checks).toBe(1);
  });
});

describe('files that stop opening with a new version', () => {
  it('are those of the kinds whose format it changes', () => {
    expect(changedFormats({ ...schemaVersions })).toEqual([]);
    expect(changedFormats({ ...schemaVersions, gauges: schemaVersions.gauges + 1 })).toEqual(['gauges']);
  });

  it('without that information, or for a kind it does not mention, there is nothing to warn about', () => {
    for (const formats of [undefined, null, 'x', {}]) expect(changedFormats(formats)).toEqual([]);
  });
});

describe('publication', () => {
  const read = (filePath: string) => readFileSync(new URL(`../${filePath}`, import.meta.url), 'utf8');

  it('the manifest points to the installer of its release, with its signature', () => {
    expect(updateManifest('0.2.12', 'RailGaugingKit-Setup-0.2.12.exe', 'abc\n', { gauges: 2 }, new Date(Date.UTC(2026, 2, 9)))).toEqual({
      version: '0.2.12',
      pub_date: '2026-03-09T00:00:00.000Z',
      formats: { gauges: 2 },
      platforms: { 'windows-x86_64': { signature: 'abc', url: `${REPOSITORY}/releases/download/app-v0.2.12/RailGaugingKit-Setup-0.2.12.exe` } },
    });
  });

  it('the application has a public key of the updater', () => {
    const { pubkey } = (JSON.parse(read('src-tauri/tauri.conf.json')) as { plugins: { updater: { pubkey: string } } }).plugins.updater;
    const [comment, data] = Buffer.from(pubkey, 'base64').toString().split('\n');
    expect(comment).toMatch(/^untrusted comment: minisign public key: [0-9A-F]{16}$/);
    expect(Buffer.from(data!, 'base64')).toHaveLength(42);
  });

  it('an installer signed with another key, or changed after signing it, is detected before publishing', () => {
    const pair = () => {
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      const id = Buffer.from('12345678');
      const file = (algorithm: string, content: Buffer) => Buffer.from(`untrusted comment: x\n${Buffer.concat([Buffer.from(algorithm), id, content]).toString('base64')}\n`).toString('base64');
      return {
        publicKey: file('Ed', Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url')),
        signature: (data: Buffer) => file('ED', sign(null, createHash('blake2b512').update(data).digest(), privateKey)),
      };
    };
    const [own, other] = [pair(), pair()];
    const installer = Buffer.from('installer');
    expect(isSignedWith(own.publicKey, own.signature(installer), installer)).toBe(true);
    expect(isSignedWith(own.publicKey, other.signature(installer), installer)).toBe(false);
    expect(isSignedWith(own.publicKey, own.signature(installer), Buffer.from('changed'))).toBe(false);
    expect(isSignedWith('', own.signature(installer), installer)).toBe(false);
  });

  it('the application looks for the manifest in the latest release of the same repository', () => {
    const config = JSON.parse(read('src-tauri/tauri.conf.json')) as { plugins: { updater: { endpoints: string[] } } };
    expect(config.plugins.updater.endpoints).toEqual([`${REPOSITORY}/releases/latest/download/latest.json`]);
  });
});
