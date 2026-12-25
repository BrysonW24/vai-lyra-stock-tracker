import 'server-only';
import { addDays } from '@/lib/goal';
import { colourSales } from '@/lib/goal-colour';
import { readGoalSales } from '@/lib/goal-colour-read';
import type { SavedGoal } from '@/lib/goal-input';
import type { DepositMonth } from '@/lib/goal-deposits';
import { goalWhy, indexMove, sharesSince, whySymbols, type GoalWhy, type LoggedBuy, type PathNow, type SharesSince } from '@/lib/goal-why';
import { localDayIso } from '@/lib/local-day';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { convert, type FxRates } from '@/lib/portfolio-totals';
import { fetchAllRows } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

type BuyRow = { id: string; symbol: string; currency: string | null; quantity_delta: number | string; fill_price: number | string; traded_on: string | null; created_at: string };

/**
 * The signed-in reader's purchases logged since a day, on their own session so row access holds them to their own rows.
 * Null when they could not all be read: never "none".
 */
export async function readBuysSince(since: string): Promise<LoggedBuy[] | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const userId = auth.user.id;
    // A purchase is logged on or after its day, so nothing logged before then is one made since.
    const loggedFrom = `${addDays(since, -1) ?? since}T00:00:00Z`;
    const logs = await fetchAllRows<BuyRow>((from, to) =>
      supabase.from('user_trade_logs').select('id, symbol, currency, quantity_delta, fill_price, traded_on, created_at').eq('user_id', userId).eq('status', 'applied').eq('side', 'buy').gte('created_at', loggedFrom).order('id').range(from, to),
    );
    if (!logs.complete) return null;
    // One with no currency or no day is left with its holding: nothing says what to count it from.
    return logs.rows.flatMap((row) => (row.currency && row.traded_on ? [{ symbol: row.symbol, currency: row.currency, day: row.traded_on.slice(0, 10), shares: Number(row.quantity_delta), price: Number(row.fill_price) }] : []));
  } catch {
    return null;
  }
}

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
  readSales?: (today: string, since: string) => Promise<SoldShares | null>;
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
      holdings, sold: sales.lots, buys, startDate: start,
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
