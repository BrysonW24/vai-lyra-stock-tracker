/**
 * A signed-in reader is told a pretend trade filled, or closed, only when their account kept it. The
 * real engine and the real save run here, over a small database held in memory that can refuse a write
 * or lose its answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

type Row = Record<string, unknown>;
type Failure = { code?: string; lost?: boolean; after?: number };
const db = vi.hoisted(() => ({
  user: 'reader-a' as string | null,
  signInError: null as { name: string; status?: number } | null,
  /** The next answers to "who is signed in", used once each, before `user` and `signInError`. */
  nextSignIns: [] as Array<{ user: string | null; error: { name: string; status?: number } | null }>,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  /** Failures by "table.action", used once each. `lost`: the write lands and only its answer is lost. `after`: how many go through first. */
  fail: {} as Record<string, { code?: string; lost?: boolean; after?: number }>,
  nextId: 1,
  /** How the one-step save answers. By default it is not there, as before migration 134. */
  saveStep: null as null | ((args: Record<string, unknown>) => { data: unknown; error: { code?: string } | null }),
}));

function table(name: string) {
  const rows = () => (db.tables[name] ??= []);
  const tests: Array<(row: Row) => boolean> = [];
  let action = 'select';
  let payload: Row[] = [];
  let one = false;
  /** The points on the account's line are the one read here with more rows than it asks for, so its order and its limit count. */
  let sort: { column: string; up: boolean } | null = null;
  let most = Infinity;
  const newest = (found: Row[]) => (sort ? [...found].sort((a, b) => String(a[sort!.column] ?? '').localeCompare(String(b[sort!.column] ?? '')) * (sort!.up ? 1 : -1)) : found).slice(0, most);
  const matches = () => rows().filter((row) => tests.every((test) => test(row)));
  const run = async () => {
    const next: Failure | undefined = db.fail[`${name}.${action}`];
    const failure = next?.after ? undefined : next;
    if (next?.after) next.after -= 1;
    else delete db.fail[`${name}.${action}`];
    if (failure && !failure.lost) return { data: null, error: { code: failure.code } };
    let result: Row[] = [];
    if (action === 'select') result = name === 'paper_equity_snapshots' ? newest(matches()) : matches();
    if (action === 'insert' && payload.some((row) => row.id !== undefined && rows().some((held) => held.id === row.id))) {
      return { data: null, error: { code: '23505' } };
    }
    if (action === 'insert') {
      result = payload.map((row) => ({ id: `row-${db.nextId++}`, ...row }));
      rows().push(...result);
    }
    if (action === 'upsert') {
      for (const row of payload) {
        const held = rows().find((other) => other.paper_account_id === row.paper_account_id && other.symbol === row.symbol);
        const given = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
        if (held) Object.assign(held, given);
        else rows().push({ id: `row-${db.nextId++}`, ...given });
      }
    }
    if (action === 'update') for (const row of matches()) Object.assign(row, payload[0]);
    if (action === 'delete') {
      const gone = matches();
      db.tables[name] = rows().filter((row) => !gone.includes(row));
    }
    if (failure) return { data: null, error: { code: failure.code } };
    return { data: one ? (result[0] ?? null) : result, error: null };
  };
  const query = {
    select: () => query,
    insert: (given: Row[]) => ((action = 'insert'), (payload = given), query),
    upsert: (given: Row[]) => ((action = 'upsert'), (payload = given), query),
    update: (given: Row) => ((action = 'update'), (payload = [given]), query),
    delete: () => ((action = 'delete'), query),
    eq: (column: string, value: unknown) => (tests.push((row) => row[column] === value), query),
    is: (column: string, value: unknown) => (tests.push((row) => (row[column] ?? null) === value), query),
    in: (column: string, values: unknown[]) => (tests.push((row) => values.includes(row[column])), query),
    not: (column: string, _is: string, value: null) => (tests.push((row) => (row[column] ?? null) !== value), query),
    order: (column: string, given?: { ascending?: boolean }) => ((sort = { column, up: given?.ascending ?? true }), query),
    limit: (count: number) => ((most = count), query),
    maybeSingle: () => ((one = true), query),
    single: () => ((one = true), query),
    then: (done: (value: unknown) => unknown, failed: (reason: unknown) => unknown) => run().then(done, failed),
  };
  return query;
}

vi.mock('@/lib/supabase/server', () => ({
  // As the real one: an unchecked sign-in answers with nobody, the same as a visitor.
  getSessionUser: async () => (db.user ? { id: db.user } : null),
  createSupabaseServiceClient: () => ({ from: table }),
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => {
        const { user, error } = db.nextSignIns.shift() ?? { user: db.user, error: db.signInError };
        return { data: { user: user ? { id: user } : null }, error };
      },
    },
    from: table,
    rpc: async (_name: string, args: Record<string, unknown>) => db.saveStep?.(args) ?? { data: null, error: { code: 'PGRST202' } },
  }),
}));
/** What the scan has for a name, when a test says it is something other than the demo row. */
const scan = vi.hoisted(() => ({ change: null as null | ((row: SignalRow) => SignalRow[]) }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => (scan.change ? { ...demoDashboardData, signals: demoDashboardData.signals.flatMap(scan.change) } : demoDashboardData) }));
/** The index fund's daily closes. The demo scan's prices are from 2 June 2026. */
const index = vi.hoisted(() => ({ closes: {} as Record<string, number>, onRead: () => {} }));
vi.mock('@/lib/world/fetch', async (original) => ({ ...(await original<object>()), fetchDailyBars: async () => (index.onRead(), { closes: Object.values(index.closes), times: Object.keys(index.closes).map((day) => Date.parse(`${day}T17:00:00Z`) / 1000), timezone: 'America/New_York', period: null }) }));
/** The split record. Null: it could not be read. `keptAt`: `list` was kept then, and one asked for since is `now`. */
type Splits = Array<{ date: string; factor: number; label: string }> | null;
const splits = vi.hoisted(() => ({ list: [] as Splits, keptAt: Infinity, now: null as Splits }));
vi.mock('@/lib/market/corporate-actions', async (original) => ({ ...(await original<object>()), readActions: async (_symbol: string, _now: number, _fetch: unknown, from = 0) => {
  const list = from > splits.keptAt ? splits.now : splits.list;
  return list && { splits: list, dividends: [], closes: {} };
} }));
const fx = vi.hoisted(() => ({ rate: null as null | { rate: number; from: string; to: string; session: string } }));
vi.mock('@/lib/fx', async (original) => ({ ...(await original<typeof import('@/lib/fx')>()), fxRate: async () => fx.rate }));
vi.mock('@/lib/cache', async (original) => ({
  ...(await original<typeof import('@/lib/cache')>()),
  cached: async (_key: string, _ttl: number, read: () => Promise<unknown>) => read(),
}));

import { NextRequest } from 'next/server';
import { GET as readAccount } from '@/app/api/trading/paper-account/route';
import { POST as typeCommand } from '@/app/api/trading/paper-bot/command/route';
import { POST as pressButton } from '@/app/api/trading/paper-bot/route';
import { signClaim } from '../intent-signing';
import { buildPaperOrderIntent } from '../order-intent-builder';
import { listFlags } from '../notifications-store';
import { getPaperAccountSummaryAuthAware } from '../paper-account-repo';
import { getPaperAccountSummary as sessionStore, recordPaperFill } from '../paper-account-store';
import { executeBotRun, proposeBotRun, runClose } from '../paper-bot';
import { runPaperBotCommand } from '../paper-bot-commands';
import { runTradeReadiness, type AiCreds } from '@/lib/ai/run-agent';
import type { SignalRow } from '@/types/scanner';

vi.mock('@/lib/ai/run-agent', async (original) => ({ ...(await original<object>()), runTradeReadiness: vi.fn() }));

