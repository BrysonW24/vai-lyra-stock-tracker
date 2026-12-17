import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';

const db = vi.hoisted(() => ({
  user: 'test-owner' as string | null,
  rows: [] as Record<string, unknown>[],
  failing: false,
  /** The account's saved alert preferences, or null for an account with none yet. */
  saved: null as Record<string, unknown> | null,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.saved, error: null }) }) }),
      upsert: async (row: Record<string, unknown>) => {
        if (table === 'user_alert_preferences') db.rows.push(row);
        return { error: table === 'user_alert_preferences' && db.failing ? { message: 'write refused' } : null };
      },
      update: () => ({ eq: async () => ({ error: db.failing ? { message: 'write refused' } : null }) }),
    }),
  }),
}));

const submit = (body: unknown) => POST(new NextRequest('http://localhost/api/onboarding', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));
const namesOnly = { firstAlerts: true, alerts: {
  strongSetupAlerts: false, portfolioRiskAlerts: true, watchlistTriggerAlerts: true,
} };

beforeEach(() => { db.rows.length = 0; db.user = 'test-owner'; db.failing = false; db.saved = null; });

describe('short setup answers', () => {
  it('saves a name-only choice in one write under the signed-in user, preserving unasked settings', async () => {
    expect((await submit({ ...namesOnly, user_id: 'other' })).ok).toBe(true);
    expect(db.rows).toEqual([{
      user_id: 'test-owner', strong_setup_enabled: false, portfolio_risk_enabled: true,
      watchlist_trigger_enabled: true, alert_mode: 'live', mute_all: false, updated_at: expect.any(String),
    }]);
  });

  it('mutes on Not now, preserving push subscriptions, digest times and previous quiet hours', async () => {
    const res = await submit({ firstAlerts: true, alerts: {
      strongSetupAlerts: false, portfolioRiskAlerts: false, watchlistTriggerAlerts: false,
    } });
    expect(res.ok).toBe(true);
    expect(db.rows[0]).toMatchObject({ alert_mode: 'muted', mute_all: true });
    for (const key of ['push_enabled', 'digest_time', 'quiet_start', 'weekly_digest_enabled']) {
      expect(db.rows[0]).not.toHaveProperty(key);
    }
  });

  it('accepts push only when explicitly supplied', async () => {
    const result = await submit({ firstAlerts: true, alerts: { ...namesOnly.alerts, strongSetupAlerts: true, pushEnabled: true } });
    expect(result.ok).toBe(true);
    expect(db.rows[0]).toMatchObject({ alert_mode: 'live', strong_setup_enabled: true, push_enabled: true });
  });

  it('does not accept unsigned or malformed choices', async () => {
    expect((await submit({ firstAlerts: true, alerts: { strongSetupAlerts: 'false' } })).status).toBe(400);
    db.user = null;
    expect((await submit(namesOnly)).status).toBe(401);
    expect(db.rows).toEqual([]);
  });

  it('surfaces a rejected currency or alert write so setup can be retried', async () => {
    db.failing = true;
    for (const body of [namesOnly, { capital: { baseCurrency: 'NZD' } }]) {
      const response = await submit(body);
      expect(response.ok).toBe(false);
      expect(await response.json()).toMatchObject({ ok: false });
    }
  });

  it('saves the base currency in capitals, and refuses anything that is not a three-letter code', async () => {
    expect((await submit({ capital: { baseCurrency: ' gbp ' } })).status).toBe(200);
    for (const bad of ['pence', 'GB', 'U$D', '123']) {
      const response = await submit({ capital: { baseCurrency: bad } });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, error: expect.stringContaining('three letters') });
    }
  });
});
