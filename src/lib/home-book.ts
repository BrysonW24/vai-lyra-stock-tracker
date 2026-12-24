import { bookOf, isPriced, splitUnresolved, uniqueNames, type Book } from '@/lib/portfolio-totals';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/**
 * The sums behind Home's portfolio cards: what each holding did over its latest session, and what that
 * adds up to. Every card takes its figures from here, so the total, the bars and the day named beside
 * them come from one set of moves and cannot disagree.
 */

/** Each holding as it stood before its latest session's move, or null where no move was read for it. */
function beforeMove(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): (PortfolioHolding | null)[] {
  const signals = new Map(data.signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal]));
  return holdings.map((holding) => {
    const signal = signals.get(holding.symbol);
    // A stored signal with no day change holds a placeholder 0: that is not known, never a flat day.
    const scanned = signal?.dayChangeUnread ? undefined : signal?.priceChange1d;
    // The scan's own change first, then this device's quote (Solo), then the change the server's quote carried.
    const move = scanned !== undefined && Number.isFinite(scanned) ? scanned : (quotes[holding.symbol]?.changePercent ?? holding.dayChangePct);
    return typeof move === 'number' && Number.isFinite(move) && move > -100
      ? { ...holding, marketValue: holding.marketValue / (1 + move / 100) }
      : null;
  });
}

/**
 * Where each read move is dated: the scan's own session for a scanned name, else the session or time of the quote
 * the move came from. An ASX name, or a US name over a holiday, can be on another day than the rest of the book.
 */
export function bookMoveSources(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes) {
  const signals = new Map(data.signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal]));
  const before = beforeMove(data, holdings, quotes);
  return holdings.filter((_, index) => before[index] !== null).map((holding) => {
    const signal = signals.get(holding.symbol);
    if (signal && !signal.dayChangeUnread && Number.isFinite(signal.priceChange1d)) return signal;
    const quote = quotes[holding.symbol];
    return { symbol: holding.symbol, sessionDate: quote?.sessionDate ?? holding.priceSessionDate, asOf: quote?.asOf ?? holding.priceAsOf };
  });
}

/**
 * The book's move over the latest session, in the total's currency, or null when any holding in the
 * total has no move read: a change over only part of the book is not the book's change.
 */
export function bookDayChange(
  data: DashboardData,
  holdings: PortfolioHolding[],
  quotes: LocalQuotes,
  book: { value: number; currency: string },
): { money: number; pct: number } | null {
  const before = beforeMove(data, holdings, quotes);
  if (before.length === 0 || before.some((holding) => holding === null)) return null;
  const then = bookOf({ ...data, baseCurrency: book.currency }, before as PortfolioHolding[]).value;
  return then > 0 ? { money: book.value - then, pct: (book.value / then - 1) * 100 } : null;
}

/**
 * When some holdings have a move and some do not: the money moved by the part that was read, how many names that is
 * of how many, and which were not read. It is said as a part, never as the book's own move. Null when every name was
 * read (bookDayChange has the whole) or none was.
 */
export function bookPartMove(
  data: DashboardData,
  holdings: PortfolioHolding[],
  quotes: LocalQuotes,
  currency: string,
): { money: number; read: number; of: number; unread: string[] } | null {
  const before = beforeMove(data, holdings, quotes);
  const unread = uniqueNames(holdings.filter((_, index) => before[index] === null));
  const names = uniqueNames(holdings);
  const known = holdings.filter((holding) => !unread.includes(holding.symbol));
  if (unread.length === 0 || known.length === 0) return null;
  const scope = { ...data, baseCurrency: currency };
  const now = bookOf(scope, known).value;
  const then = bookOf(scope, before.filter((holding): holding is PortfolioHolding => holding !== null && !unread.includes(holding.symbol))).value;
  return Number.isFinite(now) && then > 0 ? { money: now - then, read: names.length - unread.length, of: names.length, unread } : null;
}

/** Why a holding has no bar. */
export type NoMove = 'price' | 'split' | 'rate' | 'move';

export interface HoldingMoves {
  /** What each name added or took, in the total's currency: the largest lift first, the largest drag last. */
  moves: Array<{ symbol: string; money: number }>;
  /** Names with no bar, and why. They are never drawn as unmoved. */
  leftOut: Array<{ symbol: string; reason: NoMove }>;
  /** Every name once, the largest holding first: the order a page gives its colours in. */
  names: string[];
}

/**
 * What each holding did to the total over its latest session. The parts add up to `bookDayChange`, or to
 * `bookPartMove` when some were not read: the same moves, the same exchange rate, in the same currency.
 * A name held in two lots is one part, and is left out whole when either lot has no move.
 */
export function holdingMoves(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes, book: Pick<Book, 'valued'>): HoldingMoves {
  const before = beforeMove(data, holdings, quotes);
  const worth = new Map(book.valued.map(({ holding, value }) => [holding, value]));
  const rows = new Map<string, { worth: number; money: number; why: NoMove | null }>();
  holdings.forEach((holding, index) => {
    const row = rows.get(holding.symbol) ?? { worth: 0, money: 0, why: null };
    const value = worth.get(holding);
    const was = before[index];
    if (splitUnresolved(holding)) row.why ??= 'split';
    else if (!isPriced(holding)) row.why ??= 'price';
    else if (value === undefined) row.why ??= 'rate';
    else {
      row.worth += value;
      if (!was) row.why ??= 'move';
      // The share of today's value that the move made, so the total's own exchange rate is on both sides.
      else if (holding.marketValue > 0) row.money += value * (1 - was.marketValue / holding.marketValue);
    }
    rows.set(holding.symbol, row);
  });
  const all = [...rows].map(([symbol, row]) => ({ symbol, ...row }));
  return {
    moves: all.filter((row) => row.why === null).map(({ symbol, money }) => ({ symbol, money })).sort((a, b) => b.money - a.money || a.symbol.localeCompare(b.symbol)),
    leftOut: all.filter((row) => row.why !== null).map(({ symbol, why }) => ({ symbol, reason: why! })),
    names: [...all].sort((a, b) => b.worth - a.worth || a.symbol.localeCompare(b.symbol)).map((row) => row.symbol),
  };
}
