/**
 * The two-tap pretend trade through its own address, for a signed-in reader on a site with accounts. The
 * database, the network and the models are stood in for, so a test can say what was touched and what was not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

type Call = { table: string; action: string; values?: unknown; where: Record<string, unknown> };
const db = vi.hoisted(() => ({
  user: 'reader-a' as string | null,
  signInError: null as { name: string } | null,
  cash: 5000,
  /** How many more times the sign-in answers before it is lost. */
  signInsLeft: Infinity,
  saves: [] as Array<Record<string, unknown>>,
  answer: { data: [{ saved_trade_id: 'trade-1', already_saved: false }] as unknown, error: null as { code: string } | null },
  own: [] as Call[],
  service: [] as Call[],
  serviceError: null as { code: string } | null,
  /** When the scan read its prices, and the day of the index fund's latest close. NOW is Thursday 24 December, 18:00 in New York. */
  scanned: '2026-12-24T18:00:00Z',
  indexDay: '2026-12-24',
}));
const model = vi.hoisted(() => vi.fn(() => Promise.reject(new Error('a model was asked'))));

const signedIn = () => (db.signInsLeft-- > 0 && db.user ? { id: db.user } : null);

/** A client that records every table it is used on. The reader's own one holds an account and nothing else. */
function client(log: Call[], failure: () => { code: string } | null) {
  return {
    auth: { getUser: async () => ({ data: { user: signedIn() }, error: db.signInError }) },
    from: (table: string) => {
      const call: Call = { table, action: 'select', where: {} };
      let one = false;
      const settle = async () => {
        log.push(call);
        if (failure()) return { data: null, error: failure() };
        const account = { id: 'acct', starting_cash: db.cash, currency: 'USD' };
        return { data: table === 'paper_accounts' ? (one ? account : [account]) : one ? null : [], error: null };
      };
      const query = {
        select: () => query,
        insert: (values: unknown) => (Object.assign(call, { action: 'insert', values }), query),
        update: (values: unknown) => (Object.assign(call, { action: 'update', values }), query),
        upsert: (values: unknown) => (Object.assign(call, { action: 'upsert', values }), query),
        delete: () => (Object.assign(call, { action: 'delete' }), query),
        eq: (column: string, value: unknown) => ((call.where[column] = value), query),
        is: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: () => ((one = true), query),
        single: () => ((one = true), query),
        then: (done: (value: unknown) => unknown, failed: (reason: unknown) => unknown) => settle().then(done, failed),
      };
      return query;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      db.saves.push({ name, ...args });
      return db.answer;
    },
  };
}

vi.mock('@/lib/supabase/server', () => ({
  getSessionUser: async () => signedIn(),
  createSupabaseServerClient: async () => client(db.own, () => null),
  createSupabaseServiceClient: () => client(db.service, () => db.serviceError),
}));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, signals: demoDashboardData.signals.map((row) => ({ ...row, lastUpdated: db.scanned })) }) }));
vi.mock('@/lib/world/fetch', async (original) => ({ ...(await original<typeof import('@/lib/world/fetch')>()), describeHolding: async () => ({ last: 612.5, session: db.indexDay }) }));
vi.mock('@/lib/ai/run-agent', () => ({ runTradeReadiness: model }));

import { NextRequest } from 'next/server';
import { listFlags } from '@/lib/trading/notifications-store';
import { signClaim } from '@/lib/trading/intent-signing';
import { POST } from '../route';

const cheapest = [...demoDashboardData.signals].filter((row) => row.close > 0 && !row.symbol.includes('.')).sort((a, b) => a.close - b.close)[0];
const NAME = cheapest.symbol;
const NOW = new Date('2026-12-24T23:00:00Z');
let visit = 0;
const ask = async (body: unknown) => {
  const request = new NextRequest('http://localhost/api/trading/paper-try', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': `203.0.113.${visit}` } });
  const response = await POST(request);
  const answer = (await response.json()) as Record<string, unknown> & { ok: boolean; blocking?: Array<{ id: string }>; order: { id: string; symbol: string; quantity: number; price: number }; token: string };
  return { ...answer, status: response.status };
};
const check = (over: object = {}) => ask({ action: 'check', symbol: NAME, quantity: 2, ...over });
const idea = { cameFrom: 'stock_page', reason: ' Sales are growing ' };
const buy = async (over: object = {}) => {
  const { order, token } = await check();
  return ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea, ...over });
};
const outside = vi.fn(() => Promise.reject(new Error('the network was used')));

