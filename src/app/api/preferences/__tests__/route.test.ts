import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Result = { data?: { profile: unknown } | null; error?: { code: string } | null };
const db = { user: 'u1' as string | null, read: {} as Result, write: {} as Result, written: [] as Array<{ user_id: string; profile: { capTiers: string[]; subjects: string[] } }> };

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null, ...db.read }) }) }),
      upsert: async (row: (typeof db.written)[number]) => {
        db.written.push(row);
        return { error: null, ...db.write };
      },
    }),
  }),
}));

import { GET, PUT } from '../route';

const put = async (body: unknown) => {
  const response = await PUT(new NextRequest('http://lyra.test/api/preferences', { method: 'PUT', body: JSON.stringify(body) }));
  return { status: response.status, ...(await response.json()) };
};

describe('/api/preferences', () => {
  beforeEach(() => Object.assign(db, { user: 'u1', read: {}, write: {}, written: [] }));

  it('saves the ticked sizes for the signed-in person, dropping what is not a size and keeping the rest', async () => {
    db.read = { data: { profile: { subjects: ['ipo'] } } };
    expect((await put({ capTiers: ['mega', 'huge'], user_id: 'someone-else' })).ok).toBe(true);
    expect(db.written[0]).toMatchObject({ user_id: 'u1', profile: { capTiers: ['mega'], subjects: ['ipo'] } });
  });

  it('says unavailable, not failed, while the migration is not applied', async () => {
    db.read = { error: { code: 'PGRST205' } };
    expect(await put({ capTiers: ['mega'] })).toMatchObject({ status: 200, unavailable: true });
    expect(await (await GET()).json()).toMatchObject({ unavailable: true });
    expect(db.written).toHaveLength(0);
  });

  it('reports a real failure, and refuses a stranger or a bad body', async () => {
    db.write = { error: { code: '23514' } };
    expect((await put({ capTiers: [] })).status).toBe(500);
    expect((await put({ capTiers: 'mega' })).status).toBe(400);
    db.user = null;
    expect((await put({ capTiers: [] })).status).toBe(401);
  });
});
