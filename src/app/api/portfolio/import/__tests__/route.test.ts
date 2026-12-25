import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string };
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], user: { id: 'u1' } as { id: string } | null, refuse: null as { code: string; message: string; arrived: boolean } | null }));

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
            if (db.refuse?.arrived !== false) db.rows.push(saved);
            if (db.refuse) return { data: null, error: db.refuse };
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
  db.refuse = null;
});

describe('POST /api/portfolio/import', () => {
  it('adds confirmed rows, and adds nothing when the same file is sent again', async () => {
    expect((await send({ holdings: [lot] })).body).toMatchObject({ ok: true, added: 1 });
    expect((await send({ holdings: [lot] })).body).toMatchObject({ ok: true, added: 0, held: ['CBA.AX'] });
    expect(active()).toHaveLength(1);
  });

  it('says a refused holding was left as it was, and one whose answer was lost could not be confirmed', async () => {
    db.refuse = { code: '57014', message: 'canceling statement due to statement timeout', arrived: false };
    const refused = (await send({ holdings: [lot] })).body;
    expect(refused.failed).toEqual([{ symbol: 'CBA.AX', reason: 'Lyra could not save this holding, so it was left as it was.' }]);
    expect(refused.checkHoldings).toBeUndefined();
    // The save arrived and only its answer was lost.
    db.refuse = { code: '', message: 'TypeError: fetch failed', arrived: true };
    const unsure = (await send({ holdings: [lot] })).body;
    expect(unsure.failed).toEqual([{ symbol: 'CBA.AX', reason: 'Lyra could not confirm this holding was saved, so check your portfolio before you try again.' }]);
    expect(unsure.checkHoldings).toEqual(['CBA.AX']);
    expect(active()).toHaveLength(1);
  });

  it('leaves a hand-typed holding alone unless told to replace it', async () => {
    db.rows = [stored({})];
    await send({ holdings: [lot] });
    expect(active().map((r) => r.average_buy_price)).toEqual([110]);
    await send({ holdings: [lot], ifHeld: 'replace' });
    expect(active().map((r) => r.average_buy_price)).toEqual([120]);
  });

  it('replaces only the names it is told to', async () => {
    db.rows = [stored({}), stored({ id: 'bhp', symbol: 'BHP.AX' })];
    const result = await send({ holdings: [lot, { ...lot, symbol: 'BHP.AX' }], ifHeld: 'skip', replace: ['cba.ax'] });
    expect(result.body).toMatchObject({ ok: true, added: 1, held: ['CBA.AX', 'BHP.AX'] });
    expect(active().map((r) => [r.symbol, r.average_buy_price])).toEqual([['BHP.AX', 110], ['CBA.AX', 120]]);
  });

  it('changes the lot still held, not a removed one with the same day and price, whichever is read first', async () => {
    const same = { average_buy_price: 120, purchase_date: '2026-03-05' };
    const held = stored({ ...same, id: 'held', quantity: 3 });
    const removed = stored({ ...same, id: 'removed', quantity: 50, is_active: false });
    for (const rows of [[held, removed], [removed, held]]) {
      db.rows = rows.map((row) => ({ ...row }));
      expect((await send({ holdings: [lot], ifHeld: 'replace' })).body).toMatchObject({ ok: true, added: 1 });
      expect(active().map((r) => [r.id, r.quantity])).toEqual([['held', 5]]);
      expect(db.rows.find((r) => r.id === 'removed')).toMatchObject({ quantity: 50, is_active: false });
    }
  });

  it('carries the levels and notes of a replaced name over to its new lots', async () => {
    db.rows = [stored({ target_allocation_pct: 10, stop_loss_price: 90, take_profit_price: null, notes: 'Core' })];
    const second = { ...lot, averageBuyPrice: 125, purchaseDate: '2026-04-05' };
    expect((await send({ holdings: [lot, second], replace: ['CBA.AX'] })).body).toMatchObject({ ok: true, checkLevels: [] });
    expect(active()).toMatchObject([
      { average_buy_price: 120, stop_loss_price: 90, target_allocation_pct: 10, notes: 'Core' },
      { average_buy_price: 125, stop_loss_price: 90 },
    ]);
    expect(active()[1]).not.toHaveProperty('target_allocation_pct');
    expect(active()[1]).not.toHaveProperty('notes');
  });

  it('a lot that stays keeps its own weight and notes, and the new lot does not repeat them', async () => {
    db.rows = [stored({ average_buy_price: 120, purchase_date: '2026-03-05', target_allocation_pct: 10, notes: 'Core', stop_loss_price: 90 })];
    const second = { ...lot, averageBuyPrice: 125, purchaseDate: '2026-04-05' };
    await send({ holdings: [lot, second], replace: ['CBA.AX'] });
    expect(active()).toMatchObject([{ id: 'old', target_allocation_pct: 10, notes: 'Core' }, { average_buy_price: 125, stop_loss_price: 90 }]);
    expect(active()[1]).not.toHaveProperty('target_allocation_pct');
    expect(active()[1]).not.toHaveProperty('notes');
  });

  it('picks no level when the old lots disagree, and names the share', async () => {
    db.rows = [stored({ stop_loss_price: 90 }), stored({ id: 'b', average_buy_price: 111, stop_loss_price: 95 })];
    expect((await send({ holdings: [lot], replace: ['CBA.AX'] })).body).toMatchObject({ ok: true, checkLevels: ['CBA.AX'] });
    expect(active()).toHaveLength(1);
    expect(active()[0]).not.toHaveProperty('stop_loss_price');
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
