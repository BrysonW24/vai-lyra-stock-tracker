/** Today's idea for one reader: nothing at a weekend, and a failed read is never shown as "nothing today". */
import { beforeEach, describe, expect, it } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { cardIdea, chooseIdeas, readIdeas, readTodaysIdea } from '@/lib/loop/read-idea';

/** A client whose every read ends as the database would end it: with rows, or with an error. */
const client = (answer: { data: unknown[] | null; error: unknown }) => {
  const asked: string[] = [];
  const chain: Record<string, unknown> = {};
  const step = () => chain;
  for (const name of ['select', 'eq', 'in', 'or', 'gte', 'gt', 'lt', 'lte', 'order', 'limit', 'range', 'not', 'is', 'neq']) chain[name] = step;
  chain.then = (done: (value: typeof answer) => unknown) => Promise.resolve(answer).then(done);
  return { asked, from: (table: string) => (asked.push(table), chain) };
};

beforeEach(() => resetCacheForTests());

describe("today's idea, read for one reader", () => {
  it('shows no company on a Saturday in Sydney, and reads nothing of theirs', async () => {
    const db = client({ data: [], error: null });
    // Saturday 26 December 2026, 1pm in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-26T02:00:00Z'))).toEqual({ state: 'none' });
    expect(db.asked).toEqual([]);
  });

  it('says the read failed when the database gives errors, never that there is nothing today', async () => {
    const db = client({ data: null, error: { message: 'down' } });
    // Thursday 24 December 2026, 1pm in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-24T02:00:00Z'))).toEqual({ state: 'failed' });
  });

  it('keeps nothing from a failed read, so the next open asks the database again', async () => {
    const db = client({ data: null, error: { message: 'down' } });
    const thursday = Date.parse('2026-12-24T02:00:00Z');
    await readTodaysIdea(db, 'reader-1', thursday);
    const first = db.asked.filter((table) => table === 'stock_tickers').length;
    await readTodaysIdea(db, 'reader-1', thursday);
    expect(first).toBeGreaterThan(0);
    expect(db.asked.filter((table) => table === 'stock_tickers').length).toBe(first * 2);
  });

  it('reads the reader\'s own holdings, watchlist and mutes on every open', async () => {
    const db = client({ data: null, error: { message: 'down' } });
    const thursday = Date.parse('2026-12-24T02:00:00Z');
    await readTodaysIdea(db, 'reader-1', thursday);
    await readTodaysIdea(db, 'reader-1', thursday);
    for (const table of ['portfolio_positions', 'watchlist_items', 'user_alert_preferences']) expect(db.asked.filter((asked) => asked === table)).toHaveLength(2);
  });

  it('still counts Friday evening in New York as Saturday in Sydney', async () => {
    const db = client({ data: [], error: null });
    // Friday 25 December 2026, 8pm in New York: Saturday 26 December, noon in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-26T01:00:00Z'))).toEqual({ state: 'none' });
  });
});

