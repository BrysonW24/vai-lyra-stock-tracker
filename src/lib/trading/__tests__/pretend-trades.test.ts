import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { countPretendTrades, pretendTrade, readPretendTrades, sideOfIndex, tradingDayAfter, type IdeaRow } from '../pretend-trades';

// Thursday 24 December 2026, 9am in Sydney: still Wednesday 23 December in New York.
const NOW = new Date('2026-12-23T22:00:00Z');

/** A row as migration 134 holds it, just after the buy and before any result. */
const row = (over: Partial<IdeaRow> = {}): IdeaRow => ({
  paper_trade_id: '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01',
  symbol: 'NVDA',
  bought_at: '2026-11-23T15:04:05.123456+00:00',
  reason: null,
  currency: 'USD',
  entry_price: 182,
  stop_price: null,
  target_price: null,
  index_symbol: 'QQQ',
  index_entry_price: 600,
  index_exit_price: null,
  stop_reached_on: null,
  target_reached_on: null,
  levels_checked_to: null,
  return_5d: null,
  return_20d: null,
  return_60d: null,
  index_return_5d: null,
  index_return_20d: null,
  index_return_60d: null,
  paper_trades: { entry_price: 182, exit_time: null, exit_price: null },
  ...over,
});
const trade = (over: Partial<IdeaRow> = {}) => pretendTrade(row(over), NOW);

describe('the day a result is due', () => {
  it("counts the stock's own exchange's trading days, past weekends and holidays", () => {
    // Thanksgiving, 26 November, is not a trading day in New York. It is one in Sydney.
    expect(tradingDayAfter('2026-11-23', 5, 'US')).toBe('2026-12-01');
    expect(tradingDayAfter('2026-11-23', 5, 'ASX')).toBe('2026-11-30');
    expect(tradingDayAfter('2026-12-18', 1, 'US')).toBe('2026-12-21');
  });

  it('gives no day past the end of the holiday list', () => {
    expect(tradingDayAfter('2027-12-20', 60, 'ASX')).toBeNull();
  });

  it("dates the buy on the exchange's day, not the reader's or UTC's", () => {
    // 10am on Tuesday 24 November in Sydney is Monday evening in New York.
    expect(trade({ bought_at: '2026-11-23T23:00:00Z' }).boughtOn).toBe('2026-11-23');
    expect(trade({ symbol: 'BHP.AX', bought_at: '2026-11-23T23:00:00Z' }).boughtOn).toBe('2026-11-24');
  });

  it("says how many of the exchange's trading days the trade has run, and nought on the day of the buy", () => {
    // Now is Wed 23 Dec in New York. Bought Mon 21 Dec: Tuesday and Wednesday have traded.
    expect(trade({ bought_at: '2026-12-21T15:00:00Z' }).daysIn).toBe(2);
    // Bought Fri 20 Nov: Thanksgiving, Thu 26 Nov, is shut and not counted.
    expect(trade({ bought_at: '2026-11-20T15:00:00Z' }).daysIn).toBe(22);
    expect(trade({ bought_at: '2026-12-23T15:00:00Z' }).daysIn).toBe(0);
    // Past the end of the holiday list the count would be a guess.
    expect(pretendTrade(row({ bought_at: '2026-12-21T15:00:00Z' }), new Date('2031-06-02T15:00:00Z')).daysIn).toBeNull();
  });

  it('counts from the day the price is from, and from the day of the buy when that is missing or cannot be right', () => {
    // 9am on Monday 7 December in New York, before the open, at the close of Friday the 4th.
    const due = (price_day?: string | null) => {
      const bought = trade({ bought_at: '2026-12-07T14:00:00Z', paper_trades: { entry_price: 182, price_day, exit_time: null, exit_price: null } });
      expect(bought.boughtOn).toBe('2026-12-07');
      return bought;
    };
    expect(due('2026-12-04')).toMatchObject({ countedFrom: '2026-12-04', steps: [{ dueOn: '2026-12-11' }, {}, {}] });
    for (const missing of [undefined, null, '', 'soon', '2026-99-99', '2026-12-09']) {
      expect(due(missing)).toMatchObject({ countedFrom: '2026-12-07', steps: [{ dueOn: '2026-12-14' }, {}, {}] });
    }
  });

  it('stays due for five days after its day, then is not read, and shows a figure that turns up later', () => {
    // Bought Friday 11 December: the fifth trading day is Friday 18 December, which the job saves on Monday.
    const bought = row({ bought_at: '2026-12-11T15:00:00Z' });
    const first = (at: string, over: Partial<IdeaRow> = {}) => pretendTrade({ ...bought, ...over }, new Date(at)).steps[0];
    const due = { days: 5, dueOn: '2026-12-18', state: 'due', late: false, move: null };
    expect(first('2026-12-18T22:00:00Z')).toEqual(due);
    // Its day has passed and the nightly read has not come: still due, and marked late so no page names the 18th as ahead.
    expect(first('2026-12-21T15:00:00Z')).toEqual({ ...due, late: true });
    // The last minute of Wednesday 23 December in New York, then the first of Thursday.
    expect(first('2026-12-24T04:59:00Z')).toEqual({ ...due, late: true });
    expect(first('2026-12-24T05:01:00Z')).toEqual({ ...due, state: 'not_read' });
    expect(first('2026-12-30T15:00:00Z', { return_5d: 1.1, index_return_5d: 0.4 })).toEqual({ ...due, state: 'in', move: { pct: 1.1, indexPct: 0.4 } });
  });
});