const cheapest = [...demoDashboardData.signals].filter((s) => s.close > 0).sort((a, b) => a.close - b.close)[0];
const NAME = cheapest.symbol;
let clock = Date.parse('2026-12-24T02:00:00Z');
/** An approved order for one share or more, a second after the last one, all on the same day. */
const order = (quantity = 1) => ({
  ...buildPaperOrderIntent({ userId: 'local', symbol: NAME, side: 'buy', quantity, referencePrice: cheapest.close, signalSnapshot: { score: 71 }, evidenceRefs: [], now: new Date((clock += 1000)) }),
  status: 'approved' as const,
});
const trades = () => db.tables.paper_trades ?? [];
const position = () => (db.tables.paper_positions ?? []).find((row) => row.symbol === NAME);
const SECRETS = ['PAPER_BOT_INTENT_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'NOTIFICATION_DISPATCH_SECRET', 'AUTH_SECRET', 'NEXTAUTH_SECRET'];
let owner = '';
let count = 0;
const flags = () => listFlags(owner, 20).filter((flag) => flag.kind === 'fill');

/** Everyone a test signs in as has saved US dollars, unless it says otherwise. An account opens only for someone who has. */
const inDollars = () => ['reader-a', 'reader-b', 'alerts-a', 'alerts-b', owner].map((id) => ({ id, base_currency: 'USD' }));

beforeEach(() => {
  owner = `reader-${count++}`;
  scan.change = null;
  Object.assign(splits, { list: [], keptAt: Infinity, now: null });
  fx.rate = null;
  Object.assign(db, { user: 'reader-a', signInError: null, nextSignIns: [], tables: { profiles: inDollars() }, fail: {} });
  for (const name of SECRETS) vi.stubEnv(name, '');
  vi.stubEnv('PAPER_BOT_INTENT_SECRET', 'practice-test-secret');
});

describe('a pretend buy by a signed-in reader', () => {
  it('is filled when the account kept it', async () => {
    const run = await executeBotRun(order(2), owner);
    expect(run.status).toBe('paper_executed');
    expect(trades()).toHaveLength(1);
    expect(position()).toMatchObject({ quantity: 2 });
    expect(db.tables.paper_orders).toHaveLength(1);
    expect(flags()).toHaveLength(1);
  });

  it('says which session its price is from, read from the scan it was filled on', async () => {
    expect((await executeBotRun(order(2), owner)).price?.sessions).toMatchObject([{ market: 'US', day: '2026-06-02' }]);
  });

  it('counts both buys of one name on the same day', async () => {
    await executeBotRun(order(2), owner);
    expect((await executeBotRun(order(3), owner)).status).toBe('paper_executed');
    expect(trades().map((row) => row.quantity)).toEqual([2, 3]);
    expect(position()).toMatchObject({ quantity: 5 });
  });

  it('keeps one trade when the same order is sent twice, and one for each reader who sends it', async () => {
    const same = order(2);
    await executeBotRun(same, owner);
    expect(await executeBotRun(same, owner)).toEqual({ status: 'error', saved: 'already_filled', error: 'This order was filled before, so nothing more was bought.' });
    expect(trades()).toHaveLength(1);
    expect(flags()).toHaveLength(1);
    db.user = 'reader-b';
    await executeBotRun(same, owner);
    expect(trades().map((row) => row.user_id)).toEqual(['reader-a', 'reader-b']);
  });

  it('keeps one trade when the same order is sent twice at once', async () => {
    const same = order(2);
    const runs = await Promise.all([executeBotRun(same, owner), executeBotRun(same, owner)]);
    expect(runs.map((run) => run.saved ?? run.status)).toEqual(['paper_executed', 'already_filled']);
    expect(trades()).toHaveLength(1);
    expect(position()).toMatchObject({ quantity: 2 });
  });

  it('can be tried again when nothing was kept, and not when that is unknown', async () => {
    const same = order(2);
    db.fail['paper_trades.insert'] = { code: '42501' };
    expect((await executeBotRun(same, owner)).saved).toBe('not_saved');
    expect((await executeBotRun(same, owner)).status).toBe('paper_executed');
    const lost = order(3);
    db.fail['paper_trades.insert'] = { lost: true };
    expect((await executeBotRun(lost, owner)).saved).toBe('unsure');
    expect((await executeBotRun(lost, owner)).saved).toBe('unsure');
    expect(trades().map((row) => row.quantity)).toEqual([2, 3]);
  });

  it.each([
    ['the account cannot be made', 'paper_accounts.insert'],
    ['the shares already held cannot be read', 'paper_positions.select'],
    ['the trade is refused', 'paper_trades.insert'],
    ['the position is refused', 'paper_positions.upsert'],
  ])('is not filled when %s, and nothing is kept', async (_what, step) => {
    db.fail[step] = { code: '42501' };
    const run = await executeBotRun(order(), owner);
    expect(run).toEqual({ status: 'error', saved: 'not_saved', error: 'Nothing was bought because Lyra could not save it, so try again.' });
    expect(trades()).toHaveLength(0);
    expect(position()).toBeUndefined();
    expect(db.tables.paper_orders ?? []).toHaveLength(0);
    expect(flags()).toHaveLength(0);
  });

  it('leaves the shares already held alone when they cannot be read', async () => {
    await executeBotRun(order(5), owner);
    db.fail['paper_positions.select'] = { code: '57014' };
    expect((await executeBotRun(order(1), owner)).status).toBe('error');
    expect(position()).toMatchObject({ quantity: 5 });
    expect(trades()).toHaveLength(1);
  });

  it.each([
    ['the answer to the trade is lost', { 'paper_trades.insert': { lost: true } }],
    ['the answer to the position is lost', { 'paper_positions.upsert': { lost: true } }],
    ['the position is refused and the trade cannot be taken back', { 'paper_positions.upsert': { code: '42501' }, 'paper_trades.delete': { code: '57014' } }],
  ])('is not called filled or unfilled when %s', async (_what, fail) => {
    Object.assign(db.fail, fail);
    const run = await executeBotRun(order(), owner);
    expect(run.saved).toBe('unsure');
    expect(run.error).toBe('Check your practice account before you try again, because Lyra cannot tell if this trade was saved.');
    expect(flags()).toHaveLength(0);
  });

  it('is not filled when the sign-in could not be checked', async () => {
    Object.assign(db, { user: null, signInError: { name: 'AuthRetryableFetchError' } });
    expect(await executeBotRun(order(), owner)).toMatchObject({ status: 'error', saved: 'not_saved' });
  });

  it('still fills when only the order line is missed: the account is right', async () => {
    db.fail['paper_orders.insert'] = { code: '42501' };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await executeBotRun(order(), owner)).status).toBe('paper_executed');
    expect(position()).toMatchObject({ quantity: 1 });
    expect(warn.mock.calls.flat().join(' ')).not.toContain(NAME);
    warn.mockRestore();
  });
});

describe('a pretend buy by nobody', () => {
  it('fills for the session as before: the page has already said it is not saved', async () => {
    Object.assign(db, { user: null, signInError: { name: 'AuthSessionMissingError' } });
    expect((await executeBotRun(order(), owner)).status).toBe('paper_executed');
    expect(trades()).toHaveLength(0);
  });
});