beforeEach(() => {
  visit += 1;
  Object.assign(db, { user: `reader-${visit}`, signInError: null, cash: 5000, signInsLeft: Infinity, saves: [], own: [], service: [], serviceError: null, scanned: '2026-12-24T18:00:00Z', indexDay: '2026-12-24', answer: { data: [{ saved_trade_id: 'trade-1', already_saved: false }], error: null } });
  model.mockClear();
  outside.mockClear();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubGlobal('fetch', outside);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('two taps', () => {
  it('checks the order, then buys it with pretend money and keeps the idea in the same save', async () => {
    const first = await check();
    expect(first).toMatchObject({ ok: true, order: { symbol: NAME, quantity: 2, currency: 'USD' } });
    expect(db.saves).toEqual([]);

    const second = await ask({ action: 'buy', ...first.order, token: first.token, idea, price: undefined, total: undefined, fee: undefined, currency: undefined });
    expect(second).toMatchObject({ ok: true, order: { symbol: NAME, quantity: 2, price: first.order.price } });
    expect(db.saves).toHaveLength(1);
    expect(db.saves[0]).toMatchObject({
      name: 'save_paper_fill', p_order_id: first.order.id, p_symbol: NAME, p_quantity: 2, p_reason_code: 'paper_try',
      p_idea: { came_from: 'stock_page', reason: 'Sales are growing', stop_price: null, target_price: null },
    });
  });

  it('writes the price, score and index itself, on that trade and that reader only', async () => {
    await buy();
    const wrote = db.service.filter((call) => call.action !== 'select');
    expect(wrote).toHaveLength(1);
    expect(wrote[0]).toMatchObject({
      table: 'paper_trade_ideas', action: 'update', where: { paper_trade_id: 'trade-1', user_id: db.user },
      values: { currency: 'USD', score_at_entry: cheapest.score, status_at_entry: cheapest.status, index_symbol: 'QQQ' },
    });
    expect((wrote[0].values as { index_entry_price: number }).index_entry_price).toBeGreaterThan(0);
  });

  it('is still bought when the score and index could not be written', async () => {
    db.serviceError = { code: '57014' };
    expect(await buy()).toMatchObject({ ok: true });
  });
});

describe('what it can never do', () => {
  it('asks no model, uses no outside service, sends no alert and writes to no table but the practice ones', async () => {
    expect(await buy()).toMatchObject({ ok: true });
    expect(model).not.toHaveBeenCalled();
    expect(outside).not.toHaveBeenCalled();
    expect(listFlags(db.user!, 20)).toEqual([]);
    const written = [...db.own, ...db.service].filter((call) => call.action !== 'select').map((call) => call.table);
    expect([...new Set(written)].sort()).toEqual(['paper_equity_snapshots', 'paper_trade_ideas']);
    expect(db.saves.map((save) => save.name)).toEqual(['save_paper_fill']);
  });

  it('refuses an order bigger than the practice account allows, and gives no token for it', async () => {
    const answer = await check({ quantity: 10_000 });
    expect(answer.ok).toBe(false);
    expect(answer.blocking?.map((row) => row.id)).toContain('max_order_notional');
    expect(answer.token).toBeUndefined();
  });

  it('refuses an order over the practice cash at either tap', async () => {
    db.cash = 100;
    const refused = await check();
    expect(refused).toMatchObject({ ok: false, blocking: [{ id: 'practice_cash' }] });
    expect(refused.token).toBeUndefined();

    db.cash = 5000;
    const { order, token } = await check();
    db.cash = 100;
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false, saved: 'over_cash' });
    expect(db.saves).toEqual([]);
  });

  it('warns about a large position and still lets it through', async () => {
    db.cash = cheapest.close * 4;
    expect(await check()).toMatchObject({ ok: true, warnings: [{ id: 'max_position_pct' }] });
  });

  it.each([
    ['more shares', { quantity: 3 }],
    ['another name', { symbol: demoDashboardData.signals.find((row) => row.symbol !== NAME)!.symbol }],
    ['a made-up token', { token: 'x'.repeat(43) }],
  ])('buys nothing when the order was checked for something else: %s', async (_what, over) => {
    expect(await buy(over)).toMatchObject({ ok: false, checkAgain: true });
    expect(db.saves).toEqual([]);
  });

  it('buys nothing on a token from the other pretend trade path', async () => {
    const { order } = await check();
    const token = signClaim({ id: order.id, symbol: order.symbol, side: 'buy', quantity: order.quantity, owner: db.user!, stage: 'approved', tour: false });
    expect(await buy({ id: order.id, token })).toMatchObject({ ok: false, checkAgain: true });
  });

  it('buys nothing for one reader on the token of another', async () => {
    const { order, token } = await check();
    db.user = 'someone-else';
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false, checkAgain: true });
    expect(db.saves).toEqual([]);
  });

  it('refuses a price, a score or a result sent by the browser', async () => {
    for (const extra of [{ entry_price: 1 }, { score_at_entry: 99 }, { return_5d: 50 }]) {
      expect((await buy({ idea: { ...idea, ...extra } })).status).toBe(400);
    }
    expect((await buy({ price: 1 })).status).toBe(400);
    expect(db.saves).toEqual([]);
  });
});