describe('one pretend trade', () => {
  it("gives the tags Lyra's scan showed at the buy with the day its price is from, and none for a trade kept before they were", () => {
    const kept = (reasons: unknown, price_day = '2026-11-20') => trade({ paper_trades: { entry_price: 182, price_day, reasons, exit_time: null, exit_price: null } }).lyraReasons;
    const shown = [{ short: 'Volume 2.4x usual', long: 'Volume 2.4 times its 20-day average' }, { short: 'Near its 60-day low', long: '3% above its 60-day low' }];
    expect(kept(shown)).toEqual({ tags: ['Volume 2.4x usual', 'Near its 60-day low'], day: '2026-11-20' });
    // Kept, and no tags were shown: not the same as none kept.
    expect(kept([])).toEqual({ tags: [], day: '2026-11-20' });
    expect(trade().lyraReasons).toBeNull();
    expect(kept(null)).toBeNull();
    expect(kept('Volume 2.4x usual')).toBeNull();
    // A part that is not a tag is left out, never printed as one.
    expect(kept([{ short: 'Above its 50-day line' }, { long: 'no short form' }, 7, null, { short: '  ' }])?.tags).toEqual(['Above its 50-day line']);
  });

  it("keeps the reader's own reason, and none when they gave none", () => {
    expect(trade({ reason: 'Data centre orders are growing' }).reason).toBe('Data centre orders are growing');
    expect(trade().reason).toBeNull();
    expect(trade({ reason: '  ' }).reason).toBeNull();
  });

  it('shows the price paid and no result before the first one', () => {
    const fresh = trade({ symbol: 'AAPL', bought_at: '2026-12-21T15:00:00Z', entry_price: 198.4 });
    expect(fresh).toMatchObject({ boughtOn: '2026-12-21', boughtPrice: 198.4, latest: null, sold: null });
    expect(fresh.steps.map((step) => step.state)).toEqual(['due', 'due', 'due']);
    expect(sideOfIndex(fresh)).toBe('no_result');
  });

  it("takes the price from the trade when Lyra's part was not written, and says nothing when neither has it", () => {
    const unread = { entry_price: null, currency: null, index_symbol: null, index_entry_price: null };
    expect(trade(unread).boughtPrice).toBe(182);
    expect(trade({ ...unread, paper_trades: null }).boughtPrice).toBeNull();
  });

  it('leads with the longest result there is, with the index over the same days', () => {
    const both = trade({ return_5d: 1.1, index_return_5d: 0.4, return_20d: 4.2, index_return_20d: 3.1 });
    expect(both.latest).toEqual({ days: 20, pct: 4.2, indexPct: 3.1 });
    expect(both.steps.map((step) => step.state)).toEqual(['in', 'in', 'due']);
  });

  it('keeps a result of exactly nought as a result', () => {
    expect(trade({ return_5d: 0, index_return_5d: 0 }).latest).toEqual({ days: 5, pct: 0, indexPct: 0 });
  });

  it('gives its own move with no index when the index could not be read', () => {
    const alone = trade({ index_entry_price: null, return_20d: 1.9 });
    expect(alone.latest).toEqual({ days: 20, pct: 1.9, indexPct: null });
    expect(sideOfIndex(alone)).toBe('no_index');
  });

  it('compares nothing while the newest result waits for its index, though an earlier one has it', () => {
    const waiting = trade({ return_5d: 1.1, index_return_5d: 0.4, return_20d: 4.2, index_return_20d: null });
    expect(waiting.latest).toEqual({ days: 20, pct: 4.2, indexPct: null });
    expect(countPretendTrades([waiting])).toEqual({ kept: 1, ahead: 0, behind: 0, level: 0, noResult: 0, noIndex: 1 });
  });

  it('gives a stop and a target with the day reached and the last day checked, and nothing for one never set', () => {
    const levels = trade({ stop_price: 168, target_price: 196, target_reached_on: '2026-12-18', levels_checked_to: '2026-12-23' });
    expect(levels.stop).toEqual({ price: 168, reachedOn: null, checkedTo: '2026-12-23' });
    expect(levels.target).toEqual({ price: 196, reachedOn: '2026-12-18', checkedTo: '2026-12-23' });
    expect(trade({ stop_price: 168 }).stop).toEqual({ price: 168, reachedOn: null, checkedTo: null });
    expect(trade().stop).toBeNull();
  });

  it('says neither price was reached before the sale only when every day up to it was read', () => {
    const soldAt = (exit_time: string | null, over: Partial<IdeaRow>) =>
      trade({ stop_price: 168, target_price: 196, paper_trades: { entry_price: 182, exit_time, exit_price: 185 }, ...over }).atSale;
    // Friday 11 December, 1pm in New York.
    const friday = '2026-12-11T18:00:00Z';
    expect(soldAt(friday, { levels_checked_to: '2026-12-11' })).toBe('neither_reached');
    expect(soldAt(friday, { levels_checked_to: '2026-12-10' })).toBe('not_known');
    expect(soldAt(friday, { levels_checked_to: null })).toBe('not_known');
    // Sunday, and Monday before the open: Friday is the last day there was.
    for (const later of ['2026-12-13T18:00:00Z', '2026-12-14T14:00:00Z']) expect(soldAt(later, { levels_checked_to: '2026-12-11' })).toBe('neither_reached');
    expect(soldAt(friday, { levels_checked_to: '2026-12-11', stop_reached_on: '2026-12-09' })).toBeNull();
    expect(soldAt(friday, { stop_price: null, target_price: null })).toBeNull();
    expect(soldAt(null, { levels_checked_to: '2026-12-11' })).toBeNull();
  });

  it('gives the move to the sale, against the index to the same day', () => {
    const { sold } = trade({ index_exit_price: 609, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 } });
    expect(sold?.on).toBe('2026-12-11');
    expect(sold?.move?.pct).toBeCloseTo(2, 6);
    expect(sold?.move?.indexPct).toBeCloseTo(1.5, 6);
  });

  it('never makes up a sale result from a missing price', () => {
    const exit_time = '2026-12-11T18:00:00Z';
    expect(trade({ paper_trades: { entry_price: 182, exit_time, exit_price: null } }).sold).toEqual({ on: '2026-12-11', move: null });
    expect(trade({ paper_trades: { entry_price: 182, exit_time, exit_price: 185.64 } }).sold?.move?.indexPct).toBeNull();
  });
});

