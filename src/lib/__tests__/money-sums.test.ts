/**
 * Small made-up portfolios worked out by hand, each carried through every figure Portfolio gives for it: what it is
 * worth, the day's move, the gain and the return. Trades go through the real store on the device, so a wrong step
 * anywhere between logging a trade and the figure shows here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayMove } from '@/lib/day-move';
import { holdingSplit, type SplitActions } from '@/lib/holding-splits';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { loadLocalHoldings, type LocalHolding } from '@/lib/local-portfolio';
import { addLocalTradeLog, loadLocalTradeLogs } from '@/lib/local-trades';
import { dayFigure } from '@/lib/portfolio-figures';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { bookTotals } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { heldAndSold } from '@/lib/true-return/held-and-sold';
import { soldShares } from '@/lib/true-return/sold-shares';
import { parcelsOf, trueReturnIn } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

const NOW = new Date('2026-12-24T02:00:00Z');
const TODAY = '2026-12-24';
const JAN = '2026-01-05';
const MAR = '2026-03-02';
const JUN = '2026-06-01';

const series = (jan: number, mar: number, now: number): IndexSeries => ({ dates: [JAN, MAR, '2026-12-23'], closes: [jan, mar, now] });
const indices = { USD: series(100, 110, 120), AUD: series(8000, 8400, 8800) };
/** Australian dollars for one US dollar: 1.50 in January, 1.60 now. */
const audPerUsd = series(1.5, 1.55, 1.6);
const rates = { dates: audPerUsd.dates, audPerUsd: audPerUsd.closes, source: 'European Central Bank', readOn: TODAY };
const fx = { asOf: '23 Dec', usdPer: { AUD: 1 / 1.6 } };
const noSplits: SplitActions = { splits: [], closes: {} };

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    dispatchEvent: () => true,
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: 100 }) })));
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function trade(side: 'buy' | 'sell', symbol: string, shares: number, price: number, tradedOn: string, fee?: number) {
  const log = await addLocalTradeLog({ side, symbol, notional: shares * price, shares, price, tradedOn, fee });
  expect(log, `${side} ${symbol}`).not.toBeNull();
  vi.advanceTimersByTime(1000);
}

/** Every figure for a book, in one currency. `saved` is for a holding typed in, with no trade logged. */
function figures(quotes: LocalQuotes, { currency = 'USD', saved, actions = null, funds }: { currency?: 'USD' | 'AUD'; saved?: LocalHolding[]; actions?: ActionsBySymbol | null; funds?: typeof indices } = {}) {
  const local = saved ?? loadLocalHoldings();
  const holdings = buildLocalPortfolioHoldings(local, [], quotes);
  const sold = soldShares(loadLocalTradeLogs(), local, { NVDA: noSplits, 'BHP.AX': noSplits }, TODAY, 'Australia/Sydney');
  const market = { indices, funds, rates };
  const moveOf = (holding: PortfolioHolding) => dayMove(holding.symbol, { quote: quotes[holding.symbol], holding })?.pct ?? null;
  return {
    holdings,
    book: bookTotals(holdings, currency, 0, fx),
    day: dayFigure(holdings, moveOf, currency, 1.6, () => ''),
    whole: trueReturnIn(parcelsOf(holdings, sold), currency, market, actions, audPerUsd)!,
    card: heldAndSold({ holdings, sold, market, actions, base: currency, now: NOW }),
  };
}

const nvda = (price: number, changePercent: number) => ({ NVDA: { price, changePercent, currency: 'USD' } });

