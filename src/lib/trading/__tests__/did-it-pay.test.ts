/** "Did it pay?": the answer, the money and the lines for one pretend trade, from what Lyra keeps and the daily closes. */
import { describe, expect, it } from 'vitest';
import { didItPay, drawnLines } from '../did-it-pay';
import type { PriceLine } from '../did-it-pay-prices';
import { pretendTrade, type IdeaRow } from '../pretend-trades';

// Thursday 24 December 2026, 9am in Sydney: still Wednesday 23 December in New York.
const NOW = new Date('2026-12-23T22:00:00Z');

const row = (symbol: string, bought_at: string, entry_price: number, over: Partial<IdeaRow> = {}): IdeaRow => ({
  paper_trade_id: `id-${symbol}`, symbol, bought_at, reason: null, currency: 'USD', entry_price,
  stop_price: null, target_price: null, index_symbol: 'QQQ', index_entry_price: 600, index_exit_price: null,
  stop_reached_on: null, target_reached_on: null, levels_checked_to: null,
  return_5d: null, return_20d: null, return_60d: null, index_return_5d: null, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price, exit_time: null, exit_price: null },
  ...over,
});

/** The drawing's trades, as the database would hold them. */
const TXN = row('TXN', '2026-09-28T15:00:00Z', 170, { return_60d: 9.6, index_return_60d: 6.3 });
const MSFT = row('MSFT', '2026-11-02T15:00:00Z', 400, { return_5d: 0.5, index_return_5d: 1.6, return_20d: -0.8, index_return_20d: 2.6 });
const NVDA = row('NVDA', '2026-11-23T15:00:00Z', 182, {
  return_5d: 1.1, index_return_5d: 0.4, return_20d: 4.2, index_return_20d: 3.1, index_exit_price: 609,
  paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 },
  target_price: 196, stop_price: 168, target_reached_on: '2026-12-18', levels_checked_to: '2026-12-23',
});
const AAPL = row('AAPL', '2026-12-21T15:00:00Z', 250);
const NO_INDEX = row('BHP', '2026-11-23T15:00:00Z', 52, { index_entry_price: null, return_20d: 1.9 });
const pay = (idea: IdeaRow, shares: number | null = 10) => didItPay(pretendTrade(idea, NOW), shares);

describe('the answer', () => {
  it('says yes when the pretend money grew, with what it became and what the same money did in the fund', () => {
    const paid = pay(TXN);
    expect(paid).toMatchObject({ state: 'result', answer: 'yes', over: 'in 60 trading days', put: 1700, after: null });
    expect(paid.became).toBeCloseTo(1863.2, 6);
    expect(paid.inFund).toBeCloseTo(1807.1, 6);
    expect(paid.points.map((each) => [each.name, each.points])).toEqual([['Day 5', null], ['Day 20', null], ['Day 60', 3.3]]);
  });

  it('says no for a loss in the same shape as a win, and gives the points behind the fund', () => {
    const paid = pay(MSFT, 5);
    expect(paid).toMatchObject({ state: 'result', answer: 'no', over: 'in 20 trading days', put: 2000 });
    expect(paid.became).toBeCloseTo(1984, 6);
    expect(paid.inFund).toBeCloseTo(2052, 6);
    expect(paid.points.slice(0, 2).map((each) => [each.name, each.points])).toEqual([['Day 5', -1.1], ['Day 20', -3.4]]);
    // The 60-day check has no figure: it carries its step, so the page can say when it is due.
    expect(paid.points[2]).toMatchObject({ name: 'Day 60', points: null, step: { days: 60 } });
  });

  it('is neither yes nor no for a move that rounds to nought, and never reads -0', () => {
    expect(pay(row('AMD', '2026-12-10T15:00:00Z', 100, { return_5d: -0.04, index_return_5d: 0.2 }))).toMatchObject({ answer: 'level' });
  });

  it("leads with the reader's own result once sold, and says apart from it what holding on would have given", () => {
    const paid = pay(NVDA);
    expect(paid).toMatchObject({ state: 'result', answer: 'yes', over: 'when you sold', put: 1820, after: 4.2 });
    // +2.0% at the sale, never the share's later +4.2%.
    expect(paid.move?.pct).toBeCloseTo(2, 1);
    expect(paid.became).toBeCloseTo(1856.4, 1);
    expect(paid.inFund).toBeCloseTo(1847.3, 1);
    expect(paid.points.map((each) => [each.name, each.points])).toEqual([['Day 5', 0.7], ['Sold', 0.5], ['If held', 1.1]]);
  });

  it('never calls a check from before the sale "after you sold"', () => {
    // Sold Friday 11 December with the 5-day check (1 December) the last one kept: nothing has been read since the sale.
    const soldAfterLastCheck = row('NVDA', '2026-11-23T15:00:00Z', 182, {
      return_5d: 1.1, index_return_5d: 0.4, index_exit_price: 609, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 },
    });
    const paid = pay(soldAfterLastCheck);
    expect(paid).toMatchObject({ state: 'result', over: 'when you sold', after: null });
    expect(paid.points.map((each) => [each.name, each.points])).toEqual([['Day 5', 0.7], ['Sold', 0.5]]);
  });

  it('says a sale with no price is not known: never "no result yet", and no later check stands in for it', () => {
    const noSalePrice = row('NVDA', '2026-11-23T15:00:00Z', 182, {
      return_5d: 1.1, index_return_5d: 0.4, return_20d: 4.2, index_return_20d: 3.1, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: null },
    });
    const paid = pay(noSalePrice);
    expect(paid).toMatchObject({ state: 'sold_no_price', answer: null, move: null, became: null, inFund: null, after: 4.2 });
    // The check kept before the sale is still theirs; there is no figure for the sale, and nothing is called due.
    expect(paid.points.map((each) => [each.name, each.points, each.step])).toEqual([['Day 5', 0.7, null], ['If held', 1.1, null]]);
  });

  it('gives no answer before the first result: when each check is due, and no money made up', () => {
    const paid = pay(AAPL, 8);
    expect(paid).toMatchObject({ state: 'waiting', answer: null, move: null, became: null, inFund: null, put: 2000 });
    expect(paid.points.map((each) => each.step?.state)).toEqual(['due', 'due', 'due']);
  });

  it('takes no side with no index price', () => {
    const paid = pay(NO_INDEX, 20);
    expect(paid).toMatchObject({ state: 'result', answer: 'yes', inFund: null });
    expect(paid.became).toBeCloseTo(1059.76, 2);
    expect(paid.points.find((each) => each.name === 'Day 20')?.points).toBeNull();
  });

  it('gives no money when the number of shares is not known, and still the answer', () => {
    expect(pay(TXN, null)).toMatchObject({ answer: 'yes', put: null, became: null, inFund: null });
  });
});

