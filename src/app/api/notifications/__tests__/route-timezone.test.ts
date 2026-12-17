/**
 * Quiet hours are wall-clock times in `user_alert_preferences.timezone` - the one column the router
 * and the worker read. Nothing in the app wrote it, so every account ran on Sydney time.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const upserts: Array<{ table: string; row: Record<string, unknown> }> = [];
let failing: string | null = null;

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: async (row: Record<string, unknown>) => {
        upserts.push({ table, row });
        return { error: table === failing ? { message: 'column missing' } : null };
      },
    }),
  })),
}));

import { PATCH } from '../route';
import { POST as ONBOARD } from '@/app/api/onboarding/route';

const request = (url: string, method: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method, body: JSON.stringify(body) });
const alertRow = () => upserts.find((u) => u.table === 'user_alert_preferences')?.row;
const onboarding = (extra: Record<string, unknown>) =>
  ONBOARD(request('/api/onboarding', 'POST', { profile: {}, alerts: { minSignalScore: 70 }, ...extra }));

beforeEach(() => {
  upserts.length = 0;
  failing = null;
});

describe('quiet-hours timezone', () => {
  it('saving preferences stores the device timezone where the router reads it', async () => {
    await PATCH(request('/api/notifications', 'PATCH', { preferences: { quietStart: '22:00', timezone: 'America/New_York' } }));
    expect(alertRow()).toMatchObject({ timezone: 'America/New_York' });
  });

  it('ignores a value that is not a timezone', async () => {
    await PATCH(request('/api/notifications', 'PATCH', { preferences: { timezone: 'Australia' } }));
    expect(alertRow()).not.toHaveProperty('timezone');
  });

  it('onboarding stores it too', async () => {
    await onboarding({ timezone: 'Europe/London' });
    expect(alertRow()).toMatchObject({ timezone: 'Europe/London' });
  });
});

describe('onboarding preference save', () => {
  it('reports a failed notification-preferences save as a failure', async () => {
    failing = 'user_alert_preferences';
    const res = await onboarding({});
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.stringContaining('alert preferences') });
  });

  it('still succeeds when everything saves', async () => {
    expect(await (await onboarding({})).json()).toMatchObject({ ok: true });
  });
});