describe('ahead and behind', () => {
  it('puts every idea in one count, and leaves out those with no result or no index', () => {
    const counts = countPretendTrades([
      trade({ return_5d: 4.2, index_return_5d: 3.1 }),
      trade({ return_5d: -2.4, index_return_5d: 0.6 }),
      trade({ return_5d: 1.9 }),
      trade(),
      // Both print as +1.2%, so neither is ahead on the page.
      trade({ return_5d: 1.24, index_return_5d: 1.16 }),
    ]);
    expect(counts).toEqual({ kept: 5, ahead: 1, behind: 1, level: 1, noResult: 1, noIndex: 1 });
  });
});

/** Answers as PostgREST does: filtered by account, ordered, a page at a time. */
function database(rows: Array<IdeaRow & { user_id: string }>, { error, failFrom = 0 }: { error?: { code: string; message: string }; failFrom?: number } = {}) {
  const client = {
    from(table: string) {
      expect(table).toBe('paper_trade_ideas');
      let held = [...rows];
      const orders: Array<[keyof IdeaRow, boolean]> = [];
      const query = {
        select: () => query,
        eq(column: 'user_id', value: string) {
          held = held.filter((each) => each[column] === value);
          return query;
        },
        order(column: keyof IdeaRow, { ascending }: { ascending: boolean }) {
          orders.push([column, ascending]);
          return query;
        },
        async range(from: number, to: number) {
          if (error && from >= failFrom) return { data: null, error };
          const sorted = held.sort((a, b) => {
            for (const [column, ascending] of orders) {
              const order = String(a[column]).localeCompare(String(b[column]));
              if (order) return ascending ? order : -order;
            }
            return 0;
          });
          return { data: sorted.slice(from, to + 1), error: null };
        },
      };
      return query;
    },
  };
  return client as unknown as SupabaseClient;
}