describe('the one rule Home, Test an idea and Ask share', () => {
  // Thursday 24 December 2026, 1pm in Sydney. The shape Production stores; every company is made up.
  const THURSDAY = Date.parse('2026-12-24T02:00:00Z');
  const LAST = '2026-12-23T20:30:00+00:00';
  const scan = (symbol: string, signal_status: string, signal_score: number, close: number) => ({ symbol, candle_time: LAST, signal_status, signal_score, raw_payload: { close } });
  const month = (symbol: string, close: number) => ({ symbol, candle_time: '2026-11-23T20:30:00+00:00', close, source: 'yfinance' });
  const company = (symbol: string, company_name: string, industry: string) => ({ symbol, company_name, industry });
  const TABLES: Record<string, unknown[]> = {
    stock_signals: [scan('AAAX', 'strong_setup', 90, 110), scan('BBBX', 'strong_setup', 80, 55), scan('CCCX', 'watchlist_setup', 60, 20)],
    stock_candles: [month('AAAX', 100), month('BBBX', 50)],
    stock_tickers: [company('AAAX', 'Alder Works', 'Software'), company('BBBX', 'Birch Power', 'Energy'), company('CCCX', 'Cedar Foods', 'Food'), company('DDDX', 'Dogwood Rail', 'Rail')],
    signal_outcomes: [{ symbol: 'CCCX', signal_status: 'watchlist_setup', signal_candle_time: '2026-12-21T20:30:00Z', return_20d: null, scan_return_20d: null, index_return_20d: null, created_at: '2026-12-23T22:00:00Z' }],
  };
  /** Answers each table with its rows, whatever is asked of it. */
  const store = (tables: Record<string, unknown[]>) => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const name of ['select', 'eq', 'in', 'or', 'gte', 'gt', 'lt', 'lte', 'order', 'limit', 'range', 'not', 'is', 'neq']) chain[name] = () => chain;
      chain.then = (done: (value: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(done);
      return chain;
    },
  });
  const nobody = { held: [], watched: [], muted: () => false };
  const symbols = async (names: Parameters<typeof chooseIdeas>[2]) => {
    const chosen = await chooseIdeas(store(TABLES), THURSDAY, names);
    return chosen.state === 'ready' ? chosen.picks.map((pick) => pick.symbol) : chosen.state;
  };

  it('gives the first idea and those after it, for someone with no account', async () => {
    expect(await symbols(nobody)).toEqual(['AAAX', 'BBBX']);
  });

  it('leaves out a held, a watched and a muted name', async () => {
    expect(await symbols({ ...nobody, held: ['AAAX'] })).toEqual(['BBBX']);
    expect(await symbols({ ...nobody, watched: ['BBBX'] })).toEqual(['AAAX']);
    expect(await symbols({ ...nobody, muted: (symbol) => symbol === 'AAAX' })).toEqual(['BBBX']);
  });

  it('puts a company in the same industry as a name of theirs first, and keeps the rest', async () => {
    const tables = { ...TABLES, stock_tickers: [...TABLES.stock_tickers!, company('EEEX', 'Elm Grid', 'Energy')] };
    const chosen = await chooseIdeas(store(tables), THURSDAY, { ...nobody, held: ['EEEX'] });
    expect(chosen.state === 'ready' && chosen.picks.map((pick) => pick.symbol)).toEqual(['BBBX', 'AAAX']);
  });

  it('says how many companies were checked, on which day, and how many could not be', async () => {
    expect(await chooseIdeas(store(TABLES), THURSDAY, nobody)).toMatchObject({ state: 'ready', lookedAt: 3, unchecked: 1, pricesOn: '2026-12-23' });
  });

  it('tells a quiet day, a weekend and a failed read apart', async () => {
    const quiet = { ...TABLES, stock_signals: [scan('CCCX', 'watchlist_setup', 60, 20)] };
    expect(cardIdea(await chooseIdeas(store(quiet), THURSDAY, nobody))).toEqual({ state: 'none', lookedAt: 1, unchecked: 3, pricesOn: '2026-12-23' });
    expect(cardIdea(await chooseIdeas(store(TABLES), Date.parse('2026-12-26T02:00:00Z'), nobody))).toEqual({ state: 'weekend' });
    expect(cardIdea(await chooseIdeas(store(TABLES), THURSDAY, null))).toEqual({ state: 'failed' });
  });

  it('never calls a day quiet when no company could be checked', async () => {
    const old = { ...TABLES, stock_signals: [{ ...scan('CCCX', 'watchlist_setup', 60, 20), candle_time: '2026-12-01T20:30:00+00:00' }] };
    expect(await chooseIdeas(store(old), THURSDAY, nobody)).toEqual({ state: 'failed' });
  });

  it('gives Home and Test an idea the same company, with its risk', async () => {
    const theirs = { ...TABLES, portfolio_positions: [{ symbol: 'AAAX' }] };
    const home = cardIdea(await readIdeas(store(theirs), 'reader-1', THURSDAY));
    const page = await readTodaysIdea(store(theirs), 'reader-1', THURSDAY);
    expect(home).toEqual(page);
    expect(home).toMatchObject({ state: 'idea', idea: { symbol: 'BBBX', risks: ['Up 10% in 30 days'] } });
  });
});