describe('an old price', () => {
  const wroteIndex = () => (db.service.find((call) => call.action === 'update')!.values as { index_entry_price: number | null }).index_entry_price;

  it.each([
    ['four days', '2026-12-20T20:00:00Z'],
    ['ten days', '2026-12-14T20:00:00Z'],
    ['sixty days', '2026-10-25T20:00:00Z'],
  ])('is refused at the first tap: %s', async (_age, scanned) => {
    db.scanned = scanned;
    const answer = await check();
    expect(answer.ok).toBe(false);
    expect(answer.reason).toMatch(/^Lyra's last price for \S+ is from \w{3} \d+ \w+, which is too old to buy at\.$/);
    expect(answer.token).toBeUndefined();
  });

  it('is refused at the second tap, when the scan fell back to an old row after the check', async () => {
    const { order, token } = await check();
    db.scanned = '2026-12-14T20:00:00Z';
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false });
    expect(db.saves).toEqual([]);
  });

  it('is measured to the second tap, not the first', async () => {
    // 23:58 in New York on Monday, with Friday's price: one trading day old. Past midnight it is two.
    vi.setSystemTime(new Date('2026-12-22T04:58:00Z'));
    db.scanned = '2026-12-18T21:00:00Z';
    const { ok, order, token } = await check();
    expect(ok).toBe(true);
    vi.setSystemTime(new Date('2026-12-22T05:05:00Z'));
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false });
    expect(db.saves).toEqual([]);
  });

  it('is refused when Lyra cannot tell how old it is', async () => {
    db.scanned = '';
    expect(await check()).toMatchObject({ ok: false, reason: `Lyra can't tell when its price for ${NAME} is from, so it can't be used.` });
  });

  it('is not the last close before Christmas and the weekend after it', async () => {
    vi.setSystemTime(new Date('2026-12-27T23:00:00Z'));
    expect(await buy()).toMatchObject({ ok: true });
    expect(wroteIndex()).toBeGreaterThan(0);
  });

  it('is never kept as the index price at the buy', async () => {
    db.indexDay = '2026-12-14';
    expect(await buy()).toMatchObject({ ok: true });
    expect(wroteIndex()).toBeNull();
  });
});

describe('when it cannot be done', () => {
  it('asks for a new check once the old one is 15 minutes old', async () => {
    const { order, token } = await check();
    const again = { action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea };
    vi.setSystemTime(new Date(NOW.getTime() + 14 * 60_000));
    expect(await ask(again)).toMatchObject({ ok: true });
    vi.setSystemTime(new Date(NOW.getTime() + 15 * 60_000 + 1));
    expect(await ask(again)).toMatchObject({ ok: false, checkAgain: true });
    expect(db.saves).toHaveLength(1);
  });

  it('asks a visitor to sign in, and says when the sign-in could not be checked', async () => {
    db.user = null;
    expect(await check()).toMatchObject({ ok: false, status: 401, signIn: true });
    db.signInError = { name: 'AuthRetryableFetchError' };
    expect(await check()).toMatchObject({ ok: false, status: 503 });
  });

  it('never says bought when the sign-in is lost on the way to the save', async () => {
    const { order, token } = await check();
    const outcomes = new Set<boolean>();
    for (let signInsLeft = 0; signInsLeft <= 6; signInsLeft += 1) {
      Object.assign(db, { signInsLeft, saves: [] });
      const { ok } = await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea });
      expect(ok).toBe(db.saves.length > 0);
      outcomes.add(ok);
    }
    expect(outcomes).toEqual(new Set([false, true]));
  });

  it('says a stop above the price or a target below it makes no sense', async () => {
    expect(await buy({ idea: { ...idea, stopPrice: cheapest.close * 2 } })).toMatchObject({ ok: false, reason: 'Your stop needs to be below the price.' });
    expect(await buy({ idea: { ...idea, targetPrice: cheapest.close / 2 } })).toMatchObject({ ok: false, reason: 'Your target needs to be above the price.' });
    expect(db.saves).toEqual([]);
  });

  it('never says bought when the save was refused, or when nothing can keep the idea yet', async () => {
    db.answer = { data: null, error: { code: '23514' } };
    expect(await buy()).toMatchObject({ ok: false, saved: 'not_saved' });
    db.answer = { data: null, error: { code: 'PGRST202' } };
    expect(await buy()).toMatchObject({ ok: false, saved: 'not_saved' });
    expect([...db.own].filter((call) => call.table === 'paper_trades' && call.action === 'insert')).toEqual([]);
  });

  it('says so when Lyra has no scan for the name', async () => {
    expect(await check({ symbol: 'NOSUCH' })).toMatchObject({ ok: false, reason: 'Lyra has no scan for NOSUCH yet, so there is no price to use.' });
  });
});