describe('a share that split between the buy and the sale', () => {
  // 10 at US$100 became 100 at US$10 on Monday 7 December, and sold at US$12: up 20%. Side by side unchanged it is down 88%.
  const over: Partial<IdeaRow> = { entry_price: 100, index_exit_price: 609, paper_trades: { entry_price: 100, price_day: '2026-11-23', exit_time: '2026-12-11T18:00:00Z', exit_price: 12 } };
  const tenForOne = { date: '2026-12-07', factor: 10, label: '10-for-1' };
  const sold = (splitsOf: (symbol: string) => Array<typeof tenForOne> | null, more: Partial<IdeaRow> = {}) => pretendTrade(row({ ...over, ...more }), NOW, splitsOf).sold!;

  it('is up 20%, beside the fund, and keeps the price it sold at', () => {
    const after = sold((symbol) => (symbol === 'NVDA' ? [tenForOne] : []));
    expect(after.move!.pct).toBeCloseTo(20, 6);
    expect(after.move!.indexPct).toBeCloseTo(1.5, 6);
    expect(after.priceAfterSplit).toBe(12);
    expect(after.splitsUnread).toBeUndefined();
  });

  it('has no move, and says why, when the splits could not be read', () => {
    expect(sold(() => null)).toEqual({ on: '2026-12-11', move: null, splitsUnread: true });
  });

  it('says so when they were read and the share split on the day of the sale', () => {
    expect(sold(() => [{ ...tenForOne, date: '2026-12-11' }])).toEqual({ on: '2026-12-11', move: null, splitsUnread: true, splitThatDay: true });
  });

  it("counts the fund's own split, and gives the fund no move when its splits were not read", () => {
    const fund = sold((symbol) => (symbol === 'NVDA' ? [tenForOne] : [{ date: '2026-12-08', factor: 2, label: '2-for-1' }]), { index_exit_price: 304.5 });
    expect(fund.move!.indexPct).toBeCloseTo(1.5, 6);
    const none = sold((symbol) => (symbol === 'NVDA' ? [tenForOne] : null));
    expect(none.move!.pct).toBeCloseTo(20, 6);
    expect(none.move!.indexPct).toBeNull();
  });

  it('asks for the splits only of trades that were sold a day or more after the price paid', async () => {
    const asked: string[] = [];
    const readSplits = async (symbols: readonly string[]) => (asked.push(...symbols), () => [tenForOne]);
    const rows = [
      { ...row({ ...over, paper_trade_id: 'sold' }), user_id: 'reader-a' },
      { ...row({ paper_trade_id: 'held', symbol: 'TXN' }), user_id: 'reader-a' },
      { ...row({ paper_trade_id: 'same-day', symbol: 'AMD', paper_trades: { entry_price: 100, price_day: '2026-11-23', exit_time: '2026-11-23T20:00:00Z', exit_price: 101 } }), user_id: 'reader-a' },
    ];
    await readPretendTrades(database(rows), 'reader-a', NOW, readSplits);
    expect(asked).toEqual(['NVDA', 'QQQ']);
    // With no split record handed in, the sale is not known rather than a loss.
    const without = await readPretendTrades(database([rows[0]!]), 'reader-a', NOW);
    expect(without.state === 'ready' && without.trades[0]!.sold).toMatchObject({ move: null, splitsUnread: true });
  });
});