describe('a share that split after it was bought', () => {
  // The scan's price is from 2 June 2026. The shares were bought on 4 May at ten times that, and split 10 for 1 on 18 May.
  const tenForOne = { date: '2026-05-18', factor: 10, label: '10-for-1' };
  const paid = cheapest.close * 10;
  const boughtInMay = async () => {
    await executeBotRun(order(10), owner);
    Object.assign(trades()[0]!, { entry_price: paid, entry_time: '2026-05-04T15:00:00Z', price_day: '2026-05-04' });
    Object.assign(position()!, { average_price: paid });
  };

  it('is held as 100 shares at a tenth of the price, with the same money paid', async () => {
    await boughtInMay();
    splits.list = [tenForOne];
    const [held] = (await getPaperAccountSummaryAuthAware())!.positions;
    expect(held).toMatchObject({ quantity: 100, currentPrice: cheapest.close });
    expect(held!.avgEntryPrice).toBeCloseTo(cheapest.close, 2);
    expect(held!.marketValue).toBeCloseTo(cheapest.close * 100, 1);
    expect(held!.splitsUnread).toBeUndefined();
    // Nothing saved is rewritten.
    expect(position()).toMatchObject({ quantity: 10, average_price: paid });
  });

  it('is sold as 100 shares, and the profit saved is on all of them', async () => {
    await boughtInMay();
    splits.list = [tenForOne];
    const run = await runClose(NAME, owner);
    expect(run).toMatchObject({ status: 'closed', fill: { quantity: 100 } });
    const right = run.fill!.fillPrice * 100 - paid * 10 - Number(trades()[0]!.fees) - run.fill!.simulatedFee;
    expect(run.realisedPnl).toBeCloseTo(right, 1);
    expect(trades()[0]).toMatchObject({ quantity: 10, entry_price: paid, realised_pnl: run.realisedPnl });
    expect((db.tables.paper_orders ?? []).filter((each) => each.side === 'sell').map((each) => each.quantity)).toEqual([100]);
  });

  it('never saves a loss made up from a list of splits kept from before the split', async () => {
    await boughtInMay();
    // The list kept a minute ago has no split on it. The one read for the sale does.
    Object.assign(splits, { list: [], keptAt: Date.now() - 60_000, now: [tenForOne] });
    const run = await runClose(NAME, owner);
    expect(run).toMatchObject({ status: 'closed', fill: { quantity: 100 } });
    // About nothing but the costs. The kept list would have saved a loss of nine tenths.
    expect(Math.abs(run.realisedPnl!)).toBeLessThan(paid * 10 * 0.05);
  });

  it('saves no result when that list could not be read again', async () => {
    await boughtInMay();
    Object.assign(splits, { list: [], keptAt: Date.now() - 60_000, now: null });
    expect(await runClose(NAME, owner)).toMatchObject({ status: 'closed', realisedPnl: null });
    expect(trades()[0]!.realised_pnl).toBeNull();
  });

  it('keeps the sale with no profit on it when the splits could not be read, and works it out once they can be', async () => {
    await boughtInMay();
    splits.list = null;
    expect((await getPaperAccountSummaryAuthAware())!.positions).toMatchObject([{ quantity: 10, splitsUnread: true, unrealisedPnl: expect.any(Number) }]);
    const run = await runClose(NAME, owner);
    expect(run).toMatchObject({ status: 'closed', realisedPnl: null });
    expect(position()).toBeUndefined();
    expect(trades()[0]!.exit_time).toBeTruthy();
    expect(trades()[0]!.realised_pnl).toBeNull();
    expect(flags()[0]!.message).toContain('realised not known, as the share splits could not be read');
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ splitsUnread: [NAME], notCounted: [NAME] });

    splits.list = [tenForOne];
    const after = (await getPaperAccountSummaryAuthAware())!;
    expect(after.splitsUnread).toBeUndefined();
    // About nothing made or lost but the costs, where the old sum had lost nine tenths of it.
    const right = Number(trades()[0]!.exit_price) * 100 - paid * 10;
    expect(Math.abs(after.realisedPnl - right)).toBeLessThan(paid * 10 * 0.01);
    expect(trades()[0]!.realised_pnl).toBeNull();
  });

  it('ends the account line on the newest point saved, however many there are', async () => {
    await executeBotRun(order(), owner);
    const account = db.tables.paper_accounts![0]!.id;
    const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i, 2)).toISOString();
    db.tables.paper_equity_snapshots = Array.from({ length: 130 }, (_, i) => ({ paper_account_id: account, equity: 5_000 + i, captured_at: day(i) }));
    const shown = (await getPaperAccountSummaryAuthAware())!;
    expect([shown.equityCurve.length, shown.equityCurve[0], shown.equityCurve.at(-1)]).toEqual([120, 5_010, 5_129]);
    expect(shown.equityTo).toBe(day(129));
  });

  it('keeps no point on the account line while a share in it is not known', async () => {
    await boughtInMay();
    const before = (db.tables.paper_equity_snapshots ?? []).length;
    splits.list = null;
    await runClose(NAME, owner);
    expect(db.tables.paper_equity_snapshots ?? []).toHaveLength(before);
  });
});

describe('closing a pretend position', () => {
  it.each([
    ['is not in the scan', () => []],
    ['has only a sample price', (row: SignalRow) => [{ ...row, sample: true }]],
    ['has no price', (row: SignalRow) => [{ ...row, close: 0 }]],
  ])('sells nothing and records nothing when the share %s, and sells once there is a price', async (_why, change) => {
    await executeBotRun(order(2), owner);
    const before = structuredClone(db.tables);
    const told = flags();
    scan.change = change;
    const refused = ["Lyra has no price for this share right now, so it can't be sold yet.", 'Your holding is unchanged.'];
    expect(await runClose(NAME, owner)).toEqual({ status: 'error', symbol: NAME, error: refused.join('\n') });
    expect(await runPaperBotCommand(`close ${NAME}`, { source: 'none' } as unknown as AiCreds, owner, owner)).toMatchObject({ ok: false, lines: refused });
    expect(db.tables).toEqual(before);
    expect(flags()).toEqual(told);

    scan.change = null;
    expect((await runClose(NAME, owner)).status).toBe('closed');
  });

  it('is closed when the account kept it', async () => {
    await executeBotRun(order(2), owner);
    expect((await runClose(NAME, owner)).status).toBe('closed');
    expect(position()).toBeUndefined();
    expect(trades()[0].exit_time).toBeTruthy();
  });

  it('is not closed when the sale is refused, and the shares are still held', async () => {
    await executeBotRun(order(2), owner);
    db.fail['paper_trades.update'] = { code: '42501' };
    expect(await runClose(NAME, owner)).toEqual({ status: 'error', symbol: NAME, error: 'Nothing was sold because Lyra could not save it, so try again.' });
    expect(position()).toMatchObject({ quantity: 2 });
    expect(flags()).toHaveLength(1); // the buy only
  });

  it('says it cannot tell when only part of the sale was kept, and closing again gives the profit that was saved', async () => {
    await executeBotRun(order(2), owner);
    await executeBotRun(order(3), owner);
    db.fail['paper_positions.delete'] = { code: '42501' };
    expect((await runClose(NAME, owner)).error).toBe('Check your practice account before you try again, because Lyra cannot tell if this sale was saved in full.');
    const saved = trades().reduce((sum, row) => sum + Number(row.realised_pnl), 0);
    expect(saved).not.toBe(0);
    trades().forEach((row) => (row.exit_price = 123.45)); // sold at an earlier price than today's
    const again = await runClose(NAME, owner);
    expect(again).toMatchObject({ status: 'closed', fill: { fillPrice: 123.45, quantity: 5 } });
    expect(again.realisedPnl).toBeCloseTo(saved, 2);
    expect(position()).toBeUndefined();
    expect((db.tables.paper_orders ?? []).filter((row) => row.side === 'sell').map((row) => row.quantity)).toEqual([5]);
  });

  it('counts the part already sold when the sale stopped between two buys', async () => {
    await executeBotRun(order(2), owner);
    await executeBotRun(order(3), owner);
    db.fail['paper_trades.update'] = { code: '42501', after: 1 };
    expect((await runClose(NAME, owner)).error).toBe('Check your practice account before you try again, because Lyra cannot tell if this sale was saved in full.');
    expect(trades().map((row) => Boolean(row.exit_time))).toEqual([true, false]);
    const first = { ...trades()[0] };
    const again = await runClose(NAME, owner);
    expect(again).toMatchObject({ status: 'closed', fill: { quantity: 5 } });
    expect(trades()[0]).toEqual(first);
    expect(again.realisedPnl).toBeCloseTo(trades().reduce((sum, row) => sum + Number(row.realised_pnl), 0), 2);
    expect((db.tables.paper_orders ?? []).filter((row) => row.side === 'sell').map((row) => row.quantity)).toEqual([5]);
    expect(position()).toBeUndefined();
  });

  it('leaves an older, finished sale out of a later one', async () => {
    await executeBotRun(order(2), owner);
    await runClose(NAME, owner);
    await executeBotRun(order(3), owner);
    const last = await runClose(NAME, owner);
    expect(last).toMatchObject({ status: 'closed', fill: { quantity: 3 } });
    expect(last.realisedPnl).toBeCloseTo(Number(trades()[1]!.realised_pnl), 2);
  });
});

