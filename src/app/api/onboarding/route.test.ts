/** Only the sections sent are written - an unsent one must not blank the saved row. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

let writes: { table: string; row: Record<string, unknown> }[];

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: async (row: Record<string, unknown>) => {
        writes.push({ table, row });
        return { error: null };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  }),
}));

import { POST } from './route';

const send = async (body: unknown) => (await POST({ json: async () => body } as unknown as NextRequest)).json();
const columns = (table: string) => Object.keys(writes.find((w) => w.table === table)?.row ?? {}).sort();

beforeEach(() => {
  writes = [];
});

describe('POST /api/onboarding', () => {
  it('alerts alone leave the operator profile and progress untouched', async () => {
    expect(await send({ alerts: { strongSetupAlerts: true } })).toEqual({ ok: true });
    expect(writes.map((w) => w.table)).toEqual(['user_alert_preferences']);
  });

  it('a profile alone does not blank capital or strategy, and marks the profile answered', async () => {
    await send({ profile: { experienceLevel: 'beginner' } });
    expect(columns('operator_profiles')).not.toContain('cash_available');
    expect(columns('operator_profiles')).not.toContain('strategy_id');
    expect(columns('onboarding_progress')).toEqual(['operator_profile_completed', 'updated_at', 'user_id']);
  });

  it('writes only the profile questions that were answered, so a later run cannot blank a saved answer', async () => {
    await send({ profile: { riskComfort: 'aggressive', experienceLevel: '' } });
    expect(columns('operator_profiles')).toEqual(['risk_comfort', 'updated_at', 'user_id']);
  });

  it('one capital field writes only that field', async () => {
    await send({ capital: { cashAvailable: 500 } });
    expect(columns('operator_profiles')).toEqual(['cash_available', 'updated_at', 'user_id']);
  });

  it('alert choices sent without Push leave the saved Push choice alone', async () => {
    await send({ alerts: { strongSetupAlerts: false, macroAlerts: true } });
    expect(columns('user_alert_preferences')).toContain('macro_alerts');
    expect(columns('user_alert_preferences')).not.toContain('push_enabled');

    writes = [];
    await send({ alerts: { strongSetupAlerts: false, pushEnabled: false } });
    expect(writes[0].row.push_enabled).toBe(false);
  });

  it('saves no hourly digest switch, which nothing sends, even when an older screen still posts one', async () => {
    await send({ alerts: { strongSetupAlerts: true, dailyDigest: false, hourlyDigest: true } });
    expect(columns('user_alert_preferences')).not.toContain('hourly_digest_enabled');
    expect(writes[0].row).toMatchObject({ digest_enabled: false, frequency: 'daily' });
  });

  it('refuses an empty body', async () => {
    expect((await send({})).ok).toBe(false);
    expect(writes).toEqual([]);
  });
});
