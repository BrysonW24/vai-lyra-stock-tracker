/** The two pretend-money cards of the Test an idea page, from trades shaped as the database holds them. */
import { describe, expect, it } from 'vitest';
import { CHECK_MARKS, aheadBehind, checkedTo, latestResult, tryingNow } from '@/lib/loop/trades';
import { didItPay } from '@/lib/trading/did-it-pay';
import { countPretendTrades, pretendTrade, type IdeaRow } from '@/lib/trading/pretend-trades';

// Thursday 24 December 2026, 9am in Sydney: still Wednesday 23 December in New York.
const NOW = new Date('2026-12-23T22:00:00Z');

const row = (symbol: string, bought_at: string, entry_price: number, over: Partial<IdeaRow> = {}, quantity: number | null = 10): IdeaRow => ({
  paper_trade_id: `id-${symbol}`, symbol, bought_at, reason: null, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', entry_price,
  stop_price: null, target_price: null, index_symbol: symbol.endsWith('.AX') ? 'STW.AX' : 'QQQ', index_entry_price: 600, index_exit_price: null,
  stop_reached_on: null, target_reached_on: null, levels_checked_to: null,
  return_5d: null, return_20d: null, return_60d: null, index_return_5d: null, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price, quantity, exit_time: null, exit_price: null },
  ...over,
});
const trades = (rows: IdeaRow[]) => rows.map((each) => pretendTrade(each, NOW));

describe('trying now', () => {
  it('draws a trade with a check still to come, part of the way along, with its next check ahead of today', () => {
    const [aapl] = tryingNow(trades([row('AAPL', '2026-12-21T15:00:00Z', 198.4)]), NOW);
    expect(aapl.symbol).toBe('AAPL');
    expect(aapl.nextDays).toBe(5);
    expect(aapl.nextOn).toMatch(/^2026-12-(29|30)$/);
    expect(aapl.id).toBe('id-AAPL');
    // Before its day 5 check, so short of the day 5 mark.
    expect(aapl.gone).toBeGreaterThan(0);
    expect(aapl.gone as number).toBeLessThan(CHECK_MARKS[0]);
  });

  it('moves on to the next check once one is in, and leaves out a trade that was sold or is finished', () => {
    const kept = trades([
      row('AMD', '2026-12-10T15:00:00Z', 120, { return_5d: -2.4, index_return_5d: 0.6 }),
      row('NVDA', '2026-11-23T15:00:00Z', 182, { return_5d: 1.1, index_return_5d: 0.4, paper_trades: { entry_price: 182, quantity: 5, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 } }),
      row('TXN', '2026-09-22T15:00:00Z', 170, { return_5d: 1, return_20d: 2, return_60d: 9.6, index_return_5d: 1, index_return_20d: 1, index_return_60d: 6.3 }),
    ]);
    const shown = tryingNow(kept, NOW);
    expect(shown.map((each) => [each.symbol, each.nextDays])).toEqual([['AMD', 20]]);
    // Past its day 5 check and before day 20, so between the two marks.
    expect(shown[0].gone as number).toBeGreaterThan(CHECK_MARKS[0]);
    expect(shown[0].gone as number).toBeLessThan(CHECK_MARKS[1]);
  });

  it('keeps two trades in one share bought on the same day as two rows', () => {
    const twice = trades([
      { ...row('AAPL', '2026-12-21T15:00:00Z', 198.4), paper_trade_id: 'first' },
      { ...row('AAPL', '2026-12-21T16:00:00Z', 199), paper_trade_id: 'second' },
    ]);
    expect(tryingNow(twice, NOW).map((each) => each.id).sort()).toEqual(['first', 'second']);
  });

  it('shows nothing when there are no trades', () => {
    expect(tryingNow([], NOW)).toEqual([]);
  });
});