describe('the same at the command line', () => {
  const run = (line: string) => runPaperBotCommand(line, { source: 'none' } as unknown as AiCreds, owner, owner);

  it('says a sale was not saved, in the same words', async () => {
    await executeBotRun(order(2), owner);
    db.fail['paper_trades.update'] = { code: '42501' };
    expect(await run(`close ${NAME}`)).toEqual({ ok: false, kind: 'error', lines: ['Nothing was sold because Lyra could not save it, so try again.'] });
  });
});

describe('a practice account that cannot be read', () => {
  beforeEach(() => void vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example'));
  afterEach(() => void vi.unstubAllEnvs());

  /** Another signed-in reader buys the name first, and the store everyone shares holds it too. */
  async function othersBuy() {
    db.user = 'reader-b';
    await executeBotRun(order(4), 'reader-b');
    recordPaperFill({ symbol: NAME, side: 'buy', quantity: 7, fillPrice: 1, simulatedFee: 0 });
    db.user = 'reader-a';
  }

  it.each([
    ['the account', 'paper_accounts.select'],
    ['a new account', 'paper_accounts.insert'],
    ['the positions', 'paper_positions.select'],
    ['the trades', 'paper_trades.select'],
  ])('says so when %s cannot be had, and shows no trades', async (_what, step) => {
    await othersBuy();
    db.fail[step] = { code: '57014' };
    expect(await getPaperAccountSummaryAuthAware()).toBeNull();
    db.tables.paper_accounts = [];
    db.fail[step] = { code: '57014' };
    const answer = await readAccount();
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ ok: false });
  });

  it.each([
    { name: 'AuthRetryableFetchError' },
    { name: 'AuthApiError', status: 429 },
    { name: 'AuthApiError', status: 500 },
    { name: 'AuthUnknownError' },
    { name: 'AuthUnknownError', status: 403 },
  ])('is unread, not signed out, when the sign-in could not be checked (%o)', async (signInError) => {
    await othersBuy();
    Object.assign(db, { user: null, signInError });
    expect(await getPaperAccountSummaryAuthAware()).toBeNull();
  });

  it.each([null, { name: 'AuthSessionMissingError', status: 400 }, { name: 'AuthApiError', status: 403 }])('is signed out, with no trades, when the answer is clearly nobody (%o)', async (signInError) => {
    await othersBuy();
    Object.assign(db, { user: null, signInError });
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ signedOut: true, positions: [], fillCount: 0 });
  });

  it('is not opened when the reader\'s cash could not be read', async () => {
    db.fail['operator_profiles.select'] = { code: '57014' };
    expect(await getPaperAccountSummaryAuthAware()).toBeNull();
    db.fail['operator_profiles.select'] = { code: '57014' };
    expect(await executeBotRun(order(), owner)).toMatchObject({ status: 'error', saved: 'not_saved' });
    expect(db.tables.paper_accounts ?? []).toEqual([]);
    expect(trades()).toEqual([]);
  });

  it('is not opened when their currency could not be read', async () => {
    db.fail['profiles.select'] = { code: '57014' };
    expect(await getPaperAccountSummaryAuthAware()).toBeNull();
    expect(db.tables.paper_accounts ?? []).toEqual([]);
  });

  it('is opened in their own currency with their own cash, and keeps it when they later change currency', async () => {
    db.tables.profiles = [{ id: 'reader-a', base_currency: 'AUD' }];
    db.tables.operator_profiles = [{ user_id: 'reader-a', cash_available: 10_000 }];
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ currency: 'AUD', startingEquity: 10_000, equity: 10_000 });
    expect(db.tables.paper_accounts).toMatchObject([{ currency: 'AUD', starting_cash: 10_000, current_cash: 10_000 }]);
    db.tables.profiles = [{ id: 'reader-a', base_currency: 'GBP' }];
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ currency: 'AUD', equity: 10_000 });
  });

  it.each(['AUD', 'JPY', null])('is opened at 5,000 US dollars when no cash is saved, whatever their currency is (%s)', async (base_currency) => {
    db.tables.profiles = [{ id: 'reader-a', base_currency }];
    const summary = await getPaperAccountSummaryAuthAware();
    expect(summary).toMatchObject({ currency: 'USD', startingEquity: 5000, equity: 5000 });
    expect(summary?.needsCurrency).toBeUndefined();
    expect(db.tables.paper_accounts).toMatchObject([{ currency: 'USD', starting_cash: 5000, current_cash: 5000 }]);
  });

  it.each([['AUD', 300], ['AUD', 499], ['JPY', 40_000]])('is opened at 5,000 US dollars when their saved cash could never buy the smallest amount: %s %d', async (base_currency, cash_available) => {
    db.tables.profiles = [{ id: 'reader-a', base_currency }];
    db.tables.operator_profiles = [{ user_id: 'reader-a', cash_available }];
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ currency: 'USD', startingEquity: 5000 });
  });

  it('is opened with their own cash from the smallest amount up', async () => {
    db.tables.profiles = [{ id: 'reader-a', base_currency: 'AUD' }];
    db.tables.operator_profiles = [{ user_id: 'reader-a', cash_available: 500 }];
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ currency: 'AUD', startingEquity: 500 });
  });

  it('is asked about, and nothing is bought, when they saved cash but no currency, and the same order fills once they have', async () => {
    db.tables.operator_profiles = [{ user_id: 'reader-a', cash_available: 10_000 }];
    db.tables.profiles = [{ id: 'reader-a', base_currency: null }];
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ needsCurrency: true, positions: [] });
    const waiting = order(2);
    expect(await executeBotRun(waiting, owner)).toEqual({ status: 'error', saved: 'no_currency', error: "Nothing was bought because your currency isn't set, so set it in Your money first." });
    expect([db.tables.paper_accounts ?? [], trades(), flags()]).toEqual([[], [], []]);
    db.tables.profiles = [{ id: 'reader-a', base_currency: 'AUD' }];
    fx.rate = { rate: 1.5, from: 'USD', to: 'AUD', session: '2026-12-24' };
    expect((await executeBotRun(waiting, owner)).status).toBe('paper_executed');
    expect(trades()).toHaveLength(1);
  });

  it('is left as it was opened when it was opened in US dollars', async () => {
    db.tables.profiles = [{ id: 'reader-a', base_currency: 'AUD' }];
    db.tables.paper_accounts = [{ id: 'old', user_id: 'reader-a', starting_cash: 5000, currency: 'USD' }];
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ currency: 'USD', equity: 5000 });
    expect(db.tables.paper_accounts).toEqual([{ id: 'old', user_id: 'reader-a', starting_cash: 5000, currency: 'USD' }]);
  });

  it('is opened once when two reads arrive together, and its trades stay in view', async () => {
    const [one, two] = await Promise.all([getPaperAccountSummaryAuthAware(), executeBotRun(order(2), owner)]);
    expect([one?.dataSource, two.status]).toEqual(['persisted', 'paper_executed']);
    expect(db.tables.paper_accounts).toHaveLength(1);
    expect((await getPaperAccountSummaryAuthAware())?.positions).toMatchObject([{ symbol: NAME, quantity: 2 }]);
  });

  it('has an id nobody can work out without the server secret', async () => {
    const opened = async () => {
      db.tables = { profiles: inDollars() };
      await getPaperAccountSummaryAuthAware();
      return db.tables.paper_accounts![0]!.id;
    };
    const id = await opened();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await opened()).toBe(id);
    vi.stubEnv('PAPER_BOT_INTENT_SECRET', 'another-secret');
    expect(await opened()).not.toBe(id);
  });

  it('is the same account, trades and all, after the server secret changes or goes', async () => {
    await executeBotRun(order(2), owner);
    const before = structuredClone(db.tables.paper_accounts);
    for (const secret of ['another-secret', '']) {
      vi.stubEnv('PAPER_BOT_INTENT_SECRET', secret);
      expect((await getPaperAccountSummaryAuthAware())?.positions).toMatchObject([{ symbol: NAME, quantity: 2 }]);
      expect(db.tables.paper_accounts).toEqual(before);
    }
    vi.stubEnv('PAPER_BOT_INTENT_SECRET', 'another-secret');
    expect((await executeBotRun(order(1), owner)).status).toBe('paper_executed');
    expect(db.tables.paper_accounts).toEqual(before);
    expect(position()).toMatchObject({ quantity: 3 });
  });

  it('is opened with an id the database picks when the server has no secret, and the buy is kept', async () => {
    await getPaperAccountSummaryAuthAware();
    const signedId = db.tables.paper_accounts![0]!.id;
    db.tables = { profiles: inDollars() };
    vi.stubEnv('PAPER_BOT_INTENT_SECRET', '');
    expect((await executeBotRun(order(2), owner)).status).toBe('paper_executed');
    expect(db.tables.paper_accounts).toHaveLength(1);
    expect(db.tables.paper_accounts![0]!.id).toBeTruthy();
    expect(db.tables.paper_accounts![0]!.id).not.toBe(signedId);
    expect((await getPaperAccountSummaryAuthAware())?.positions).toMatchObject([{ symbol: NAME, quantity: 2 }]);
    expect(db.tables.paper_accounts).toHaveLength(1);
  });

  it('is still opened when its usual id is taken by a row that is not theirs', async () => {
    await getPaperAccountSummaryAuthAware();
    const id = db.tables.paper_accounts![0]!.id;
    db.tables.paper_accounts = [{ id, user_id: 'reader-b', starting_cash: 1, currency: 'USD' }];
    expect((await executeBotRun(order(2), owner)).status).toBe('paper_executed');
    expect(db.tables.paper_accounts.map((row) => row.user_id)).toEqual(['reader-b', 'reader-a']);
  });

  it('is opened at the usual size when they have no cash on file', async () => {
    expect((await executeBotRun(order(), owner)).status).toBe('paper_executed');
    expect(db.tables.paper_accounts).toHaveLength(1);
  });

  it('is not made a second time when the first cannot be read', async () => {
    await executeBotRun(order(2), owner);
    db.fail['paper_accounts.select'] = { code: '57014' };
    expect((await executeBotRun(order(1), owner)).status).toBe('error');
    expect(db.tables.paper_accounts).toHaveLength(1);
  });

  it('sells nothing', async () => {
    await othersBuy();
    await executeBotRun(order(2), owner);
    db.fail['paper_positions.select'] = { code: '57014' };
    expect(await runClose(NAME, owner)).toMatchObject({ status: 'error', error: 'Nothing was sold because Lyra could not read your practice account, so try again.' });
    expect(position()).toMatchObject({ quantity: 4 });
    expect((db.tables.paper_positions ?? []).map((row) => row.quantity)).toEqual([4, 2]);
  });
});

