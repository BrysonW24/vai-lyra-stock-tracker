import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import type { PretendTradeReply } from '../../src/app/api/trading/pretend-trades/[id]/route';
import type { PaidLines } from '../../src/lib/trading/did-it-pay';
import { pretendTrade, type IdeaRow } from '../../src/lib/trading/pretend-trades';
import { DAY, iso } from './fall-states';
import { reader } from './session';

/**
 * "Did it pay?", one pretend trade as its own page (practice-track-record-did-it-pay-v3.html): it paid, it did not,
 * sold early, and no result yet. The trade's read is answered here with made-up figures, counted by the app's own
 * code, so the page under test is the real one. Every day is so many days before the day the pictures are drawn,
 * so each state is the same state whenever they run. The companies are well known and every figure is made up.
 */
const ID = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01';
const PATH = `/track-record/trade/${ID}`;

/** A weekday so many days back, so a buy never falls on a weekend. */
function weekdayAgo(days: number, now: number): string {
  let at = now - days * DAY;
  while ([0, 6].includes(new Date(at).getUTCDay())) at -= DAY;
  return iso(at);
}
const weekdays = (from: string, to: string): string[] => {
  const days: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) if (![0, 6].includes(new Date(at).getUTCDay())) days.push(iso(at));
  return days;
};

/**
 * A made-up path through the kept figures: nought on the first day, each anchor's figure on its own day, a small
 * wobble between them. So the line passes through the same results the page prints.
 */
function path(days: string[], anchors: Array<[day: string, pct: number]>, wobble: number): number[] {
  const marks = [[0, 0] as [number, number], ...anchors.map(([day, pct]) => [days.indexOf(day), pct] as [number, number]).filter(([at]) => at > 0)];
  return days.map((_, at) => {
    const next = marks.findIndex(([place]) => place >= at);
    if (next <= 0) return next === 0 ? 0 : marks[marks.length - 1][1];
    const [from, low] = marks[next - 1];
    const [to, high] = marks[next];
    const along = (at - from) / (to - from);
    return low + (high - low) * along + (at === to ? 0 : wobble * Math.sin(Math.PI * along) * Math.sin(at * 1.3));
  });
}

type Made = { symbol: string; boughtAgo: number; price: number; shares: number; tag: string; results: Partial<Record<5 | 20 | 60, [share: number, fund: number]>>; soldAgo?: number; sale?: [share: number, fund: number]; stop?: number; target?: number };

function reply(made: Made): PretendTradeReply {
  const now = Date.now();
  const bought = weekdayAgo(made.boughtAgo, now);
  const sold = made.soldAgo ? weekdayAgo(made.soldAgo, now) : null;
  const result = (days: 5 | 20 | 60, which: 0 | 1) => made.results[days]?.[which] ?? null;
  const row: IdeaRow = {
    paper_trade_id: ID, symbol: made.symbol, bought_at: `${bought}T15:00:00Z`, reason: null, currency: 'USD', entry_price: made.price,
    stop_price: made.stop ?? null, target_price: made.target ?? null, index_symbol: 'QQQ', index_entry_price: 600,
    index_exit_price: made.sale ? 600 * (1 + made.sale[1] / 100) : null,
    stop_reached_on: null, target_reached_on: null, levels_checked_to: made.stop ? weekdayAgo(1, now) : null,
    return_5d: result(5, 0), return_20d: result(20, 0), return_60d: result(60, 0),
    index_return_5d: result(5, 1), index_return_20d: result(20, 1), index_return_60d: result(60, 1),
    paper_trades: {
      entry_price: made.price, price_day: bought, reasons: [{ short: made.tag, long: made.tag }],
      exit_time: sold ? `${sold}T18:00:00Z` : null, exit_price: made.sale ? made.price * (1 + made.sale[0] / 100) : null,
    },
  };
  const trade = pretendTrade(row, new Date(now));
  const days = weekdays(trade.countedFrom, weekdayAgo(1, now));
  const kept = trade.steps.filter((step) => step.state === 'in' && step.dueOn && step.move);
  const anchors = (which: 'pct' | 'indexPct') => [
    ...kept.map((step) => [step.dueOn as string, step.move?.[which] ?? 0] as [string, number]),
    ...(sold && made.sale ? [[sold, made.sale[which === 'pct' ? 0 : 1]] as [string, number]] : []),
  ].sort(([a], [b]) => a.localeCompare(b));
  const lines: PaidLines | null = kept.length && days.length > 1
    ? { days, share: path(days, anchors('pct'), 1.4), fund: path(days, anchors('indexPct'), 0.6), lastDay: days[days.length - 1] }
    : null;
  return { state: 'ready', trade, shares: made.shares, cameFrom: 'stock_page', fundPaid: 600, lines, noLines: lines ? null : 'not_read', source: 'Yahoo Finance' };
}

const serve = (made: Made) => async (page: Page) => {
  await page.route(/\/api\/trading\/pretend-trades\/[0-9a-f-]{36}$/, (route) => route.fulfill({ json: reply(made) }));
};
const shows = (words: string) => async (page: Page) => {
  await expect(page.getByRole('heading', { name: 'Did it pay?' })).toBeVisible();
  await expect(page.getByText(words).first()).toBeVisible({ timeout: 30_000 });
};
const user = reader('missed-reader@example.test');
const ONE_TRADE = 'One trade cannot show that a reason works.';

export const DID_IT_PAY_STATES = [
  {
    // It paid, and beat the fund. Dark at every width: the washed gap is judged in a small space.
    name: 'did-it-pay-paid', path: PATH, user, darkToo: true, open: shows(ONE_TRADE),
    before: serve({ symbol: 'TXN', boughtAgo: 100, price: 190, shares: 10, tag: 'Volume 2.1x usual', stop: 175, target: 205, results: { 5: [1.9, 1.2], 20: [2.1, 2.5], 60: [9.6, 6.3] } }),
  },
  {
    // It did not: the same page, with no softer words.
    name: 'did-it-pay-lost', path: PATH, user, open: shows(ONE_TRADE),
    before: serve({ symbol: 'MSFT', boughtAgo: 40, price: 500, shares: 4, tag: 'Near its 60-day low', stop: 470, target: 560, results: { 5: [0.5, 1.6], 20: [-0.8, 2.6] } }),
  },
  {
    // Sold early: the reader's own result leads, and what the share did after is said apart.
    name: 'did-it-pay-sold-early', path: PATH, user, open: shows('when you sold'),
    before: serve({ symbol: 'NVDA', boughtAgo: 40, soldAgo: 22, price: 182, shares: 10, tag: 'Above its 50-day line', stop: 168, target: 196, results: { 5: [1.1, 0.4], 20: [4.2, 3.1] }, sale: [2, 1.5] }),
  },
  {
    // Bought two days ago: the day of the first result leads, then when each check is due.
    name: 'did-it-pay-no-result-yet', path: PATH, user, open: shows('First result'),
    before: serve({ symbol: 'AAPL', boughtAgo: 2, price: 250, shares: 8, tag: 'Volume 1.8x usual', results: {} }),
  },
];
