/**
 * Repeating the setup alerts step must not write a default over what the reader already chose. A default goes
 * in only for an account with no preferences row yet; how often Lyra writes (frequency) and the weekly review are
 * never this step's to change; and a first run never turns a saved mute, quiet mode or briefs-only choice back on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';

const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  saved: null as Record<string, unknown> | null,
  readFails: false,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => (db.readFails ? { data: null, error: { message: 'down' } } : { data: db.saved, error: null }) }) }),
      upsert: async (row: Record<string, unknown>) => {
        if (table === 'user_alert_preferences') db.rows.push(row);
        return { error: null };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  }),
}));

const submit = (body: unknown) => POST(new NextRequest('http://localhost/api/onboarding', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

// What a repeat of the detailed alerts step sends when the reader answered the switches only.
const repeatStep = { alerts: { strongSetupAlerts: true, portfolioRiskAlerts: true, watchlistTriggerAlerts: true, signalInvalidationAlerts: true, macroAlerts: false } };
const briefsOnly = { alert_mode: 'quiet', mute_all: false, frequency: 'briefings_only', digest_time: '07:30', weekly_digest_enabled: false, digest_enabled: true };

beforeEach(() => { db.rows.length = 0; db.saved = null; db.readFails = false; });

describe('the setup alerts step over an account that has saved choices', () => {
  it('a briefs-only account that repeats the step stays briefs only, with its digest time and weekly choice', async () => {
    db.saved = briefsOnly;
    expect((await submit(repeatStep)).ok).toBe(true);
    const row = db.rows[0];
    for (const key of ['frequency', 'weekly_digest_enabled', 'digest_time', 'digest_enabled', 'min_signal_score', 'alert_mode', 'mute_all']) {
      expect(row, key).not.toHaveProperty(key);
    }
    expect(row.macro_alerts).toBe(false);
  });

  it('what the step actually sent is still written, so an answer is never lost', async () => {
    db.saved = briefsOnly;
    await submit({ alerts: { ...repeatStep.alerts, dailyDigest: false, digestTime: '09:15', minSignalScore: 80 } });
    expect(db.rows[0]).toMatchObject({ digest_enabled: false, digest_time: '09:15', min_signal_score: 80 });
    expect(db.rows[0]).not.toHaveProperty('frequency');
    expect(db.rows[0]).not.toHaveProperty('weekly_digest_enabled');
  });

  it('an unreadable saved row counts as "something is saved": no default is written over it', async () => {
    db.readFails = true;
    await submit(repeatStep);
    for (const key of ['frequency', 'weekly_digest_enabled', 'digest_time', 'digest_enabled', 'min_signal_score']) expect(db.rows[0], key).not.toHaveProperty(key);
  });
});

describe('a new account', () => {
  it('still gets every default when it has no preferences row', async () => {
    await submit(repeatStep);
    expect(db.rows[0]).toMatchObject({ frequency: 'daily', weekly_digest_enabled: true, digest_time: '08:00', digest_enabled: false, min_signal_score: 75 });
  });
});

describe('the first alerts run', () => {
  const first = { firstAlerts: true, alerts: { strongSetupAlerts: true, portfolioRiskAlerts: true, watchlistTriggerAlerts: true } };

  it('writes the mode and the mute together for an account with no choice saved', async () => {
    db.saved = { alert_mode: 'live', mute_all: false, frequency: 'daily' };
    await submit(first);
    expect(db.rows[0]).toMatchObject({ alert_mode: 'live', mute_all: false });
  });

  it.each([
    ['muted', { alert_mode: 'muted', mute_all: true, frequency: 'daily' }],
    ['quiet', { alert_mode: 'quiet', mute_all: false, frequency: 'daily' }],
    ['briefs only', { alert_mode: 'live', mute_all: false, frequency: 'briefings_only' }],
  ])('never writes over a saved %s choice', async (_name, saved) => {
    db.saved = saved;
    await submit(first);
    expect(db.rows[0]).not.toHaveProperty('alert_mode');
    expect(db.rows[0]).not.toHaveProperty('mute_all');
    expect(db.rows[0]).toMatchObject({ strong_setup_enabled: true });
  });
});
