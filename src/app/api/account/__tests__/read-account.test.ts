/** GET /api/account: a read that failed is said. Answered as "nothing saved", setup would ask for a currency and save it over the real one. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { data: Record<string, unknown> | null; error: { message: string } | null };
const db = vi.hoisted(() => ({ rows: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1', email: null } } }) },
    from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => db.rows[table] ?? { data: null, error: null } }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => null }));
vi.mock('@/lib/person-data', () => ({ erasePerson: async () => ({}) }));

import { GET } from '../route';

const set = (table: string, row: Row) => { db.rows[table] = row; };
beforeEach(() => { db.rows = {}; });

describe('GET /api/account', () => {
  it.each(['profiles', 'user_settings', 'operator_profiles'])('says the account could not be read when %s fails, and hands back no account', async (table) => {
    set('profiles', { data: { base_currency: 'AUD' }, error: null });
    set(table, { data: null, error: { message: 'down' } });
    const reply = await GET();
    expect(reply.status).toBe(503);
    const body = await reply.json();
    expect(body).toMatchObject({ ok: false, readFailed: true });
    expect(body.account).toBeUndefined();
  });

  it('still answers "nothing saved" for an account that has saved nothing', async () => {
    const reply = await GET();
    expect(reply.status).toBe(200);
    expect(await reply.json()).toMatchObject({ ok: true, account: { profile: null, settings: null, operatorProfile: null } });
  });

  it('hands back the saved currency', async () => {
    set('profiles', { data: { base_currency: 'NZD' }, error: null });
    expect((await (await GET()).json()).account.profile.base_currency).toBe('NZD');
  });
});
