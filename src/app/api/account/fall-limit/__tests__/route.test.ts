import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  configured: true,
  user: 'owner' as string | null,
  signInError: null as { name: string } | null,
  rows: [] as Array<Record<string, unknown>>,
  fail: {} as Record<string, string>,
}));

function table() {
  let action = 'select';
  let payload: Row = {};
  let owner: unknown;
  const run = async () => {
    if (db.fail[action]) return { data: null, error: { code: db.fail[action] } };
    if (action === 'upsert') db.rows = [...db.rows.filter((row) => row.user_id !== payload.user_id), payload];
    if (action === 'delete') db.rows = db.rows.filter((row) => row.user_id !== owner);
    return { data: db.rows.find((row) => row.user_id === owner) ?? null, error: null };
  };
  const query = {
    select: () => query,
    upsert: (given: Row) => ((action = 'upsert'), (payload = given), query),
    delete: () => ((action = 'delete'), query),
    eq: (_column: string, value: unknown) => ((owner = value), query),
    maybeSingle: () => query,
    then: (done: (value: unknown) => unknown, failed: (reason: unknown) => unknown) => run().then(done, failed),
  };
  return query;
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    db.configured ? { auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null }, error: db.signInError }) }, from: table } : null,
}));

import { DELETE, GET, PUT } from '../route';

const put = (body: unknown) => PUT(new NextRequest('http://localhost/api/account/fall-limit', { method: 'PUT', body: JSON.stringify(body) }));
const others = { user_id: 'someone-else', limit_pct: 35 };

beforeEach(() => void Object.assign(db, { configured: true, user: 'owner', signInError: null, fail: {}, rows: [{ ...others }] }));

describe('the fall a reader would sit through', () => {
  it('is nothing until they set it, then theirs to change and remove', async () => {
    expect(await (await GET()).json()).toEqual({ ok: true, limitPct: null });
    expect(await (await put({ limitPct: 20 })).json()).toEqual({ ok: true, limitPct: 20 });
    await put({ limitPct: 25 });
    expect(await (await GET()).json()).toEqual({ ok: true, limitPct: 25 });
    expect(await (await DELETE()).json()).toEqual({ ok: true, limitPct: null });
    expect(await (await GET()).json()).toEqual({ ok: true, limitPct: null });
    expect(db.rows).toEqual([others]);
  });

  it.each([[{ limitPct: 0 }], [{ limitPct: 91 }], [{ limitPct: -20 }], [{ limitPct: 12.5 }], [{ limitPct: '20' }], [{}], [null], [{ limitPct: 20, user_id: 'someone-else' }]])('refuses %j and keeps nothing', async (body) => {
    expect((await put(body)).status).toBe(400);
    expect(db.rows).toEqual([others]);
  });

  it('says there is nowhere to keep it until the migration is applied, and never "no limit"', async () => {
    db.fail = { select: 'PGRST205', upsert: '42P01', delete: 'PGRST205' };
    for (const answer of [await GET(), await put({ limitPct: 20 }), await DELETE()]) expect(await answer.json()).toEqual({ ok: false, unavailable: true });
    db.configured = false;
    expect(await (await GET()).json()).toEqual({ ok: false, unavailable: true });
  });

  it('tells a failure from "no limit"', async () => {
    db.fail = { select: '57014', upsert: '42501', delete: '57014' };
    for (const answer of [await GET(), await put({ limitPct: 20 }), await DELETE()]) expect(answer.status).toBe(500);
    db.fail = {};
    db.rows = [{ user_id: 'owner', limit_pct: 400 }];
    expect((await GET()).status).toBe(500);
  });

  it('asks someone signed out to sign in; a sign-in that could not be checked is a failure', async () => {
    db.user = null;
    for (const answer of [await GET(), await put({ limitPct: 20 }), await DELETE()]) expect(answer.status).toBe(401);
    db.signInError = { name: 'AuthRetryableFetchError' };
    expect((await GET()).status).toBe(500);
  });
});