describe('a portfolio worked out by hand', () => {
  it('one buy, with its fee', async () => {
    await trade('buy', 'NVDA', 10, 100, JAN, 10);
    const { book, day, whole } = figures(nvda(126, 5));
    // 10 at 126 is 1,260, for 1,000 and a fee of 10. Yesterday they were 120 each.
    expect(book.value).toBeCloseTo(1260, 6);
    expect(book.pnl).toBeCloseTo(250, 6);
    expect(book.pnlPct).toBeCloseTo((250 / 1010) * 100, 6);
    expect(day.money).toBeCloseTo(60, 6);
    expect(day.pct).toBeCloseTo(5, 6);
    expect(whole.total.gain).toBeCloseTo(250, 6);
    // The same 1,010 in the index, up from 100 to 120.
    expect(whole.total.indexGain).toBeCloseTo(202, 6);
  });

  it('two buys at different prices', async () => {
    await trade('buy', 'NVDA', 10, 100, JAN);
    await trade('buy', 'NVDA', 10, 140, MAR);
    const { book, day, whole } = figures(nvda(126, 5));
    // 20 at 126 is 2,520, for 1,000 and 1,400.
    expect(book.value).toBeCloseTo(2520, 6);
    expect(book.cost).toBeCloseTo(2400, 6);
    expect(book.pnl).toBeCloseTo(120, 6);
    expect(day.money).toBeCloseTo(120, 6);
    expect(whole.yoursPct).toBeCloseTo(5, 6);
    // 1,000 from 100 to 120, and 1,400 from 110 to 120: each purchase from its own day.
    expect(whole.total.indexGain).toBeCloseTo(200 + 1400 * (120 / 110 - 1), 6);
  });

  it('part of it sold: what came back and what is left add up to what was paid', async () => {
    await trade('buy', 'NVDA', 10, 100, JAN);
    await trade('buy', 'NVDA', 10, 140, MAR);
    await trade('sell', 'NVDA', 5, 130, JUN);
    const { book, day, whole, card } = figures(nvda(126, 5));
    // 15 left at 126. Yesterday 120.
    expect(book.value).toBeCloseTo(1890, 6);
    expect(day.money).toBeCloseTo(90, 6);
    // 650 came back and 1,890 is held, for 2,400 paid.
    expect(whole.total.gain).toBeCloseTo(650 + 1890 - 2400, 6);
    // The five sold cost 100 each. The 15 left cost 500 and 1,400.
    expect(card.figure!.money.map(({ figure, words }) => `${figure} ${words}`)).toEqual([
      '+US$140.00 on US$2,400.00 paid',
      '-US$10.00 on shares you hold',
      '+US$150.00 on shares you sold',
    ]);
    // The five sold leave the index on the day of the sale, at 110.
    expect(whole.sold.indexGain).toBeCloseTo(50, 6);
    expect(whole.held.indexGain).toBeCloseTo(100 + 1400 * (120 / 110 - 1), 6);
  });

  it('all of one name sold: nothing is held, and the return is the sale\'s', async () => {
    await trade('buy', 'NVDA', 10, 100, JAN);
    await trade('sell', 'NVDA', 10, 130, JUN);
    const { holdings, book, whole, card } = figures(nvda(126, 5));
    expect(holdings).toEqual([]);
    expect(book.value).toBe(0);
    // Sold at 130. The 126 it is now is not theirs.
    expect(whole.total).toMatchObject({ cost: 1000, gain: 300 });
    expect(whole.yoursPct).toBeCloseTo(30, 6);
    expect(whole.indexPct).toBeCloseTo(10, 6);
    expect(card.label).toBe('Return on shares you sold');
  });

  it('a split: more shares at a lower price, and the same money paid', () => {
    const saved = [{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 400, purchaseDate: JAN }];
    // 10 for 1 in June. The price on the day of the purchase is now given as 40.
    const record: SplitActions = { splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }], closes: { [JAN]: 40 } };
    const split = holdingSplit({ averagePrice: 400, purchaseDate: JAN }, record, TODAY)!;
    const { book, day, whole } = figures({ NVDA: { price: 52, changePercent: 4, currency: 'USD', split } }, { saved });
    // 100 at 52 is 5,200, for 4,000. Yesterday 50 each.
    expect(book.value).toBeCloseTo(5200, 6);
    expect(book.pnl).toBeCloseTo(1200, 6);
    expect(day.money).toBeCloseTo(200, 6);
    expect(whole.yoursPct).toBeCloseTo(30, 6);
  });

  it('a dividend: in the return, and not in the worth or the gain on the price', async () => {
    await trade('buy', 'NVDA', 10, 100, JAN);
    const dividends = [{ exDate: JAN, amount: 3 }, { exDate: MAR, amount: 1 }];
    const actions: ActionsBySymbol = { NVDA: { currency: 'USD', dividends, splits: [], closes: {}, readAt: '2026-12-23T00:00:00Z' } };
    const { book, whole } = figures(nvda(126, 5), { actions, funds: indices });
    expect(book.value).toBeCloseTo(1260, 6);
    expect(book.pnl).toBeCloseTo(260, 6);
    // 1 a share in March. The one that went ex on the day they bought is not theirs.
    expect(whole.total.dividends).toBeCloseTo(10, 6);
    expect(whole.yoursPct).toBeCloseTo(27, 6);
  });

  it('a US share in Australian dollars, with the rate moved', async () => {
    await trade('buy', 'NVDA', 10, 100, JAN);
    const { day, whole } = figures(nvda(120, -4), { currency: 'AUD' });
    // US$1,000 at 1.50 was A$1,500. US$1,200 at 1.60 is A$1,920.
    expect(whole.total.cost).toBeCloseTo(1500, 6);
    expect(whole.total.gain).toBeCloseTo(420, 6);
    expect(whole.total.price).toBeCloseTo(320, 6);
    expect(whole.total.currency).toBeCloseTo(100, 6);
    // US$125 yesterday: US$50 down on ten, A$80.
    expect(day.money).toBeCloseTo(-80, 6);
  });

  it('an ASX share, in its own dollars and against its own index', async () => {
    await trade('buy', 'BHP.AX', 100, 40, JAN, 20);
    const { book, day, whole, card } = figures({ 'BHP.AX': { price: 44, changePercent: 10, currency: 'AUD' } }, { currency: 'AUD' });
    // 100 at 44 is A$4,400, for A$4,000 and a fee of A$20. Yesterday A$40 each.
    expect(book).toMatchObject({ currency: 'AUD', note: null });
    expect(book.value).toBeCloseTo(4400, 6);
    expect(book.pnl).toBeCloseTo(380, 6);
    expect(day.money).toBeCloseTo(400, 6);
    expect(whole.yoursPct).toBeCloseTo((380 / 4020) * 100, 6);
    expect(whole.indexPct).toBeCloseTo(10, 6);
    expect(card.figure!.money[0]).toMatchObject({ figure: '+A$380.00', words: 'on A$4,020.00 paid' });
  });

  it('US and Australian shares together: one worth, one day and one return', async () => {
    await trade('buy', 'BHP.AX', 100, 40, JAN);
    await trade('buy', 'NVDA', 10, 100, JAN);
    const { book, day, card } = figures({ ...nvda(120, -4), 'BHP.AX': { price: 44, changePercent: 10, currency: 'AUD' } }, { currency: 'AUD' });
    // A$4,400, and US$1,200 at 1.60.
    expect(book.value).toBeCloseTo(4400 + 1920, 6);
    // A$400 up and A$80 down, from A$6,000.
    expect(day.money).toBeCloseTo(320, 6);
    expect(day.pct).toBeCloseTo((320 / 6000) * 100, 6);
    // A$400 on BHP and A$420 on NVDA, for A$4,000 and A$1,500.
    expect(card.figure).toMatchObject({ value: '+14.9%' });
    expect(card.figure!.money[0]).toMatchObject({ figure: '+A$820.00', words: 'on A$5,500.00 paid' });
    expect(card.lines).toContain('Of your return, +A$100.00 is from the exchange rate moving.');
  });
});