describe('two signed-in readers', () => {
  beforeEach(() => void vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example'));
  afterEach(() => void vi.unstubAllEnvs());

  it('each see and close only their own trades', async () => {
    db.user = 'reader-b';
    await executeBotRun(order(4), 'reader-b');
    db.user = 'reader-a';
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ positions: [], fillCount: 0 });
    expect((await runClose(NAME, owner)).status).toBe('no_position');

    const buy = (await executeBotRun(order(2), owner)).fill!;
    expect((await getPaperAccountSummaryAuthAware())?.positions).toMatchObject([{ symbol: NAME, quantity: 2 }]);
    const closed = await runClose(NAME, owner);
    const sell = closed.fill!;
    expect(closed.realisedPnl).toBeCloseTo((sell.fillPrice - buy.fillPrice) * 2 - buy.simulatedFee - sell.simulatedFee, 1);
    expect(trades().filter((row) => row.exit_time).map((row) => row.user_id)).toEqual(['reader-a']);

    db.user = 'reader-b';
    expect((await getPaperAccountSummaryAuthAware())?.positions).toMatchObject([{ symbol: NAME, quantity: 4 }]);
  });

  it('keep their trades in their accounts, not the session store', async () => {
    const before = (await sessionStore()).fillCount;
    await executeBotRun(order(2), owner);
    expect((await sessionStore()).fillCount).toBe(before);
  });
});

