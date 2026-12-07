import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string };
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], user: { id: 'u1' } as { id: string } | null }));

vi.mock('@/lib/supabase/ticker', () => ({
  ensureTickerExists: async (symbol: string) =>
    symbol === 'NOPE' ? { ok: false, error: 'Could not find market data for "NOPE".' } : { ok: true, symbol },
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from: () => ({
      select: () => ({ eq: async () => ({ data: db.rows, error: null }) }),
      insert: (row: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            const saved = { id: `new-${db.rows.length}`, ...row };
            db.rows.push(saved);
            return { data: saved, error: null };
          },
        }),
      }),
      update: (patch: Record<string, unknown>) => ({
        eq: (_c: string, id: string) => ({
          eq: async () => {
            Object.assign(db.rows.find((r) => (r as Row).id === id)!, patch);
            return { error: null };
          },
        }),
      }),
    }),
  }),
}));

import { POST } from '../route';

const send = async (body: unknown) => {
  const res = await POST(new Request('http://x/api/portfolio/import', { method: 'POST', body: JSON.stringify(body) }) as never);
  return { status: res.status, body: await res.json() };
};
const lot = { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 120, brokerageFee: 5, purchaseDate: '2026-03-05' };
const stored = (over: Record<string, unknown>) => ({
  id: 'old', symbol: 'CBA.AX', quantity: 5, average_buy_price: 110, purchase_date: null, is_active: true, ...over,
});
const active = () => db.rows.filter((r) => r.is_active);

beforeEach(() => {
  db.rows = [];
  db.user = { id: 'u1' };
});

describe('POST /api/portfolio/import', () => {
  it('adds confirmed rows, and adds nothing when the same file is sent again', async () => {
    expect((await send({ holdings: [lot] })).body).toMatchObject({ ok: true, added: 1 });
    expect((await send({ holdings: [lot] })).body).toMatchObject({ ok: true, added: 0, held: ['CBA.AX'] });
    expect(active()).toHaveLength(1);
  });

  it('leaves a hand-typed holding alone unless told to replace it', async () => {
    db.rows = [stored({})];
    await send({ holdings: [lot] });
    expect(active().map((r) => r.average_buy_price)).toEqual([110]);
    await send({ holdings: [lot], ifHeld: 'replace' });
    expect(active().map((r) => r.average_buy_price)).toEqual([120]);
  });

  it('brings back a removed lot instead of colliding with it', async () => {
    db.rows = [stored({ average_buy_price: 120, purchase_date: '2026-03-05', is_active: false, quantity: 2 })];
    expect((await send({ holdings: [lot] })).body).toMatchObject({ ok: true, added: 1 });
    expect(active()).toMatchObject([{ id: 'old', quantity: 5 }]);
  });

  it('says which rows did not save', async () => {
    const result = await send({ holdings: [lot, { ...lot, symbol: 'NOPE' }, { ...lot, symbol: 'BHP.AX', quantity: -1 }] });
    expect(result.body).toMatchObject({ ok: false, added: 1 });
    expect(result.body.failed.map((f: { symbol: string }) => f.symbol).sort()).toEqual(['BHP.AX', 'NOPE']);
  });

  it('needs a signed-in person', async () => {
    db.user = null;
    expect((await send({ holdings: [lot] })).status).toBe(401);
  });
});
