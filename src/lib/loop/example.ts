/**
 * Made-up figures for /visual-library/test-an-idea, where a browser pictures and measures the four cards. Never read
 * by a reader's own page. The companies are samples and so is every figure.
 */
import type { LoopGoal } from './goal';
import type { TodaysIdea } from './idea';
import type { PaidResult, TryingRow } from './trades';

const SAMPLE_SOURCES = [{ text: 'Holdings: Yahoo Finance prices', from: '2026-12-22', to: '2026-12-22' }, { text: 'Cash: the amount you saved' }];

export const LOOP_EXAMPLE_GOAL: Record<'ahead' | 'behind', LoopGoal> = {
  ahead: { state: 'standing', label: 'Ahead of your path', figure: 'A$2,300', since: { day: '2026-06-23', change: 'A$9,400' }, bar: { have: 0.8, path: 0.69 }, says: 'You have A$41,800: your path says A$39,500 by now', sources: SAMPLE_SOURCES },
  behind: { state: 'standing', label: 'Behind your path', figure: 'A$1,150', since: { day: '2026-06-23', change: 'A$5,950' }, bar: { have: 0.77, path: 0.8 }, says: 'You have A$38,350: your path says A$39,500 by now', sources: SAMPLE_SOURCES },
};

export const LOOP_EXAMPLE_IDEA: TodaysIdea = {
  state: 'idea',
  idea: {
    symbol: 'VRT',
    company: 'Vertiv',
    price: { value: 118.4, change: 1.8, currency: 'USD' },
    record: { rose: 6, of: 9, days: 20, moves: [-18, -7.5, -2.1, 1.4, 3.2, 5.6, 8.9, 12.4, 20], mark: 'too_early' },
    reasons: ['3 insiders bought US$2.6M'],
    risks: ['Up 11% in 30 days'],
    cautions: [],
    priced: { source: 'Yahoo Finance', on: '2026-12-22' },
    cost: 0.3,
    sources: [
      { about: 'Price', source: 'Yahoo Finance', on: '2026-12-22', close: true },
      { about: 'Setups like this', source: "Lyra's Track Record", on: '2026-12-22' },
      { about: 'Insiders', source: 'SEC Form 4', on: '2026-12-18' },
      { about: 'Price move', source: 'Yahoo Finance', on: '2026-12-22', close: true },
    ],
  },
};

export const LOOP_EXAMPLE_TRYING: TryingRow[] = [
  { id: 'sample-aapl', symbol: 'AAPL', nextOn: '2026-12-29', nextDays: 5, gone: 0.033 },
  { id: 'sample-msft', symbol: 'MSFT', nextOn: '2027-01-29', nextDays: 60, gone: 0.6 },
];

const paid = (symbol: string, pct: number, indexPct: number, from: number): PaidResult => ({
  symbol,
  pct,
  paid: pct > 0 ? 'yes' : 'no',
  days: 60,
  currency: 'USD',
  money: { from, to: from * (1 + pct / 100) },
  sold: null,
  indexPct,
  fund: 'Nasdaq-100 fund',
  own: [0, pct * 0.2, pct * 0.55, pct],
  index: [0, indexPct * 0.3, indexPct * 0.6, indexPct],
  from: '2026-09-28',
  to: '2026-12-22',
});

export const LOOP_EXAMPLE_PAID = {
  yes: paid('TXN', 9.6, 6.3, 1900),
  no: paid('MSFT', -0.8, 6.3, 2000),
  /** Sold on day 4 at a loss; the share then rose. The answer is the sale's. */
  soldAtLoss: { ...paid('TXN', 9.6, 6.3, 1900), paid: 'no' as const, money: null, sold: { on: '2026-10-02', pct: -10 } },
};
