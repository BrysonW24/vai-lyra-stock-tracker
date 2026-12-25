/**
 * An add confirmed on an Ask card is noted for Changes Lyra made, its undo is marked, and a database
 * without migration 118 still takes every add and still lists the Ask trades, with no error.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { fakeDb, type FakeDb } from './fake-db';

let db: FakeDb;

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));
vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (symbol: string) => ({ ok: true, symbol }) }));
vi.mock('@/lib/twin/state-at-add', () => ({ stateAtAdd: async () => ({ signalScore: null, lifecycleStage: null, backingStrength: null }) }));

import { DELETE as unwatch, POST as watch } from '@/app/api/watchlist/route';
import { DELETE as unhold, POST as hold } from '@/app/api/portfolio/route';
import { GET as changes } from '@/app/api/account/changes/route';
import type { MadeChange } from '../made';

const call = async (handler: (request: NextRequest) => Promise<Response>, method: string, body: object) => {
  const response = await handler(new NextRequest('http://localhost/api', { method, body: JSON.stringify(body) }));
  return { status: response.status, ...((await response.json()) as { ok: boolean; data?: { id: string } }) };
};

const list = async () => {
  const response = await changes();
  return { status: response.status, ...((await response.json()) as { ok: boolean; changes?: MadeChange[]; addsListed?: boolean }) };
};

beforeEach(() => {
  db = fakeDb('u1', {
    stock_tickers: [{ symbol: 'ADBE', company_name: 'Adobe', category: 'software' }],
    user_trade_logs: [
      { id: 'trade-chat', user_id: 'u1', symbol: 'NVDA', quantity_delta: 20, fill_price: 120.2, currency: 'USD', status: 'applied', source: 'chat', created_at: '2026-12-08T09:52:00Z' },
      { id: 'trade-form', user_id: 'u1', symbol: 'AMD', quantity_delta: 5, fill_price: 100, currency: 'USD', status: 'applied', source: 'form', created_at: '2026-12-08T09:53:00Z' },
    ],
  });
});

describe('an add confirmed in Ask', () => {
  it('is noted with what it added, and an add made by hand is not', async () => {
    const asked = await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    await call(watch, 'POST', { symbol: 'MSFT' });
    const bought = await call(hold, 'POST', { symbol: 'AAPL', quantity: 10, averageBuyPrice: 200, source: 'chat' });
    expect(db.tables.confirmed_changes).toEqual([
      expect.objectContaining({ user_id: 'u1', kind: 'add_watchlist', symbol: 'ADBE', target_id: asked.data!.id }),
      expect.objectContaining({ user_id: 'u1', kind: 'add_portfolio', symbol: 'AAPL', target_id: bought.data!.id, quantity: 10, price: 200 }),
    ]);
  });

  it('is noted only for the exact source chat, never for any other source value', async () => {
    const others: unknown[] = ['form', 'CHAT', ' chat', 'chat ', true, ['chat'], { source: 'chat' }, null, 1];
    for (const [i, source] of others.entries()) {
      expect((await call(hold, 'POST', { symbol: `T${i}`, quantity: 1, averageBuyPrice: 1, source })).ok).toBe(true);
    }
    expect((await call(watch, 'POST', { symbol: 'MSFT', source: 'Chat' })).ok).toBe(true);
    expect(db.tables.confirmed_changes ?? []).toEqual([]);

    const asked = await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    expect((await call(unwatch, 'DELETE', { id: asked.data!.id, source: 'CHAT' })).ok).toBe(true);
    expect(db.tables.confirmed_changes!.map((row) => row.undone_at)).toEqual([null]);
  });

  it('never blocks the add or its undo when the note itself fails', async () => {
    const from = db.client.from.bind(db.client);
    (db.client as unknown as { from: (table: string) => unknown }).from = (table: string) => {
      if (table === 'confirmed_changes') throw new Error('confirmed_changes is down');
      return from(table);
    };
    const asked = await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    expect(asked).toMatchObject({ status: 200, ok: true });
    expect(db.tables.watchlist_items).toEqual([expect.objectContaining({ symbol: 'ADBE', is_active: true })]);
    expect((await call(hold, 'POST', { symbol: 'AAPL', quantity: 10, averageBuyPrice: 200, source: 'chat' })).ok).toBe(true);
    expect((await call(unwatch, 'DELETE', { id: asked.data!.id, source: 'chat' })).ok).toBe(true);
    expect(db.tables.watchlist_items).toEqual([expect.objectContaining({ symbol: 'ADBE', is_active: false })]);
  });

  it('is marked undone when Ask or the changes page undoes it, and not when it is removed by hand', async () => {
    const asked = await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    expect((await call(unwatch, 'DELETE', { id: asked.data!.id })).ok).toBe(true);
    expect(db.tables.confirmed_changes![0]!.undone_at).toBeNull();

    await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    expect((await call(unwatch, 'DELETE', { id: asked.data!.id, source: 'chat' })).ok).toBe(true);
    expect(db.tables.confirmed_changes!.map((row) => row.undone_at === null)).toEqual([true, false]);
  });

  it('lists Ask trades and adds for the reader, with what each can do now', async () => {
    const asked = await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    const bought = await call(hold, 'POST', { symbol: 'AAPL', quantity: 10, averageBuyPrice: 200, source: 'chat' });
    await call(unhold, 'DELETE', { id: bought.data!.id, source: 'chat' });

    const read = await list();
    expect(read).toMatchObject({ ok: true, addsListed: true });
    const byId = Object.fromEntries(read.changes!.map((change) => [change.kind === 'log_trade' ? change.id : change.symbol, change]));
    expect(Object.keys(byId).sort()).toEqual(['AAPL', 'ADBE', 'trade-chat']);
    expect(byId.ADBE).toMatchObject({ state: 'done', target: asked.data!.id, company: 'Adobe · Software' });
    expect(byId.AAPL).toMatchObject({ state: 'undone', shares: 10, price: 200 });
    expect(byId['trade-chat']).toMatchObject({ state: 'done', shares: 20, price: 120.2, currency: 'USD' });
  });
});

describe('an old trade the database filled in as US dollars', () => {
  it('has no currency Lyra can name on an Australian share, and its row is left as saved', async () => {
    const saved = { id: 'old', user_id: 'u1', symbol: 'BHP.AX', quantity_delta: 10, fill_price: 45.1, currency: 'USD', status: 'applied', source: 'chat', created_at: '2026-07-08T09:52:00Z' };
    db.tables.user_trade_logs!.push(saved);
    const { changes: read } = await list();
    expect(read!.map(({ id, currency }) => [id, currency])).toEqual([['trade-chat', 'USD'], ['old', 'unknown']]);
    expect(saved.currency).toBe('USD');
  });
});

describe('a database without migration 118', () => {
  beforeEach(() => db.missing.add('confirmed_changes'));

  it('still takes every add and its undo', async () => {
    const asked = await call(watch, 'POST', { symbol: 'ADBE', source: 'chat' });
    expect(asked.ok).toBe(true);
    expect((await call(hold, 'POST', { symbol: 'AAPL', quantity: 1, averageBuyPrice: 1, source: 'chat' })).ok).toBe(true);
    expect((await call(unwatch, 'DELETE', { id: asked.data!.id, source: 'chat' })).ok).toBe(true);
  });

  it('lists the Ask trades alone, with no error, and says adds are not listed', async () => {
    const read = await list();
    expect(read).toMatchObject({ status: 200, ok: true, addsListed: false });
    expect(read.changes!.map((change) => change.id)).toEqual(['trade-chat']);
  });
});

describe('the changes list', () => {
  it('says so when the trade log cannot be read, instead of an empty list', async () => {
    db.missing.add('user_trade_logs');
    expect(await list()).toMatchObject({ status: 500, ok: false });
  });
});