/** Signed in when the request began. A later check in the same request gets some other answer. */
describe.each([
  ['a web page instead of an answer', { name: 'AuthUnknownError' }],
  ['a sign-in that has ended', { name: 'AuthSessionMissingError', status: 400 }],
])('part way through a request, %s', (_what, error) => {
  beforeEach(() => void vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example'));
  afterEach(() => void vi.unstubAllEnvs());
  const changed = { user: null, error };
  const signedIn = () => ({ user: owner, error: null });
  const send = async (post: (request: NextRequest) => Promise<Response>, path: string, body: unknown) =>
    (await (await post(new NextRequest(`http://localhost/api/trading/${path}`, { method: 'POST', body: JSON.stringify(body) }))).json()) as Record<string, unknown>;
  /** What the store everyone shares holds. Its equity line grows on every read, so that is left out. */
  const shares = async () => {
    const { positions, fillCount, closedTrades, realisedPnl } = await sessionStore();
    return structuredClone({ positions, fillCount, closedTrades, realisedPnl });
  };
  /** The store everyone shares holds the name, bought at $1, so using it would show. */
  const share = async () => {
    recordPaperFill({ symbol: NAME, side: 'buy', quantity: 7, fillPrice: 1, simulatedFee: 0 });
    return shares();
  };

  it('buys nothing and says so', async () => {
    db.user = owner;
    const shared = await share();
    const intent = order(2);
    const token = signClaim({ id: intent.id, symbol: NAME, side: 'buy', quantity: 2, owner, stage: 'approved', tour: false });
    db.nextSignIns = [changed];
    expect(await send(pressButton, 'paper-bot', { action: 'execute', intent, token, tour: false })).toEqual({ ok: false, reason: 'Nothing was bought because Lyra could not save it, so try again.' });
    expect(trades()).toEqual([]);
    expect(flags()).toEqual([]);
    expect(await shares()).toEqual(shared);
  });

  it.each([
    ['before their shares are read', 0, 'Nothing was sold because Lyra could not read your practice account, so try again.'],
    ['before the sale is saved', 1, 'Nothing was sold because Lyra could not save it, so try again.'],
  ])('sells nothing and says so, when it comes %s', async (_when, readsFirst, words) => {
    db.user = owner;
    await executeBotRun(order(2), owner);
    const shared = await share();
    db.nextSignIns = [...Array.from({ length: readsFirst }, signedIn), changed];
    expect(await send(typeCommand, 'paper-bot/command', { line: `close ${NAME}` })).toEqual({ ok: false, kind: 'error', lines: [words] });
    expect(position()).toMatchObject({ quantity: 2 });
    expect(trades()[0].exit_time ?? null).toBeNull();
    expect(flags()).toHaveLength(1); // the buy only
    expect(await shares()).toEqual(shared);
  });
});

describe('a visitor on a site with accounts', () => {
  beforeEach(() => void vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example'));
  afterEach(() => void vi.unstubAllEnvs());

  it('fills for the page alone: nothing goes in the store everyone shares', async () => {
    db.user = null;
    const before = (await sessionStore()).fillCount;
    expect((await executeBotRun(order(3), null)).status).toBe('paper_executed');
    expect((await sessionStore()).fillCount).toBe(before);
    expect((await runClose(NAME, null)).status).toBe('no_position');
  });
});

describe('typed commands', () => {
  beforeEach(() => void vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example'));
  afterEach(() => void vi.unstubAllEnvs());
  const type = async (line: string) => {
    const request = new NextRequest('http://localhost/api/trading/paper-bot/command', { method: 'POST', body: JSON.stringify({ line }), headers: { 'x-forwarded-for': '203.0.113.9' } });
    return (await (await typeCommand(request)).json()) as { ok: boolean; lines: string[] };
  };

  it('show a signed-in reader only their own alerts', async () => {
    db.user = 'alerts-b';
    await executeBotRun(order(4), 'alerts-b');
    expect((await type('flags')).lines.join()).toContain(`BUY 4 ${NAME}`);
    db.user = 'alerts-a';
    expect(await type('flags')).toMatchObject({ ok: true, lines: ['No flags yet.'] });
  });

  it.each(['status', 'positions', 'pnl'])('%s says where the prices are from and which close', async (line) => {
    db.user = 'reader-a';
    expect((await type(line)).lines.join()).not.toContain('Prices:');
    await executeBotRun(order(2), 'reader-a');
    expect((await type(line)).lines).toContainEqual(expect.stringMatching(/^Prices: Yahoo Finance, .*2 June?'s close$/));
  });

  it('do nothing when the sign-in could not be checked', async () => {
    Object.assign(db, { user: null, signInError: { name: 'AuthRetryableFetchError' } });
    for (const line of ['flags', 'approve', 'execute', `close ${NAME}`]) {
      expect(await type(line)).toMatchObject({ ok: false, lines: ['Nothing was done because Lyra could not check your sign-in, so try again.'] });
    }
  });

  it('keep no alerts for a visitor', async () => {
    db.user = null;
    await executeBotRun(order(3), null);
    expect(await type('flags')).toMatchObject({ ok: false, lines: ['Sign in to see your alerts.'] });
    expect(listFlags('demo').some((flag) => flag.message.includes(`BUY 3 ${NAME}`))).toBe(false);
  });
});

describe('the one-step save (migration 134)', () => {
  afterEach(() => void (db.saveStep = null));
  const answers = (data: unknown, code?: string) => (db.saveStep = vi.fn(() => ({ data, error: code === undefined ? null : { code } })));

  it('sends the order id, so the database can tell a repeat', async () => {
    const step = answers([{ saved_trade_id: 't1', already_saved: false }]);
    const approved = order(2);
    expect((await executeBotRun(approved, owner)).status).toBe('paper_executed');
    expect(step).toHaveBeenCalledWith(expect.objectContaining({ p_order_id: approved.id, p_symbol: NAME, p_quantity: 2 }));
    expect(trades()).toHaveLength(0);
  });

  it('says a repeat was filled before, with no new price and no second alert', async () => {
    answers([{ saved_trade_id: 't1', already_saved: true }]);
    expect(await executeBotRun(order(), owner)).toEqual({ status: 'error', saved: 'already_filled', error: 'This order was filled before, so nothing more was bought.' });
    expect(flags()).toEqual([]);
  });

  it('says a refused save was not kept, and does not try the older steps', async () => {
    answers(null, '23514');
    expect(await executeBotRun(order(), owner)).toMatchObject({ status: 'error', saved: 'not_saved' });
    expect(trades()).toHaveLength(0);
  });

  it('says it cannot tell when the answer was lost', async () => {
    answers(null, '');
    expect(await executeBotRun(order(), owner)).toMatchObject({ status: 'error', saved: 'unsure' });
    expect(trades()).toHaveLength(0);
  });
});

describe('a saved account that also holds an Australian share', () => {
  /** Ten shares at A$40, and A$100 made on ten sold before. */
  const seed = () => {
    db.tables = {
      paper_accounts: [{ id: 'acct', user_id: 'reader-a', name: 'Lyra Paper', starting_cash: 5000, currency: 'USD' }],
      paper_positions: [{ id: 'p', paper_account_id: 'acct', user_id: 'reader-a', symbol: 'ZZT.AX', quantity: 10, average_price: 40 }],
      paper_trades: [
        { id: 't1', paper_account_id: 'acct', user_id: 'reader-a', symbol: 'ZZT.AX', entry_price: 40, quantity: 10, fees: 0, exit_time: null },
        { id: 't2', paper_account_id: 'acct', user_id: 'reader-a', symbol: 'ZZT.AX', entry_price: 30, quantity: 10, fees: 0, exit_time: '2026-12-20T01:00:00Z', realised_pnl: 100 },
      ],
    };
  };
  afterEach(() => void (fx.rate = null));

  it('adds both up in US dollars and leaves the stored rows alone', async () => {
    seed();
    const stored = structuredClone(db.tables);
    fx.rate = { rate: 0.65, from: 'AUD', to: 'USD', session: '2026-12-24' };
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ totalInvested: 260, realisedPnl: 65, equity: 5065, currency: 'USD', rates: [{ session: '2026-12-24' }] });
    expect(db.tables).toMatchObject(stored);
  });

  it("names the exchange rate and its day at the command line, and no price that was not read", async () => {
    seed();
    fx.rate = { rate: 0.65, from: 'AUD', to: 'USD', session: '2026-12-24' };
    const { lines } = await runPaperBotCommand('status', { source: 'none' } as unknown as AiCreds, 'reader-a', 'reader-a');
    expect(lines).toContain('Exchange rate for AUD: Yahoo Finance, 24 Dec');
    expect(lines.join()).not.toContain('Prices:');
  });

  it('puts no point on the account line while a share cannot be counted, and one when it can', async () => {
    seed();
    expect((await executeBotRun(order(1), owner)).status).toBe('paper_executed');
    expect(db.tables.paper_equity_snapshots ?? []).toEqual([]);
    fx.rate = { rate: 0.65, from: 'AUD', to: 'USD', session: '2026-12-24' };
    await executeBotRun(order(1), owner);
    expect(db.tables.paper_equity_snapshots).toHaveLength(1);
  });

  it('can still be sold when no rate can be read, with the result in its own currency', async () => {
    seed();
    // It has a price and only the exchange rate is missing, so this is a real sale. No price at all is a different case: see "sells nothing" above.
    scan.change = (row) => (row.symbol === NAME ? [row, { ...row, symbol: 'ZZT.AX', close: 42 }] : [row]);
    const closed = await runClose('ZZT.AX', owner);
    expect(closed).toMatchObject({ status: 'closed', fill: { currency: 'AUD', fillPrice: 41.96 } });
    expect(flags()[0].message).toContain('A$');
  });
});

/** Both shares close at 40, so a buy of 100 fills at 40.04: 4,004 in the share's own money, with a fee of 4. */
describe('the currency cost of a pretend trade', () => {
  const RATE = { USD: { rate: 1.5, from: 'USD', to: 'AUD', session: '2026-12-24' }, AUD: { rate: 0.65, from: 'AUD', to: 'USD', session: '2026-12-24' } };
  const open = (currency: 'USD' | 'AUD', cash = 100_000) => {
    db.tables.paper_accounts = [{ id: 'acct', user_id: 'reader-a', starting_cash: cash, currency }];
    fx.rate = currency === 'AUD' ? RATE.USD : RATE.AUD;
    scan.change = (row) => (row.symbol === NAME ? [row, { ...row, symbol: 'ZZT', close: 40 }, { ...row, symbol: 'ZZT.AX', close: 40 }] : [row]);
  };
  const buy = (symbol: string, quantity = 100) => ({
    ...buildPaperOrderIntent({ userId: 'local', symbol, side: 'buy', quantity, referencePrice: 40, signalSnapshot: {}, evidenceRefs: [], now: new Date((clock += 1000)) }),
    status: 'approved' as const,
  });
  /** A buy kept before practice trades paid the cost: the same row, with no note of one. */
  const older = (symbol: string, quantity = 100) => {
    (db.tables.paper_trades ??= []).push({ id: `old-${symbol}`, paper_account_id: 'acct', user_id: 'reader-a', symbol, entry_price: 40.04, quantity, fees: 4, risk_snapshot: {}, exit_time: null });
    (db.tables.paper_positions ??= []).push({ id: `held-${symbol}`, paper_account_id: 'acct', user_id: 'reader-a', symbol, quantity, average_price: 40.04 });
  };
  const held = async (symbol: string) => (await getPaperAccountSummaryAuthAware())!.positions.find((row) => row.symbol === symbol)!;

  it.each([
    ['USD', 'ZZT', 0],
    ['USD', 'ZZT.AX', 20.02],
    ['AUD', 'ZZT', 20.02],
    ['AUD', 'ZZT.AX', 0],
  ] as const)('%s account, %s: %s on the buy, and on the sale at the sale price', async (currency, symbol, cost) => {
    open(currency);
    const run = await executeBotRun(buy(symbol), owner);
    expect(run.fill).toMatchObject({ notional: 4004, simulatedFee: 4, currencyCost: cost });
    expect(trades()[0]).toMatchObject({ fees: 4 + cost, risk_snapshot: { currency_cost: cost } });
    // The buy keeps the rate it was worked out at, with its day, and only where money was changed.
    const keptRate = (trades()[0] as { risk_snapshot?: { exchange_rate?: unknown } } | undefined)?.risk_snapshot?.exchange_rate;
    expect(keptRate).toEqual(cost ? { rate: fx.rate!.rate, from: fx.rate!.from, to: fx.rate!.to, day: '2026-12-24' } : undefined);
    expect((await held(symbol)).beforeCurrencyCost).toBeUndefined();
    // Sold at 39.96: 8 lost on the price, 4 in fees each way, and the cost of changing 3,996 back.
    const saleCost = cost ? 19.98 : 0;
    const sale = await runClose(symbol, owner);
    expect(sale).toMatchObject({ status: 'closed', fill: { fillPrice: 39.96, currencyCost: saleCost } });
    expect(sale.realisedPnl).toBeCloseTo(-8 - 4 - 4 - cost - saleCost, 2);
    expect(sale.beforeCurrencyCost).toBeUndefined();
    expect((await getPaperAccountSummaryAuthAware())!.closedBeforeCurrencyCost).toBeUndefined();
  });

  it('is sent to the one-step save inside the fee, with its own note', async () => {
    open('AUD');
    const step = vi.fn((_args: Record<string, unknown>) => ({ data: [{ saved_trade_id: 't1', already_saved: false }], error: null }));
    db.saveStep = step;
    await executeBotRun(buy('ZZT'), owner);
    db.saveStep = null;
    expect(step.mock.calls[0]![0]).toMatchObject({ p_fee: 24.02, p_risk: { currency_cost: 20.02 } });
  });

  it('counts against the cash: a buy that fits without it is refused', async () => {
    // US$4,028.02 with both costs is A$6,042.03.
    open('AUD', 6042.02);
    expect(await executeBotRun(buy('ZZT'), owner)).toMatchObject({ status: 'error', saved: 'over_cash' });
    open('AUD', 6042.03);
    expect((await executeBotRun(buy('ZZT'), owner)).status).toBe('paper_executed');
  });

  it('is in the proposal, before anything is approved', async () => {
    open('AUD');
    vi.mocked(runTradeReadiness).mockReset().mockResolvedValue({ ok: true, result: { readiness: 'paper_trade_eligible', reasons: [] }, evidenceIds: [] } as never);
    const run = await proposeBotRun({ symbol: 'ZZT', quantity: 100, creds: {} as AiCreds, owner });
    expect(run).toMatchObject({ status: 'proposed', costs: { simulatedFee: 4, currencyCost: 20.02, currency: 'USD' } });
  });

  it('is never added to shares bought before it was counted, whose rows stay as they were', async () => {
    open('AUD');
    older('ZZT');
    const stored = structuredClone(trades());
    expect(await held('ZZT')).toMatchObject({ beforeCurrencyCost: 'all', totalFees: 4 });
    expect((await held('ZZT')).saleCurrencyCost).toBeUndefined();
    expect(trades()).toEqual(stored);
    const sale = await runClose('ZZT', owner);
    expect(sale).toMatchObject({ beforeCurrencyCost: 'all', fill: { currencyCost: 0 } });
    expect(sale.realisedPnl).toBeCloseTo(-16, 2);
    expect(trades()[0]).toMatchObject({ entry_price: 40.04, fees: 4, risk_snapshot: {} });
    expect((await getPaperAccountSummaryAuthAware())!.closedBeforeCurrencyCost).toBe(1);
  });

  it('is paid only by the newer shares when old and new are sold together', async () => {
    open('AUD');
    older('ZZT', 300);
    await executeBotRun(buy('ZZT'), owner);
    // 100 newer shares at 40 is 4,000, so changing it back is 20.
    expect(await held('ZZT')).toMatchObject({ quantity: 400, beforeCurrencyCost: 'some', saleCurrencyCost: 20 });
    expect(await runClose('ZZT', owner)).toMatchObject({ beforeCurrencyCost: 'some', fill: { quantity: 400, currencyCost: 19.98 } });
  });

  it('counts an older sold trade only while it is in the total: with no rate, it is not said of the one that is', async () => {
    open('AUD');
    older('ZZT');
    older('ZZT.AX');
    for (const symbol of ['ZZT', 'ZZT.AX']) expect((await runClose(symbol, owner)).status).toBe('closed');
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ closedTrades: 2, closedBeforeCurrencyCost: 1 });
    fx.rate = null;
    const summary = (await getPaperAccountSummaryAuthAware())!;
    expect(summary).toMatchObject({ closedTrades: 1, notCounted: ['ZZT'] });
    expect(summary.closedBeforeCurrencyCost).toBeUndefined();
  });

  describe('when a sale stopped part way and is closed again', () => {
    const soldFor = () => trades().reduce((sum, row) => sum + Number(row.realised_pnl), 0);
    /** Both shares now close at 50, so a sale fills at 49.95. */
    const priceMoves = () => {
      const before = scan.change!;
      scan.change = (row) => before(row).map((share) => (share.symbol.startsWith('ZZT') ? { ...share, close: 50 } : share));
    };

    it('between two new buys: each part pays on the price it was sold at', async () => {
      open('AUD');
      await executeBotRun(buy('ZZT'), owner);
      await executeBotRun(buy('ZZT', 200), owner);
      db.fail['paper_trades.update'] = { code: '42501', after: 1 };
      expect((await runClose('ZZT', owner)).status).toBe('error');
      const first = { ...trades()[0] };
      priceMoves();
      const sale = await runClose('ZZT', owner);
      // 19.98 on 100 at 39.96, and 49.95 on 200 at 49.95.
      expect(sale).toMatchObject({ status: 'closed', fill: { quantity: 300, currencyCost: 69.93 } });
      expect(sale.beforeCurrencyCost).toBeUndefined();
      expect(trades()[0]).toEqual(first);
      expect(sale.realisedPnl).toBeCloseTo(soldFor(), 2);
    });

    it('between an old buy and a new one: only the new shares pay', async () => {
      open('AUD');
      older('ZZT');
      await executeBotRun(buy('ZZT'), owner);
      db.fail['paper_trades.update'] = { code: '42501', after: 1 };
      expect((await runClose('ZZT', owner)).status).toBe('error');
      const sale = await runClose('ZZT', owner);
      expect(sale).toMatchObject({ status: 'closed', beforeCurrencyCost: 'some', fill: { quantity: 200, currencyCost: 19.98 } });
      expect(sale.realisedPnl).toBeCloseTo(soldFor(), 2);
    });

    it('with every buy sold and only the holding left: the cost already kept', async () => {
      open('AUD');
      await executeBotRun(buy('ZZT'), owner);
      db.fail['paper_positions.delete'] = { code: '42501' };
      expect((await runClose('ZZT', owner)).status).toBe('error');
      const kept = structuredClone(trades());
      priceMoves();
      const sale = await runClose('ZZT', owner);
      expect(sale).toMatchObject({ status: 'closed', fill: { quantity: 100, fillPrice: 39.96, currencyCost: 19.98 } });
      expect(trades()).toEqual(kept);
      expect(sale.realisedPnl).toBeCloseTo(soldFor(), 2);
    });
  });

  it('says nothing about an older trade that would pay none today', async () => {
    open('USD');
    older('ZZT');
    expect((await held('ZZT')).beforeCurrencyCost).toBeUndefined();
    expect((await runClose('ZZT', owner)).beforeCurrencyCost).toBeUndefined();
  });
});

describe('an idea kept beside a pretend trade', () => {
  beforeEach(() => void Object.assign(index, { closes: { '2026-06-02': 590, '2026-12-24': 612.5 }, onRead: () => {} }));

  it('keeps no index price at the sale when the fund has none for that day, and the trade is still sold', async () => {
    await executeBotRun(order(2), owner);
    db.tables.paper_trade_ideas = [{ user_id: 'reader-a', paper_trade_id: trades()[0]!.id, index_symbol: 'QQQ', index_entry_price: 600 }];
    index.closes = { '2026-12-24': 612.5 };
    expect((await runClose(NAME, owner)).status).toBe('closed');
    expect(db.tables.paper_trade_ideas[0]).not.toHaveProperty('index_exit_price');
  });

  it('is read only once the whole sale is kept, its order line included', async () => {
    await executeBotRun(order(2), owner);
    db.tables.paper_trade_ideas = [{ user_id: 'reader-a', paper_trade_id: trades()[0]!.id, index_symbol: 'QQQ', index_entry_price: 600 }];
    const keptByThen: unknown[] = [];
    index.onRead = () => void keptByThen.push(...(db.tables.paper_orders ?? []).filter((row) => row.side === 'sell'));
    expect((await runClose(NAME, owner)).status).toBe('closed');
    expect(keptByThen).toHaveLength(1);
  });

  it('gets the index price from the same day as the price it was sold at, and no other idea is touched', async () => {
    await executeBotRun(order(2), owner);
    const sold = trades()[0]!.id;
    const kept = (over: Row): Row => ({ user_id: 'reader-a', index_symbol: 'QQQ', index_entry_price: 600, ...over });
    db.tables.paper_trade_ideas = [kept({ paper_trade_id: sold }), kept({ paper_trade_id: 'another-trade' })];
    expect((await runClose(NAME, owner)).status).toBe('closed');
    const [mine, other] = db.tables.paper_trade_ideas;
    expect(mine!.index_exit_price).toBe(590);
    expect(other).not.toHaveProperty('index_exit_price');
  });

  it('is left alone when no index price was read at the buy', async () => {
    await executeBotRun(order(2), owner);
    db.tables.paper_trade_ideas = [{ user_id: 'reader-a', paper_trade_id: trades()[0]!.id, index_symbol: 'QQQ', index_entry_price: null }];
    expect((await runClose(NAME, owner)).status).toBe('closed');
    expect(db.tables.paper_trade_ideas[0]).not.toHaveProperty('index_exit_price');
  });

  it('does not undo the sale when the index price could not be saved', async () => {
    await executeBotRun(order(2), owner);
    db.fail['paper_trade_ideas.update'] = { code: '42P01' };
    expect((await runClose(NAME, owner)).status).toBe('closed');
    expect(trades()[0]!.exit_time).toBeTruthy();
  });
});

describe('the cash in a practice account', () => {
  beforeEach(() => void vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example'));
  afterEach(() => void vi.unstubAllEnvs());
  /** What one share of the order takes: the price with slippage. The fee on a buy this small is the $3 floor. */
  const priced = Math.round(cheapest.close * 1.001 * 100) / 100;
  const account = (cash: number, currency = 'USD') => void (db.tables.paper_accounts = [{ id: 'acct', user_id: 'reader-a', starting_cash: cash, currency }]);
  const propose = async (quantity: number) => {
    vi.mocked(runTradeReadiness).mockReset().mockResolvedValue({ ok: true, result: { readiness: 'paper_trade_eligible', reasons: ['Early turn.'] }, evidenceIds: [] } as never);
    return proposeBotRun({ symbol: NAME, quantity, creds: {} as AiCreds, owner });
  };
  const OVER = { status: 'error', saved: 'over_cash', error: 'Nothing was bought because it costs more than your practice cash, with the fee and any currency cost.' };

  it('buys nothing over it, fee included, and buys when it is exactly enough', async () => {
    account(priced * 2 + 2.99);
    expect(await executeBotRun(order(2), owner)).toEqual(OVER);
    expect([trades(), position(), flags()]).toEqual([[], undefined, []]);
    account(priced * 2 + 3);
    expect((await executeBotRun(order(2), owner)).status).toBe('paper_executed');
  });

  it('is what is left after the shares already bought', async () => {
    account(priced * 3 + 3);
    expect((await executeBotRun(order(2), owner)).status).toBe('paper_executed');
    expect(await executeBotRun(order(2), owner)).toEqual(OVER);
    expect(position()).toMatchObject({ quantity: 2 });
  });

  it('does not stop a sale: a holding worth more than the limit on one order is sold in full', async () => {
    account(100_000);
    const quantity = Math.floor(20_000 / cheapest.close);
    for (const buy of [order(quantity), order(quantity)]) expect((await executeBotRun(buy, owner)).status).toBe('paper_executed');
    expect(quantity * 2 * cheapest.close).toBeGreaterThan(25_000);
    expect(await runClose(NAME, owner)).toMatchObject({ status: 'closed', fill: { quantity: quantity * 2 } });
    expect(position()).toBeUndefined();
  });

  it('is counted in the account\'s own currency, and nothing is bought with no rate to count it at', async () => {
    account(priced * 2, 'AUD');
    const waiting = order(1);
    expect(await executeBotRun(waiting, owner)).toMatchObject({ status: 'error', saved: 'no_rate' });
    fx.rate = { rate: 2.5, from: 'USD', to: 'AUD', session: '2026-12-24' };
    expect(await executeBotRun(waiting, owner)).toEqual(OVER);
    fx.rate = { rate: 1.5, from: 'USD', to: 'AUD', session: '2026-12-24' };
    expect((await executeBotRun(waiting, owner)).status).toBe('paper_executed');
  });

  it('says an order was filled before, not that it costs too much, when its own first save used the cash', async () => {
    account(5);
    const approved = order(2);
    db.tables.paper_trades = [{ id: 't1', user_id: 'reader-a', paper_account_id: 'acct', symbol: NAME, source_order_id: approved.id, entry_price: priced, quantity: 2, fees: 3, exit_time: null }];
    db.saveStep = () => ({ data: [{ saved_trade_id: 't1', already_saved: true }], error: null });
    expect((await executeBotRun(approved, owner)).saved).toBe('already_filled');
    db.saveStep = null;
  });

  it('stops a proposal over it, and says both figures', async () => {
    account(100);
    const run = await propose(2);
    expect(run.status).toBe('blocked_by_risk');
    expect(run.report?.blocking.map((check) => check.id)).toEqual(['practice_cash']);
    expect(run.report?.blocking[0]?.detail).toContain('and you have US$100.00.');
  });

  it('warns about a large position, measured on the practice account, and still lets it through', async () => {
    account(priced * 4);
    const large = await propose(2);
    expect([large.status, large.report?.passed]).toEqual(['proposed', true]);
    expect(large.report?.warnings).toMatchObject([{ id: 'max_position_pct', detail: 'at 50% of it, above the 15% limit for one share.' }]);
    account(priced * 20);
    expect((await propose(2)).report?.warnings).toEqual([]);
  });

  it('counts the shares already held in that size', async () => {
    account(priced * 20);
    await executeBotRun(order(2), owner);
    expect((await propose(2)).report?.warnings.map((check) => check.id)).toEqual(['max_position_pct']);
  });

  it('asks no model when the account cannot be read, has no currency, or has no rate', async () => {
    db.fail['paper_accounts.select'] = { code: '57014' };
    expect(JSON.stringify((await propose(1)).verdict)).toContain('could not read your practice account');
    db.tables.operator_profiles = [{ user_id: 'reader-a', cash_available: 10_000 }];
    db.tables.profiles = [{ id: 'reader-a', base_currency: null }];
    expect(JSON.stringify((await propose(1)).verdict)).toContain("Your currency isn't set");
    account(5000, 'AUD');
    expect(JSON.stringify((await propose(1)).verdict)).toContain('no exchange rate');
    expect(runTradeReadiness).not.toHaveBeenCalled();
  });
});