describe('reading them', () => {
  const mine = (over: Partial<IdeaRow>) => ({ ...row(over), user_id: 'reader-a' });

  it("reads one person's ideas, newest first, and no one else's", async () => {
    const read = await readPretendTrades(
      database([
        mine({ paper_trade_id: 'old', symbol: 'TXN', bought_at: '2026-09-28T15:00:00Z' }),
        mine({ paper_trade_id: 'new', symbol: 'AAPL', bought_at: '2026-12-21T15:00:00Z' }),
        { ...mine({ paper_trade_id: 'theirs', symbol: 'MSFT' }), user_id: 'reader-b' },
      ]),
      'reader-a',
      NOW,
    );
    expect(read.state === 'ready' && read.trades.map((each) => each.symbol)).toEqual(['AAPL', 'TXN']);
    expect(read.state === 'ready' && read.counts.kept).toBe(2);
  });

  it('has nothing to show with no idea kept, or before the table is there', async () => {
    expect(await readPretendTrades(database([]), 'reader-a', NOW)).toEqual({ state: 'none' });
    for (const missing of [
      { code: 'PGRST205', message: "Could not find the table 'public.paper_trade_ideas' in the schema cache" },
      { code: 'PGRST200', message: "Could not find a relationship between 'paper_trade_ideas' and 'paper_trades' in the schema cache" },
    ]) expect(await readPretendTrades(database([], { error: missing }), 'reader-a', NOW)).toEqual({ state: 'none' });
  });

  it('says a failed read failed, a missing column included, and never as none kept', async () => {
    for (const error of [
      { code: '42703', message: 'column paper_trade_ideas.index_exit_price does not exist' },
      { code: '57014', message: 'canceling statement due to statement timeout' },
    ]) expect(await readPretendTrades(database([mine({})], { error }), 'reader-a', NOW)).toEqual({ state: 'failed' });
    const lost = { from: () => { throw new TypeError('fetch failed'); } } as unknown as SupabaseClient;
    expect(await readPretendTrades(lost, 'reader-a', NOW)).toEqual({ state: 'failed' });
  });

  it('never shows part of the ideas as all of them', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => mine({ paper_trade_id: `trade-${String(i).padStart(4, '0')}` }));
    const all = await readPretendTrades(database(many), 'reader-a', NOW);
    expect(all.state === 'ready' && all.counts.kept).toBe(1200);
    const cut = { error: { code: '57014', message: 'timeout' }, failFrom: 1000 };
    expect(await readPretendTrades(database(many, cut), 'reader-a', NOW)).toEqual({ state: 'failed' });
  });
});
