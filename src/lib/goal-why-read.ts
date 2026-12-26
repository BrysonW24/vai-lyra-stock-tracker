import 'server-only';
import { addDays } from '@/lib/goal';
import { colourSales } from '@/lib/goal-colour';
import { readGoalSales, type GoalSales } from '@/lib/goal-colour-read';
import type { SavedGoal } from '@/lib/goal-input';
import { buysInTodaysShares } from '@/lib/goal-lots';
import type { DepositMonth } from '@/lib/goal-deposits';
import { goalWhy, indexMove, sharesSince, whySymbols, type GoalWhy, type LoggedBuy, type PathNow, type SharesSince } from '@/lib/goal-why';
import { localDayIso } from '@/lib/local-day';
import { readBuysSince } from '@/lib/logged-buys';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { convert, type FxRates } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

export { readBuysSince };

const INDEXES = [
  { name: 'ASX 200', symbol: '^AXJO' },
  { name: 'S&P 500', symbol: '^GSPC' },
] as const;
/** A book with more names than this is not read for one page. */
const MOST_NAMES = 60;
/** A year of closes, less a week: the first day needs a close at or just before it. */
const YEAR_DAYS = 358;

export interface WhyReaders {
  read?: typeof readDailyCloses;
  readSales?: (today: string, since: string) => Promise<GoalSales | null>;
  readBuys?: (since: string) => Promise<LoggedBuy[] | null>;
}

/**
 * Everything the page needs beyond the goal and the holdings: the sales and purchases since the path started, each
 * share's daily closes by ticker alone, and the two indexes. A part that cannot be read is said to be missing and the
 * rest is still handed back. The months are the caller's, already read.
 */
export async function readGoalWhy(
  { goal, path, months, holdings, fx, today = localDayIso(new Date()) }: { goal: SavedGoal; path: PathNow; months: readonly DepositMonth[] | null; holdings: PortfolioHolding[]; fx: FxRates | null; today?: string },
  { read = readDailyCloses, readSales = (day, since) => readGoalSales(day, undefined, since), readBuys = readBuysSince }: WhyReaders = {},
): Promise<GoalWhy> {
  const start = goal.startDate;
  const range = start >= (addDays(today, -YEAR_DAYS) ?? today) ? '1y' : '5y';
  const closesOf = (symbol: string) => read(symbol, range).catch(() => null);
  const gatherShares = async (): Promise<SharesSince> => {
    const failed: SharesSince = { unread: { symbol: null, missing: 'shares' } };
    const [sold, buys] = await Promise.all([readSales(today, start), readBuys(start)]);
    if (!sold || !buys) return failed;
    const sales = colourSales(sold, today, start);
    if ('unread' in sales) return { unread: { symbol: sales.unread, missing: 'sale' } };
    const symbols = whySymbols(holdings, sales.lots);
    if (symbols.length > MOST_NAMES) return failed;
    const series = await Promise.all(symbols.map(closesOf));
    return sharesSince({
      holdings, sold: sales.lots, buys: buysInTodaysShares(buys, sold.splits ?? {}, today), startDate: start,
      closes: Object.fromEntries(symbols.map((symbol, at) => [symbol, series[at]])),
      rate: (currency) => convert(1, currency, goal.currency, fx),
    });
  };
  const [shares, indexes] = await Promise.all([
    gatherShares().catch((): SharesSince => ({ unread: { symbol: null, missing: 'shares' } })),
    Promise.all(INDEXES.map(async ({ name, symbol }) => indexMove(name, await closesOf(symbol), start, today))),
  ]);
  return goalWhy({ goal, path, months, shares, indexes, today });
}
