import { dayMove, type DayMove, type MoveDay } from '@/lib/day-move';
import { bookOf, convert, currencyOf, isPriced, splitUnresolved, uniqueNames, type Book } from '@/lib/portfolio-totals';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/**
 * The sums behind Home's portfolio cards: what each holding did over its latest session, and what that
 * adds up to. Every card takes its figures from here, so the total, the bars and the day named beside
 * them come from one set of moves and cannot disagree.
 */

/** Each holding's move for its latest session, by the one rule (lib/day-move): a figure with its day, or null for not known. */
function movesOf(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): (DayMove | null)[] {
  const signals = new Map(data.signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal]));
  return holdings.map((holding) => dayMove(holding.symbol, { signal: signals.get(holding.symbol), quote: quotes[holding.symbol], holding }));
}

/** Each holding as it stood before its latest session's move, or null where no move was read for it. */
function beforeMove(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): (PortfolioHolding | null)[] {
  const moves = movesOf(data, holdings, quotes);
  return holdings.map((holding, index) => (moves[index] ? { ...holding, marketValue: holding.marketValue / (1 + moves[index]!.pct / 100) } : null));
}

/**
 * Where each read move is dated. An ASX name, or a US name over a holiday, can be on another day than the rest
 * of the book, so the line names one day only when these agree.
 */
export function bookMoveSources(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): MoveDay[] {
  return movesOf(data, holdings, quotes).flatMap((move) => (move ? [move.day] : []));
}

/**
 * The book's move over the latest session, in the total's currency, or null when any holding in the
 * total has no move read: a change over only part of the book is not the book's change.
 * `data.baseCurrency` must be the one `book` was worked out with, so that both days are counted the same way.
 */
export function bookDayChange(
  data: DashboardData,
  holdings: PortfolioHolding[],
  quotes: LocalQuotes,
  book: { value: number; currency: string },
): { money: number; pct: number } | null {
  const before = beforeMove(data, holdings, quotes);
  if (before.length === 0 || before.some((holding) => holding === null)) return null;
  // With no currency saved the total converts nothing, so the day before converts nothing either.
  const then = bookOf({ ...data, baseCurrency: book.currency, fx: data.baseCurrency == null ? null : data.fx }, before as PortfolioHolding[]).value;
  return then > 0 ? { money: book.value - then, pct: (book.value / then - 1) * 100 } : null;
}

/**
 * When some holdings have a move and some do not: the money moved by the part that was read, how many names that is
 * of how many, and which were not read. It is said as a part, never as the book's own move. Null when every name was
 * read (bookDayChange has the whole) or none was. `data.baseCurrency` must be the one the total was worked out with.
 */
export function bookPartMove(
  data: DashboardData,
  holdings: PortfolioHolding[],
  quotes: LocalQuotes,
  currency: string,
): { money: number; read: number; of: number; unread: string[] } | null {
  const before = beforeMove(data, holdings, quotes);
  const unread = uniqueNames(holdings.filter((_, index) => before[index] === null));
  if (unread.length === 0) return null;
  // Each name's own money, then into the total's currency. Never a book of the read part alone: with no holding in the
  // total's currency, that book counts in another one, and US$10 would print as A$10. As in the total, nothing is
  // converted for a reader who saved no currency, and a name that cannot be converted is not in it.
  const rates = data.baseCurrency == null ? null : (data.fx ?? null);
  const moved = holdings.flatMap((holding, index) => {
    const then = unread.includes(holding.symbol) ? null : before[index];
    const money = then ? convert(holding.marketValue - then.marketValue, currencyOf(holding), currency, rates) : null;
    return money !== null && Number.isFinite(money) ? [{ symbol: holding.symbol, money }] : [];
  });
  // Only the names whose money is in the figure are counted as read.
  const read = new Set(moved.map((move) => move.symbol)).size;
  return read > 0 ? { money: moved.reduce((sum, move) => sum + move.money, 0), read, of: uniqueNames(holdings).length, unread } : null;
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
