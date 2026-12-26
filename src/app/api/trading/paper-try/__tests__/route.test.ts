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
  currency: 'USD',
  /** When the scan read its prices, and the index fund's closes. NOW is Thursday 24 December, 18:00 in New York. */
  scanned: '',
  indexCloses: {} as Record<string, number>,
  /** What a later reading of the scan holds for the name, when it has changed since the order was checked. */
  later: null as { close: number; lastUpdated: string } | null,
  /** The account's currency for one unit of the share's own, or none. */
  rate: 1.5 as number | null,
  /** The scan could not be read, or the read itself broke. */
  scan: 'read' as 'read' | 'unread' | 'broken',
  /** The reader's saved trades with an order's id. */
  trades: [{ id: 'trade-1' }] as Array<{ id: string }> | null,
  /** The day of the name's results. */
  results: null as string | null,
  year: { currency: 'USD', points: [{ date: '2025-12-26', value: 100 }, { date: '2026-07-14', value: 120 }, { date: '2026-10-09', value: 90 }, { date: '2026-12-23', value: 110 }] },
}));
const model = vi.hoisted(() => vi.fn(() => Promise.reject(new Error('a model was asked'))));

const signedIn = () => (db.signInsLeft-- > 0 && db.user ? { id: db.user } : null);

/** A client that records every table it is used on. The reader's own one holds an account and nothing else. */
function client(log: Call[], failure: () => { code: string } | null) {
  return {
    auth: { getUser: async () => ({ data: { user: signedIn() }, error: db.signInError }) },
    from: (table: string) => {
      const call: Call = { table, action: 'select', where: {} };
      const days = { from: '', to: '9999' };
      let one = false;
      const settle = async () => {
        log.push(call);
        if (failure()) return { data: null, error: failure() };
        if (table === 'company_events') return { data: db.results && db.results >= days.from && db.results <= days.to ? [{ event_date: db.results, source_name: 'Finnhub' }] : [], error: null };
        if (table === 'paper_trades' && 'source_order_id' in call.where) return { data: db.trades, error: db.trades ? null : { code: '57014' } };
        const account = { id: 'acct', starting_cash: db.cash, currency: db.currency };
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
        gte: (_column: string, day: string) => ((days.from = day), query),
        lte: (_column: string, day: string) => ((days.to = day), query),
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
vi.mock('@/lib/data', () => ({ getDashboardData: async (history?: { symbol: string; receive: (series: unknown) => void }) => { if (db.scan === 'broken') throw new Error('the read broke'); if (db.scan === 'unread') return { ...demoDashboardData, mode: 'supabase', signals: [], unavailable: true }; history?.receive(db.year); return { ...demoDashboardData, signals: [...demoDashboardData.signals, { ...cheapest, symbol: ASX_NAME }].map((row) => ({ ...row, lastUpdated: db.scanned, ...(!history && row.symbol === cheapest.symbol ? db.later : null) })) }; } }));
// The risk line's two SEC reads. What they answer is tested beside the line itself (paper-risk.test.ts).
vi.mock('@/lib/sec/read', () => ({ readSecCompany: async () => null }));
vi.mock('@/lib/emerging-winner/insider-filings', () => ({ getInsiderFilings: async () => ({ status: 'unavailable' }) }));
vi.mock('@/lib/fx', async (original) => ({ ...(await original<typeof import('@/lib/fx')>()), fxRate: async (from: string, to: string) => (db.rate ? { rate: db.rate, from, to, session: '2026-12-23' } : null) }));
vi.mock('@/lib/cache', async (original) => ({ ...(await original<typeof import('@/lib/cache')>()), cached: (_key: string, _seconds: number, read: () => unknown) => read() }));
vi.mock('@/lib/world/fetch', async (original) => ({ ...(await original<typeof import('@/lib/world/fetch')>()), fetchDailyBars: async (symbol: string) => {
  const [timezone, hour] = symbol.endsWith('.AX') ? ['Australia/Sydney', '01'] : ['America/New_York', '17'];
  return { closes: Object.values(db.indexCloses), times: Object.keys(db.indexCloses).map((day) => Date.parse(`${day}T${hour}:00:00Z`) / 1000), timezone, period: null };
} }));
vi.mock('@/lib/ai/run-agent', () => ({ runTradeReadiness: model }));
const bank = vi.hoisted(() => ({ rates: null as null | { dates: string[]; audPerUsd: number[]; source: string; readOn: string } }));
vi.mock('@/lib/market/aud-per-usd-read', async (original) => ({ ...(await original<typeof import('@/lib/market/aud-per-usd-read')>()), readAudPerUsd: async () => bank.rates }));

import { NextRequest } from 'next/server';
import { listFlags } from '@/lib/trading/notifications-store';
import { signClaim } from '@/lib/trading/intent-signing';
import { POST, maxDuration } from '../route';

const cheapest = [...demoDashboardData.signals].filter((row) => row.close > 0 && !row.symbol.includes('.')).sort((a, b) => a.close - b.close)[0];
const NAME = cheapest.symbol;
const ASX_NAME = 'BHP.AX';
const NOW = new Date('2026-12-24T23:00:00Z');
let visit = 0;
const ask = async (body: unknown) => {
  const request = new NextRequest('http://localhost/api/trading/paper-try', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': `203.0.113.${visit}` } });
  const response = await POST(request);
  const answer = (await response.json()) as Record<string, unknown> & { ok: boolean; blocking?: Array<{ id: string }>; order: { id: string; symbol: string; quantity: number; price: number }; token: string };
  return { ...answer, status: response.status };
};
type Size = { amount: number | null; shares: number; cost: number; costOwn: number; currencyCost: number | null; cashLeft: number; token: string | null; accountShare: number | null; mostShares: boolean; refused?: { headline: string; line: string } };
type Offer = { ok: boolean; status: number; reason?: string; id: string; symbol: string; priceFrom: string; account: string; cash: number; oneCosts: number; smallest: number; rate: unknown; risk: unknown; currency: string; price: number; sizes: Size[] };
const offer = async (over: object = {}) => (await ask({ action: 'offer', symbol: NAME, ...over })) as unknown as Offer;
/** The first tap for a set number of shares, as a plan makes it: the one order it allows. */
const check = async ({ quantity = 2, ...over }: { quantity?: number; symbol?: string } = {}) => {
  const answer = await offer({ shares: quantity, ...over });
  const size = answer.sizes?.[0];
  return { ...answer, ok: answer.ok && Boolean(size?.token), order: { id: answer.id, symbol: answer.symbol, quantity }, token: size?.token ?? undefined, refused: size?.refused };
};
const idea = { cameFrom: 'stock_page', reason: ' Sales are growing ' };
const buy = async (over: object = {}) => {
  const { order, token } = await check();
  return ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea, ...over });
};
const outside = vi.fn(() => Promise.reject(new Error('the network was used')));

beforeEach(() => {
  visit += 1;
  Object.assign(db, { user: `reader-${visit}`, scan: 'read', signInError: null, cash: 5000, trades: [{ id: 'trade-1' }], signInsLeft: Infinity, saves: [], own: [], service: [], serviceError: null, currency: 'USD', scanned: '2026-12-24T18:00:00Z', rate: 1.5, results: null, later: null, indexCloses: { '2026-12-23': 600, '2026-12-24': 612.5 }, answer: { data: [{ saved_trade_id: 'trade-1', already_saved: false }], error: null } });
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

describe('what became of a buy with no answer', () => {
  const became = async (over: object = {}) => {
    const { order, token } = await check();
    db.own = [];
    return ask({ action: 'bought', ...order, token, ...over });
  };

  it('says whether that order was saved for this reader, and buys nothing', async () => {
    expect(await became()).toMatchObject({ ok: true, bought: true });
    expect(db.own.find((call) => call.table === 'paper_trades')?.where).toMatchObject({ user_id: db.user, source_order_id: expect.stringContaining(`intent_${NAME}_`) });
    db.trades = [];
    expect(await became()).toMatchObject({ ok: true, bought: false });
    expect(db.saves).toEqual([]);
  });

  it('never says "not bought" when the trades could not be read', async () => {
    db.trades = null;
    const answer = await became();
    expect(answer).toMatchObject({ ok: false, reason: 'Lyra could not check your last buy just now.' });
    expect(answer).not.toHaveProperty('bought');
  });

  it("says nothing of an order that was checked for someone else", async () => {
    const { order, token } = await check();
    db.user = `other-${visit}`;
    const answer = await ask({ action: 'bought', ...order, token });
    expect(answer).toMatchObject({ ok: false, notYours: true });
    expect(answer).not.toHaveProperty('bought');
  });
});

describe('two taps', () => {
  it('checks the order, then buys it with pretend money and keeps the idea in the same save', async () => {
    const first = await check();
    expect(first).toMatchObject({ ok: true, order: { symbol: NAME, quantity: 2 }, currency: 'USD' });
    expect(db.saves).toEqual([]);

    const second = await ask({ action: 'buy', ...first.order, token: first.token, idea, upTo: first.sizes[0].costOwn });
    expect(second).toMatchObject({ ok: true, order: { symbol: NAME, quantity: 2 } });
    const { price, total, fee } = second.order as unknown as { price: number; total: number; fee: number };
    expect(total + fee).toBeCloseTo(first.sizes[0].costOwn, 2);
    expect(price).toBeGreaterThan(first.price);
    expect(db.saves).toHaveLength(1);
    expect(db.saves[0]).toMatchObject({
      name: 'save_paper_fill', p_order_id: first.order.id, p_symbol: NAME, p_quantity: 2, p_reason_code: 'paper_try',
      p_idea: { came_from: 'stock_page', reason: 'Sales are growing', stop_price: null, target_price: null },
    });
  });

  it('names the day its price is from, and keeps a buy from the practice ticket as the reader\'s own idea', async () => {
    const first = await offer();
    expect(first).toMatchObject({ ok: true, from: { sessions: [{ market: 'US', day: '2026-12-24' }] } });
    const size = first.sizes.find((one) => one.token)!;
    expect(await ask({ action: 'buy', id: first.id, symbol: first.symbol, quantity: size.shares, token: size.token, upTo: size.costOwn, idea: { cameFrom: 'own_idea' } })).toMatchObject({ ok: true });
    expect(db.saves).toHaveLength(1);
    expect(db.saves[0]).toMatchObject({ p_quantity: size.shares, p_idea: { came_from: 'own_idea', reason: null, stop_price: null, target_price: null } });
  });

  it('keeps with the trade the reason tags the sheet showed, worked out from the scan at the buy', async () => {
    const first = await check();
    const shown = (first as unknown as { reasons: Array<{ short: string; long: string }> }).reasons;
    expect(Array.isArray(shown)).toBe(true);
    expect(await ask({ action: 'buy', ...first.order, token: first.token, idea })).toMatchObject({ ok: true });
    // The same tags, in the trade's own snapshot beside the day its price is from: Lyra's part, not the reader's reason.
    const kept = (db.saves[0] as { p_signal: { reasons: unknown; priceDay: string } }).p_signal;
    expect(kept.reasons).toEqual(shown);
    expect(kept.priceDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(db.saves[0]).toMatchObject({ p_idea: { reason: 'Sales are growing' } });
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

  it('is bought at the price that was checked, on the day kept with it, when a later reading of the scan differs', async () => {
    const first = await check();
    db.later = { close: first.price * 1.2, lastUpdated: '2026-12-23T18:00:00Z' };
    const second = await ask({ action: 'buy', ...first.order, token: first.token, idea, upTo: first.sizes[0].costOwn });
    expect(second.ok).toBe(true);
    // The price paid is the checked one with its slippage, far below the later reading's.
    expect(second.order.price).toBeGreaterThanOrEqual(first.price);
    expect(second.order.price).toBeLessThan(first.price * 1.1);
    expect(db.saves[0]).toMatchObject({ p_fill_price: second.order.price, p_signal: { close: first.price, priceDay: '2026-12-24' } });
  });

  it('keeps the same price, day, score and index wherever the trade was started, and only the place differs', async () => {
    const places = ['stock_page', 'goal_card', 'plan', 'ask', 'message'];
    const kept = [];
    for (const cameFrom of places) {
      Object.assign(db, { user: `reader-${visit}-${cameFrom}`, saves: [], service: [] });
      expect(await buy({ idea: { cameFrom } })).toMatchObject({ ok: true });
      const { p_fill_price, p_quantity, p_fee, p_signal, p_idea } = db.saves[0] as Record<string, unknown> & { p_idea: { came_from: string } };
      expect(p_idea.came_from).toBe(cameFrom);
      kept.push({ p_fill_price, p_quantity, p_fee, p_signal, lyras: db.service.find((call) => call.action === 'update')?.values });
    }
    expect(kept[0]).toMatchObject({ p_signal: { priceDay: '2026-12-24' }, lyras: { entry_price: kept[0]!.p_fill_price, index_symbol: 'QQQ' } });
    for (const each of kept) expect(each).toEqual(kept[0]);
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
    expect(answer.refused?.headline).toBeTruthy();
    expect(answer.token).toBeUndefined();
  });

  it('refuses an order over the practice cash at either tap', async () => {
    db.cash = 100;
    const refused = await check();
    expect(refused).toMatchObject({ ok: false, refused: { headline: 'More than your practice cash.' } });
    expect(refused.token).toBeUndefined();

    db.cash = 5000;
    const { order, token } = await check();
    db.cash = 100;
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false, saved: 'over_cash' });
    expect(db.saves).toEqual([]);
  });

  it('lets a position through that is large for the practice account, and says how much of it that is', async () => {
    db.cash = cheapest.close * 4;
    const answer = await check();
    expect(answer).toMatchObject({ ok: true });
    expect(answer.sizes[0].accountShare).toBeCloseTo(50, 0);
  });

  it('gives no share of the account for an order it refuses', async () => {
    db.cash = 100;
    expect((await check()).sizes[0].accountShare).toBeNull();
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

describe('the day a price is from', () => {
  const CLOSE = { US: (day: string) => `${day}T21:00:00Z`, ASX: (day: string) => `${day}T05:00:00Z` };
  const wroteIndex = () => (db.service.find((call) => call.action === 'update')!.values as { index_entry_price: number | null }).index_entry_price;
  const at = (now: string, scanned: string) => {
    vi.setSystemTime(new Date(now));
    db.scanned = scanned;
  };

  // Christmas Day 2026 is a Friday. New York opens again on Monday 28 December, and Sydney on Tuesday 29 December.
  it.each([
    ['US', 'Christmas Day', '2026-12-25T17:00:00Z'],
    ['US', 'Boxing Day', '2026-12-26T17:00:00Z'],
    ['US', 'Monday before the open', '2026-12-28T14:00:00Z'],
    ['ASX', 'Christmas Day', '2026-12-25T01:00:00Z'],
    ['ASX', 'Boxing Day', '2026-12-26T01:00:00Z'],
    ['ASX', 'the Monday holiday', '2026-12-28T01:00:00Z'],
    ['ASX', 'Tuesday before the open', '2026-12-28T22:00:00Z'],
  ] as const)('is fine when it is the last close before the holiday, and refused when it is the one before that: %s, %s', async (exchange, _day, now) => {
    const symbol = exchange === 'ASX' ? ASX_NAME : NAME;
    db.currency = exchange === 'ASX' ? 'AUD' : 'USD';
    at(now, CLOSE[exchange]('2026-12-24'));
    const { order, token } = await check({ symbol });
    const second = { action: 'buy', id: order.id, symbol, quantity: order.quantity, token, idea };
    expect(await ask(second)).toMatchObject({ ok: true });
    expect(db.saves[0]).toMatchObject({ p_symbol: symbol, p_signal: { priceDay: '2026-12-24' } });
    expect(wroteIndex()).toBe(612.5);

    db.scanned = CLOSE[exchange]('2026-12-23');
    const refused = { ok: false, reason: "The latest price Lyra has for this is from 23 Dec, so it can't be tried yet." };
    expect(await check({ symbol })).toMatchObject(refused);
    expect(await ask(second)).toMatchObject(refused);
    expect(db.saves).toHaveLength(1);
  });

  it('is refused once a later session has finished without a new price', async () => {
    db.currency = 'AUD';
    at('2026-12-29T06:00:00Z', CLOSE.ASX('2026-12-24'));
    expect(await check({ symbol: ASX_NAME })).toMatchObject({ ok: false, reason: "The latest price Lyra has for this is from 24 Dec, so it can't be tried yet." });
  });

  it('is refused when the scan stopped two months ago, with no token to go on', async () => {
    db.scanned = CLOSE.US('2026-10-26');
    const answer = await check();
    expect(answer).toMatchObject({ ok: false, wait: true, reason: "The latest price Lyra has for this is from 26 Oct, so it can't be tried yet." });
    expect(answer.token).toBeUndefined();
  });

  it('is checked again at the second tap, when the session has finished since the first', async () => {
    at('2026-12-21T20:55:00Z', CLOSE.US('2026-12-18'));
    const { ok, order, token } = await check();
    expect(ok).toBe(true);
    vi.setSystemTime(new Date('2026-12-21T21:05:00Z'));
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false, reason: "The latest price Lyra has for this is from 18 Dec, so it can't be tried yet." });
    expect(db.saves).toEqual([]);
  });

  it('is refused when Lyra cannot tell which day it is from', async () => {
    db.scanned = '';
    expect(await check()).toMatchObject({ ok: false, reason: "Lyra can't tell which day its price for this is from, so it can't be tried yet." });
  });

  it('is the day the index is read on, even when the index has a newer price', async () => {
    at('2026-12-24T15:00:00Z', CLOSE.US('2026-12-23'));
    expect(await buy()).toMatchObject({ ok: true });
    expect(db.saves[0]).toMatchObject({ p_signal: { priceDay: '2026-12-23' } });
    expect(wroteIndex()).toBe(600);
  });

  it('leaves the index empty when it has no price for that day', async () => {
    db.indexCloses = { '2026-12-14': 590 };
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

  it('ends before the sheet stops waiting (no-answer-in-time.test.tsx)', () => {
    expect(maxDuration).toBeLessThanOrEqual(30);
  });

  it('says a scan that was not read was not read, and never that there is none', async () => {
    const { order, token } = await check();
    db.scan = 'unread';
    expect(await offer()).toMatchObject({ ok: false, reason: 'Lyra could not read its scan just now, so try again.' });
    // The same for a buy: nothing was bought, so nobody is sent to look for a trade.
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ ok: false, reason: 'Lyra could not read its scan just now, so try again.' });
  });

  it('sends nobody to look for a trade when the first tap breaks, and does when a buy breaks', async () => {
    const { order, token } = await check();
    db.scan = 'broken';
    expect(await offer()).toMatchObject({ status: 500, ok: false, reason: 'Lyra could not read a price just now, so try again.' });
    expect(await ask({ action: 'buy', id: order.id, symbol: order.symbol, quantity: order.quantity, token, idea })).toMatchObject({ status: 500, ok: false, reason: 'Check your practice account before you try again, because Lyra could not finish that.' });
  });
});

describe('what each amount buys', () => {
  it('is as many whole shares as fit with the fee, and never more than the practice cash', async () => {
    const answer = await offer();
    expect(answer.sizes.map((size) => size.amount)).toEqual([500, 1000, 2000]);
    for (const size of answer.sizes) {
      expect(size.cost).toBeLessThanOrEqual(size.amount!);
      expect(size.cost + answer.price * 1.01).toBeGreaterThan(size.amount!);
      expect(size.cashLeft).toBeCloseTo(5000 - size.cost, 2);
    }
    expect(answer.sizes.map((size) => size.currencyCost)).toEqual([0, 0, 0]);
    db.cash = 1500;
    expect((await offer()).sizes.map((size) => size.amount)).toEqual([500, 1000]);
    db.cash = 400;
    expect(await offer()).toMatchObject({ ok: true, cash: 400, smallest: 500, sizes: [] });
  });

  it("is worked out in the account's own currency, at a rate with its day", async () => {
    db.currency = 'AUD';
    const answer = await offer();
    expect(answer).toMatchObject({ account: 'AUD', currency: 'USD', priceFrom: 'Yahoo Finance', rate: { rate: 1.5, day: '2026-12-23' } });
    for (const size of answer.sizes) {
      expect(size.cost).toBeLessThanOrEqual(size.amount!);
      expect(size.cost).toBeCloseTo(size.costOwn * 1.5, 1);
      expect(size.currencyCost).toBeGreaterThan(0);
    }
    db.rate = null;
    expect(await offer()).toMatchObject({ ok: false, reason: 'Lyra has no exchange rate it can use right now, so try again.' });
  });

  it('is nothing, with no way to buy, when one share costs more than the amount', async () => {
    db.currency = 'AUD';
    db.rate = 1200 / cheapest.close;
    const answer = await offer();
    expect(answer.oneCosts).toBeGreaterThan(1000);
    expect(answer.sizes.map(({ shares, token }) => [shares, Boolean(token)])).toEqual([[0, false], [0, false], [1, true]]);
  });

  it('can be bought once: every amount in one offer is the same order', async () => {
    const { id, sizes } = await offer();
    const press = (size: Size) => ask({ action: 'buy', id, symbol: NAME, quantity: size.shares, token: size.token, idea });
    const both = await Promise.all([press(sizes[0]), press(sizes[1])]);
    expect(both.map((answer) => answer.ok).sort()).toEqual([false, true]);
    expect(db.saves).toHaveLength(1);
  });

  it('takes from the practice cash what the sheet said, currency cost and all', async () => {
    db.currency = 'AUD';
    const { id, sizes } = await offer();
    const size = sizes[1];
    const order = { action: 'buy', id, symbol: NAME, quantity: size.shares, token: size.token, idea };
    expect(await ask({ ...order, upTo: size.costOwn - 0.01 })).toMatchObject({ ok: false, checkAgain: true });
    expect(await ask({ ...order, upTo: size.costOwn })).toMatchObject({ ok: true });
    const saved = db.saves[0] as { p_fee: number; p_fill_price: number; p_quantity: number };
    expect(saved.p_fill_price * saved.p_quantity + saved.p_fee).toBeCloseTo(size.costOwn, 2);
  });

  it('never calls results due once their day has passed, even when the price is from before them', async () => {
    db.scanned = '2026-12-24T18:00:00Z';
    db.results = '2026-12-28';
    expect((await offer()).risk).toMatchObject({ fact: 'Its next results are due Mon 28 Dec.' });
    // Results on the 24th, after the close. It is now Boxing Day, and the latest price is still from the 24th.
    db.results = '2026-12-24';
    expect((await offer()).risk).toEqual({ fact: 'It reports results today.', from: 'They may already be out (Finnhub).' });
    vi.setSystemTime(new Date('2026-12-26T17:00:00Z'));
    expect((await offer()).risk).toMatchObject({ fact: 'Its biggest fall in the past year was 25%, July to October.' });
  });

  it('says what could go wrong before anything is bought', async () => {
    expect((await offer()).risk).toEqual({ fact: 'Its biggest fall in the past year was 25%, July to October.', from: 'US$120.00 on 14 July to US$90.00 on 9 Oct (Yahoo).' });
    expect(db.saves).toEqual([]);
  });
});

describe('the second tap', () => {
  it('buys nothing when it would now cost more than was picked', async () => {
    const { id, sizes } = await offer();
    const order = { action: 'buy', id, symbol: NAME, quantity: sizes[1].shares, token: sizes[1].token, idea };
    expect(await ask({ ...order, upTo: sizes[1].costOwn - 0.01 })).toMatchObject({ ok: false, checkAgain: true, reason: 'Nothing was bought because the price has gone up since you checked.' });
    expect(db.saves).toEqual([]);
    expect(await ask({ ...order, upTo: sizes[1].costOwn })).toMatchObject({ ok: true });
  });

  it('names the days Lyra looks again, from the day of the price, and the fund it is set against', async () => {
    // Thursday 24 December. Christmas Day, New Year's Day and Martin Luther King Day are not counted.
    expect(await buy()).toMatchObject({ checks: { index: 'QQQ', days: [{ days: 5, on: '2027-01-04' }, { days: 20, on: '2027-01-26' }, { days: 60, on: '2027-03-24' }] } });
  });
});

describe('three months of the dollar, for the second view', () => {
  const RATES = { dates: ['2026-06-01', '2026-09-23', '2026-11-06', '2026-12-23'], audPerUsd: [1.61, 1.52, 1.56, 1.5385], source: 'European Central Bank', readOn: '2026-12-24' };
  afterEach(() => void (bank.rates = null));

  it("gives the bank's days from three months back, names the bank, and saves nothing", async () => {
    bank.rates = RATES;
    const answer = await ask({ action: 'dollar' });
    expect(answer).toMatchObject({ ok: true, status: 200, days: ['2026-09-23', '2026-11-06', '2026-12-23'], audPerUsd: [1.52, 1.56, 1.5385], source: 'European Central Bank', worked: 'Worked out by Lyra from euro rates' });
    expect(db.saves).toEqual([]);
    expect(model).not.toHaveBeenCalled();
  });

  it('says there is no line when the bank cannot be read, and makes none up', async () => {
    expect(await ask({ action: 'dollar' })).toEqual({ ok: false, status: 200 });
  });

  it('asks a visitor to sign in, and takes nothing with the action', async () => {
    bank.rates = RATES;
    expect(await ask({ action: 'dollar', symbol: NAME })).toMatchObject({ ok: false, status: 400 });
    db.user = null;
    expect(await ask({ action: 'dollar' })).toMatchObject({ ok: false, status: 401, signIn: true });
  });
});

describe('when the shared guard refuses', () => {
  it('says in words that there were too many tries, on either tap, and buys nothing', async () => {
    const { order, token } = await check();
    for (let asked = 1; asked < 30; asked += 1) await offer();
    expect(await offer()).toEqual({ ok: false, status: 429, reason: 'Too many tries in a minute, so wait a moment and try again.' });
    expect(await ask({ action: 'buy', ...order, token, idea })).toEqual({ ok: false, status: 429, reason: 'Nothing was bought because of too many tries in a minute, so wait a moment and try again.' });
    expect(db.saves).toEqual([]);
  });

  it('never shows its code for a request it could not read', async () => {
    const post = (body: string) => POST(new NextRequest('http://localhost/api/trading/paper-try', { method: 'POST', body, headers: { 'x-forwarded-for': `203.0.113.${visit}` } }));
    for (const [body, status] of [['{', 400], ['x'.repeat(2_000_000), 413]] as const) {
      const response = await post(body);
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ ok: false, reason: 'Enter a name and a whole number of shares.' });
    }
  });
});