describe('the two lines', () => {
  const line = (symbol: string, days: Record<string, number>, lastDayFinished = true): PriceLine => {
    const points = Object.entries(days).map(([on, pct]) => ({ on, price: 100 + pct, pct }));
    return { state: 'ready', symbol, source: 'Yahoo Finance', from: { on: points[0].on, price: points[0].price }, points, to: points[points.length - 1].on, lastDayFinished };
  };
  const share = line('TXN', { '2026-12-01': 0, '2026-12-02': 10, '2026-12-03': -1, '2026-12-04': 21 });
  const index = line('QQQ', { '2026-12-01': 0, '2026-12-02': 0.5, '2026-12-04': 2 });
  const noIndex: PriceLine = { state: 'no_price', symbol: 'QQQ', why: 'not_read' };

  it('gives every trading day its place, with a break where one line has no close', () => {
    expect(drawnLines({ share, index }, null)).toEqual({
      days: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
      share: [0, 10, -1, 21],
      fund: [0, 0.5, null, 2],
      lastDay: '2026-12-04',
      finished: true,
      source: 'Yahoo Finance',
    });
  });

  it('breaks at a trading day neither has, and leaves no place for a weekend or a holiday', () => {
    // 26 November is Thanksgiving. Monday the 30th is a trading day the source gave nothing for.
    const gap = line('TXN', { '2026-11-25': 0, '2026-11-27': 1, '2026-12-01': 2 });
    expect(drawnLines({ share: gap, index: noIndex }, null)).toMatchObject({ days: ['2026-11-25', '2026-11-27', '2026-11-30', '2026-12-01'], share: [0, 1, null, 2], fund: null });
  });

  it("stops at Lyra's latest check, or at the last day before it that both have", () => {
    expect(drawnLines({ share, index }, '2026-12-02')).toMatchObject({ share: [0, 10], fund: [0, 0.5], lastDay: '2026-12-02' });
    expect(drawnLines({ share, index }, '2026-12-03')).toMatchObject({ lastDay: '2026-12-02' });
  });

  it('draws the share alone when there is no line for the fund', () => {
    expect(drawnLines({ share, index: noIndex }, null)).toMatchObject({ share: [0, 10, -1, 21], fund: null });
  });

  it('draws nothing when the share has no line, or none past its first day', () => {
    expect(drawnLines({ share: { state: 'no_price', symbol: 'TXN', why: 'not_read' }, index }, null)).toBeNull();
    expect(drawnLines({ share: line('TXN', { '2026-12-04': 0 }), index: noIndex }, null)).toBeNull();
  });

  it('knows when the last day drawn is not a close yet, and that an earlier day is one', () => {
    const open = line('TXN', { '2026-12-01': 0, '2026-12-02': 10, '2026-12-04': 21 }, false);
    expect(drawnLines({ share: open, index }, null)?.finished).toBe(false);
    expect(drawnLines({ share: open, index }, '2026-12-02')?.finished).toBe(true);
  });
});