describe('did it pay', () => {
  const win = row('TXN', '2026-09-22T15:00:00Z', 190, { return_5d: 1.2, return_20d: 4, return_60d: 9.6, index_return_5d: 0.5, index_return_20d: 2.2, index_return_60d: 6.3 });
  const loss = row('MSFT', '2026-09-22T15:00:00Z', 400, { return_5d: -0.2, return_20d: -0.5, return_60d: -0.8, index_return_5d: 0.5, index_return_20d: 2.2, index_return_60d: 6.3 }, 5);

  it('says yes with what the pretend money became', () => {
    const result = latestResult(trades([win]));
    expect(result).toMatchObject({ symbol: 'TXN', paid: 'yes', pct: 9.6, days: 60, indexPct: 6.3, fund: 'Nasdaq-100 fund', currency: 'USD' });
    expect(result?.money?.from).toBeCloseTo(1900, 6);
    expect(result?.money?.to).toBeCloseTo(2082.4, 6);
    expect(result?.own).toEqual([0, 1.2, 4, 9.6]);
    expect(result?.index).toEqual([0, 0.5, 2.2, 6.3]);
  });

  it('says no in exactly the same shape, with every part a win has', () => {
    const yes = latestResult(trades([win]));
    const no = latestResult(trades([loss]));
    expect(no).toMatchObject({ symbol: 'MSFT', paid: 'no', pct: -0.8, days: 60 });
    expect(no?.money?.from).toBeCloseTo(2000, 6);
    expect(no?.money?.to).toBeCloseTo(1984, 6);
    expect(Object.keys(no ?? {}).sort()).toEqual(Object.keys(yes ?? {}).sort());
    expect(no?.own).toHaveLength(yes?.own.length ?? -1);
    expect(no?.index).toHaveLength(yes?.index?.length ?? -1);
  });

  it('answers a sold trade by its sale, and gives no amount for what the share did afterwards', () => {
    // Sold on day 4 for a 10% loss. The share then rose 9.6% by day 60, which the nightly job still measures.
    const sold = row('TXN', '2026-09-22T15:00:00Z', 190, {
      return_5d: 1.2, return_20d: 4, return_60d: 9.6, index_return_5d: 0.5, index_return_20d: 2.2, index_return_60d: 6.3,
      index_exit_price: 603, paper_trades: { entry_price: 190, quantity: 10, exit_time: '2026-09-28T18:00:00Z', exit_price: 171 },
    });
    const result = latestResult(trades([sold]));
    expect(result?.money).toBeNull();
    expect(result?.paid).toBe('no');
    expect(result?.sold).toEqual({ on: '2026-09-28', pct: -10 });
    // What the share went on to do is still there, as a percentage only.
    expect(result?.pct).toBe(9.6);
    expect(result?.own).toEqual([0, 1.2, 4, 9.6]);
  });

  it('says a held trade was not sold', () => {
    expect(latestResult(trades([win]))?.sold).toBeNull();
  });

  it('gives no amounts when the share count was not kept, and never guesses one', () => {
    expect(latestResult(trades([row('TXN', '2026-09-22T15:00:00Z', 190, { return_60d: 9.6, index_return_60d: 6.3 }, null)]))?.money).toBeNull();
  });

  it('draws no fund line when any of its checks is missing, and says the fund was not read', () => {
    const result = latestResult(trades([row('BHP.AX', '2026-11-16T01:00:00Z', 41.2, { return_5d: 0.4, index_return_5d: 0.1, return_20d: 1.9 })]));
    expect(result?.index).toBeNull();
    expect(result?.indexPct).toBeNull();
    expect(result?.fund).toBe('ASX 200 fund');
  });

  it('has no answer before the first result', () => {
    expect(latestResult(trades([row('AAPL', '2026-12-21T15:00:00Z', 198.4)]))).toBeNull();
    expect(latestResult([])).toBeNull();
  });

  it('counts ahead and behind, never a rate, and says nothing when no trade has both figures', () => {
    expect(aheadBehind(countPretendTrades(trades([win, loss, row('AAPL', '2026-12-21T15:00:00Z', 198.4)])))).toBe('1 ahead, 1 behind');
    expect(aheadBehind(countPretendTrades(trades([row('AAPL', '2026-12-21T15:00:00Z', 198.4)])))).toBeNull();
  });
});

describe('one rule and one day for did it pay', () => {
  const rows = [
    row('TXN', '2026-09-22T15:00:00Z', 190, { return_5d: 1.2, return_20d: 4, return_60d: 9.6, index_return_5d: 0.5, index_return_20d: 2.2, index_return_60d: 6.3 }),
    row('MSFT', '2026-09-22T15:00:00Z', 400, { return_5d: -0.2, return_20d: -0.5, return_60d: -0.04 }, 5),
    row('AMD', '2026-12-10T15:00:00Z', 120, { return_5d: -2.4, index_return_5d: 0.6 }),
    row('NVDA', '2026-09-22T15:00:00Z', 190, { return_5d: 1.2, return_20d: 4, return_60d: 9.6, index_exit_price: 603, paper_trades: { entry_price: 190, quantity: 10, exit_time: '2026-09-28T18:00:00Z', exit_price: 171 } }),
    row('INTC', '2026-09-22T15:00:00Z', 30, { return_5d: 1.2, paper_trades: { entry_price: 30, quantity: 10, exit_time: '2026-09-28T18:00:00Z', exit_price: null } }),
  ];

  it("gives every trade the answer its own page gives: a move that rounds to nought is level, a sale answers by the sale", () => {
    for (const trade of trades(rows)) {
      const page = didItPay(trade, trade.shares ?? null);
      const here = latestResult([trade]);
      expect(here?.paid).toBe(page.state === 'sold_no_price' ? 'not_known' : page.answer);
    }
    expect(trades(rows).map((trade) => latestResult([trade])?.paid)).toEqual(['yes', 'level', 'no', 'no', 'not_known']);
  });

  it('dates the count ahead and behind by the newest check that is in, across every trade', () => {
    const kept = trades(rows);
    const [txn, msft, amd] = kept;
    const lastCheck = (trade: (typeof kept)[number]) => trade.steps.find((step) => step.days === trade.latest?.days)?.dueOn as string;
    // TXN and AMD have their fund's result, so they are in the count; the newer of their last checks dates it.
    expect(checkedTo(kept)).toBe([lastCheck(txn), lastCheck(amd)].sort().at(-1));
    expect(checkedTo(kept)).toMatch(/^2026-12-\d\d$/);
    // MSFT's fund was not read, so it is in neither side and its checks never date the count.
    expect(checkedTo([msft])).toBeNull();
    expect(checkedTo([msft, amd])).toBe(lastCheck(amd));
    expect(checkedTo(trades([row('AAPL', '2026-12-21T15:00:00Z', 198.4)]))).toBeNull();
    expect(checkedTo([])).toBeNull();
  });
});
