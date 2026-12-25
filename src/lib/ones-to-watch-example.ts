import { sourcedWatchReasons } from '@/components/tickers/what-is-new';
import { demoDashboardData } from '@/lib/demo-data';
import type { WatchLines } from '@/lib/watch-lines';
import type { WatchReason } from '@/lib/watch-reasons';
import type { DashboardData, SignalRow } from '@/types/scanner';

/**
 * Made-up rows for /visual-library/ones-to-watch, where a browser measures Home's card. Never read by a reader's
 * screen. The words are the longest the card can be given: a long company with a long industry, an Australian
 * symbol, and the move on a Wednesday.
 */
const base = demoDashboardData.signals[0]!;
const row = (symbol: string, companyName: string, close: number, priceChange1d: number, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, symbol, companyName, close, priceChange1d, score: 90, status: 'strong_setup', sample: false, priceFinal: true,
  priceDay: '2026-12-09', scoredDay: '2026-12-09', scoredOn: 'daily', volumeRatio: 2.4, distanceFromLow: 4.2, priceVsSma50: 1.5, ...extra,
});

const signals = [
  row('NWRX', 'Northwire Enterprise Communications International Holdings', 1182.4, 12.3, { score: 95 }),
  row('HGDX.AX', 'Halcyon Grid Infrastructure', 104.02, -11.4),
  row('ADBX', 'Adebrix', 27.45, 0.8, { score: 85 }),
];
const GROUPS = ['enterprise_software', 'mega_cap_platform', 'semiconductor'];

export const onesToWatchExample: DashboardData = {
  ...demoDashboardData,
  mode: 'supabase',
  generatedFrom: 'supabase',
  signals,
  watchlist: [],
  portfolio: [],
  tickers: signals.map(({ symbol, companyName }, index) => ({ ...demoDashboardData.tickers[0]!, symbol, companyName, category: GROUPS[index]! })),
};

/** A month of closes for each name, so every row draws its small line. */
export const ONES_TO_WATCH_LINES: WatchLines = Object.fromEntries(
  signals.map(({ symbol, close }) => [symbol, Array.from({ length: 21 }, (_, n) => ({ day: `2026-11-${String(n + 9).padStart(2, '0')}`, close: close * (0.9 + n / 200 + Math.sin(n) / 60) }))]),
);

/** A contract from the longest buyer name the record holds and an insider purchase, in the words the card is given. */
const READ = { sourceUrl: 'https://www.usaspending.gov/award/EXAMPLE', readAt: '2026-12-09T12:00:00Z' };
export const ONES_TO_WATCH_SOURCED: Record<string, WatchReason[]> = {
  NWRX: sourcedWatchReasons([
    { kind: 'gov_award', symbol: 'NWRX', agency: 'National Aeronautics and Space Administration', date: '2026-12-02', amountUsd: 48_000_000, ...READ },
    { kind: 'insider_buy', symbol: 'NWRX', role: 'large owner', date: '2026-12-01', dateIs: 'traded', valueUsd: 1_000_000, ...READ },
  ]),
  ADBX: sourcedWatchReasons([{ kind: 'insider_buy', symbol: 'ADBX', role: 'officer', date: '2026-12-03', dateIs: 'traded', valueUsd: 330_000, ...READ }]),
};
