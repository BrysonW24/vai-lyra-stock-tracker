/** Saving the profile writes only what the request sends. A name edit never rewrites currency, timezone, theme or timeframe. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const writes = vi.hoisted(() => [] as Array<{ table: string; row: Record<string, unknown> }>);
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({ upsert: async (row: Record<string, unknown>) => { writes.push({ table, row }); return { error: null }; } }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => null }));
vi.mock('@/lib/person-data', () => ({ erasePerson: async () => ({}) }));

import { POST } from '../route';

const post = (body: Record<string, unknown>) => POST({ json: async () => body } as unknown as NextRequest);
const row = (table: string) => writes.find((w) => w.table === table)?.row;

beforeEach(() => { writes.length = 0; });

describe('POST /api/account', () => {
  it('saving a name leaves the saved GBP currency, timezone, theme and timeframe untouched', async () => {
    expect((await post({ displayName: 'Sam' })).status).toBe(200);
    expect(row('profiles')).toMatchObject({ id: 'u1', display_name: 'Sam' });
    for (const key of ['base_currency', 'timezone', 'email']) expect(row('profiles')).not.toHaveProperty(key);
    expect(row('user_settings')).toBeUndefined();
  });

  it('changing the currency saves it, in capitals', async () => {
    await post({ baseCurrency: ' gbp ' });
    expect(row('profiles')).toMatchObject({ base_currency: 'GBP' });
  });

  it('saves nothing for a blank or invalid currency or timezone', async () => {
    for (const bad of [{ baseCurrency: '' }, { baseCurrency: 'pence' }, { baseCurrency: 'U$D' }, { baseCurrency: 5 }, { timezone: 'Australia' }, { timezone: 'Europe/Nowhere' }, { timezone: '' }]) {
      writes.length = 0;
      await post(bad);
      expect(row('profiles')).not.toHaveProperty('base_currency');
      expect(row('profiles')).not.toHaveProperty('timezone');
    }
  });

  it('saves a real zone, and theme and timeframe only when they are sent', async () => {
    await post({ timezone: 'Europe/London', theme: 'light', defaultTimeframe: '1d' });
    expect(row('profiles')).toMatchObject({ timezone: 'Europe/London' });
    expect(row('user_settings')).toMatchObject({ theme: 'light', default_timeframe: '1d' });
    writes.length = 0;
    await post({ theme: 'light' });
    expect(row('user_settings')).toMatchObject({ theme: 'light' });
    expect(row('user_settings')).not.toHaveProperty('default_timeframe');
  });
});
