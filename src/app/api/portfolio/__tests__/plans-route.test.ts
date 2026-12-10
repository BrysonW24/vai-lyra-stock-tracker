/** Holding plans: own rows only, device fallback while the table is absent, no false "saved". */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ error: null as null | { code: string }, user: 'u1' as string | null, written: [] as unknown[] }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    from: () => ({
      select: () => ({ eq: async () => ({ data: db.error ? null : [{ symbol: 'NVDA', reason: 'chips', level: '90.5', review_date: '2027-01-31', updated_at: '2026-12-09T03:00:00Z' }], error: db.error }) }),
      upsert: async (row: unknown) => {
        db.written.push(row);
        return { error: db.error };
      },
      delete: () => ({ eq: () => ({ eq: async () => ({ error: db.error }) }) }),
    }),
  }),
}));

import { GET, PUT } from '@/app/api/portfolio/plans/route';

const put = (body: unknown) => PUT(new NextRequest('http://localhost/api/portfolio/plans', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  db.error = null;
  db.user = 'u1';
  db.written.length = 0;
});

describe('holding plans route', () => {
  it('reads the plans and stamps a write with the signed-in person', async () => {
    expect(await (await GET()).json()).toMatchObject({ ok: true, account: true, plans: [{ symbol: 'NVDA', level: 90.5, reviewDate: '2027-01-31' }] });
    await put({ symbol: 'nvda', reason: ' chips ', level: '90', reviewDate: '2027-02-30', user_id: 'someone-else' });
    expect(db.written[0]).toMatchObject({ user_id: 'u1', symbol: 'NVDA', reason: 'chips', level: 90, review_date: null });
  });

  it('gives an account plan no set day: updated_at moves on any save, so it is not the level\'s date', async () => {
    const [plan] = (await (await GET()).json()).plans;
    expect(plan.levelSetAt).toBeUndefined();
  });

  it('says to keep the plan on the device while the table does not exist, or when signed out', async () => {
    db.error = { code: 'PGRST205' };
    expect(await (await GET()).json()).toMatchObject({ ok: true, account: false, owner: 'u1' });
    expect(await (await put({ symbol: 'NVDA', reason: 'x' })).json()).toMatchObject({ ok: true, account: false });
    db.user = null;
    expect(await (await GET()).json()).toMatchObject({ ok: true, account: false, owner: null });
  });

  it('reports any other database failure as a failure', async () => {
    db.error = { code: '57014' };
    expect((await GET()).status).toBe(500);
    const res = await put({ symbol: 'NVDA', reason: 'x' });
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false });
  });
});
