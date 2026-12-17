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
const signUpRow = { alert_mode: 'balanced', mute_all: false, frequency: 'hourly' };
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
});

describe('the detailed step over a saved choice', () => {
  it.each([
    ['muted', { alert_mode: 'muted', mute_all: true, frequency: 'hourly' }, 'Alerts off'],
    ['briefs only', { alert_mode: 'live', mute_all: false, frequency: 'briefings_only' }, 'Briefs only'],
    ['quiet', { alert_mode: 'quiet', mute_all: false, frequency: 'hourly' }, 'Alerts on'],
  ])('reports the kept %s status, so the client sends no mode of its own', async (_n, saved, word) => {
    db.saved = saved;
    expect(await (await submit(repeatStep)).json()).toEqual({ ok: true, keptAlertChoice: true, alertStatus: word });
  });

  it('says nothing extra for a new account or a saved live one', async () => {
    db.saved = signUpRow;
    expect(await (await submit(repeatStep)).json()).toEqual({ ok: true });
    db.saved = { alert_mode: 'live', mute_all: false, frequency: 'daily' };
    expect(await (await submit(repeatStep)).json()).toEqual({ ok: true });
  });
});

describe('a new account', () => {
  it.each([['no row at all', null], ['the row sign-up creates', signUpRow]])('still gets every default with %s', async (_n, row) => {
    db.saved = row;
    await submit(repeatStep);
    expect(db.rows[0]).toMatchObject({ frequency: 'daily', weekly_digest_enabled: true, digest_time: '08:00', digest_enabled: false, min_signal_score: 75 });
  });
});

describe('the first alerts run', () => {
  const on = { firstAlerts: true, alerts: { strongSetupAlerts: true, portfolioRiskAlerts: true, watchlistTriggerAlerts: true } };
  const off = { firstAlerts: true, alerts: { strongSetupAlerts: false, portfolioRiskAlerts: false, watchlistTriggerAlerts: false } };

  it.each([['no row', null], ['the sign-up row', signUpRow]])('with names on gives live (%s)', async (_n, row) => {
    db.saved = row;
    const res = await (await submit(on)).json();
    expect(db.rows[0]).toMatchObject({ alert_mode: 'live', mute_all: false });
    expect(res).toEqual({ ok: true });
  });

  it('with names off gives muted on the sign-up row', async () => {
    db.saved = signUpRow;
    await submit(off);
    expect(db.rows[0]).toMatchObject({ alert_mode: 'muted', mute_all: true });
  });

  it('a saved live or daily choice is not reset', async () => {
    db.saved = { alert_mode: 'live', mute_all: false, frequency: 'daily' };
    await submit(on);
    expect(db.rows[0]).toMatchObject({ alert_mode: 'live', mute_all: false });
    await submit(repeatStep);
    expect(db.rows[1]).not.toHaveProperty('frequency');
    expect(db.rows[1]).not.toHaveProperty('digest_time');
  });

  it.each([
    ['muted', { alert_mode: 'muted', mute_all: true, frequency: 'hourly' }],
    ['mute_all only', { alert_mode: 'balanced', mute_all: true, frequency: 'hourly' }],
    ['quiet', { alert_mode: 'quiet', mute_all: false, frequency: 'hourly' }],
    ['custom', { alert_mode: 'custom', mute_all: false, frequency: 'hourly' }],
    ['briefs only', { alert_mode: 'live', mute_all: false, frequency: 'briefings_only' }],
  ])('never writes over a saved %s choice, on the first run or the later step, and says so', async (_name, saved) => {
    db.saved = saved;
    const res = await (await submit(on)).json();
    expect(db.rows[0]).not.toHaveProperty('alert_mode');
    expect(db.rows[0]).not.toHaveProperty('mute_all');
    expect(db.rows[0]).toMatchObject({ strong_setup_enabled: true });
    expect(res).toMatchObject({ ok: true, keptAlertChoice: true, alertStatus: expect.stringMatching(/^(Alerts off|Briefs only|Alerts on)$/) });
    await submit(repeatStep);
    for (const key of ['alert_mode', 'mute_all', 'frequency', 'weekly_digest_enabled']) expect(db.rows[1], key).not.toHaveProperty(key);
  });

  it.each([
    ['muted', { alert_mode: 'muted', mute_all: true, frequency: 'hourly' }, 'Alerts off'],
    ['briefs only', { alert_mode: 'live', mute_all: false, frequency: 'briefings_only' }, 'Briefs only'],
    ['quiet', { alert_mode: 'quiet', mute_all: false, frequency: 'hourly' }, 'Alerts on'],
    ['custom', { alert_mode: 'custom', mute_all: false, frequency: 'hourly' }, 'Alerts on'],
  ])('names the saved %s status with the one shared word', async (_n, saved, word) => {
    db.saved = saved;
    expect(await (await submit(on)).json()).toEqual({ ok: true, keptAlertChoice: true, alertStatus: word });
  });

  it('an unreadable saved row is said and nothing is written', async () => {
    db.readFails = true;
    const res = await submit(on);
    expect(res.status).toBe(500);
    expect(db.rows).toHaveLength(0);
  });
});
