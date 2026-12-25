import { beforeMove } from '@/components/simple/SimpleBook';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { convert, currencyOf, isPriced, splitUnresolved, type Book } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/**
 * Why a holding has no bar. `rate`: it is in another currency than the total and there is no rate for it. `currency`:
 * there is a rate, but the total converts nothing, because no currency was chosen for it.
 */
export type NoMove = 'price' | 'split' | 'rate' | 'currency' | 'move';

export interface HoldingMoves {
  /** What each name added or took, in the total's currency: the largest lift first, the largest drag last. */
  moves: Array<{ symbol: string; money: number }>;
  /** Names with no bar, and why. They are never drawn as unmoved. */
  leftOut: Array<{ symbol: string; reason: NoMove }>;
  /** Every name once, the largest holding first: the order a page gives its colours in. */
  names: string[];
  /** Names with a bar whose share count could not be checked against splits: the figure is drawn, in grey. */
  doubted: string[];
}

/**
 * What each holding did to the total over its latest session, for Home's What moved card. The parts add up to the
 * first card's own change (`bookDayChange`), or to `bookPartMove` when some were not read: the same moves, the same
 * exchange rate, in the same currency. A name held in two lots is one part, and is left out whole when either lot
 * has no move.
 */
export function holdingMoves(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes, book: Pick<Book, 'valued' | 'currency'>): HoldingMoves {
  const before = beforeMove(data, holdings, quotes);
  const worth = new Map(book.valued.map(({ holding, value }) => [holding, value]));
  const rows = new Map<string, { worth: number; money: number; why: NoMove | null; doubted: boolean }>();
  holdings.forEach((holding, index) => {
    const row = rows.get(holding.symbol) ?? { worth: 0, money: 0, why: null, doubted: false };
    const value = worth.get(holding);
    const was = before[index];
    if (splitUnresolved(holding)) row.why ??= 'split';
    else if (!isPriced(holding)) row.why ??= 'price';
    else if (value === undefined) row.why ??= convert(1, currencyOf(holding), book.currency, data.fx ?? null) === null ? 'rate' : 'currency';
    else {
      row.worth += value;
      if (holding.splitCheck) row.doubted = true;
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
    doubted: all.filter((row) => row.why === null && row.doubted).map((row) => row.symbol),
  };
}

/**
 * The bars a card of `room` rows draws: every name when they fit, else the largest moves and one bar for the rest, so
 * the bars still add up. `rest.symbols` are the names in that one bar, so it can be drawn as carefully as theirs would be.
 */
export function barsThatFit(moves: HoldingMoves['moves'], room: number): { own: HoldingMoves['moves']; rest: { count: number; money: number; symbols: string[] } | null } {
  if (moves.length <= room) return { own: moves, rest: null };
  const largest = [...moves].sort((a, b) => Math.abs(b.money) - Math.abs(a.money) || a.symbol.localeCompare(b.symbol)).slice(0, room - 1);
  const others = moves.filter((move) => !largest.includes(move));
  return { own: moves.filter((move) => largest.includes(move)), rest: { count: others.length, money: others.reduce((sum, move) => sum + move.money, 0), symbols: others.map((move) => move.symbol) } };
}

const WHY: Record<NoMove, string> = { move: 'no move read', price: 'no price', rate: 'no exchange rate', currency: 'in another currency', split: 'split unclear' };
/** The same reasons, short enough to sit two to a line at 320 beside their counts. */
const WHY_SHORT: Record<NoMove, string> = { move: 'no move', price: 'no price', rate: 'no rate', currency: 'other currency', split: 'split unclear' };
/** The most letters a counted line may have and still fit one line of the card at 320 (measured: 43 fit, 44 fill the line to the pixel). */
const ONE_LINE = 43;

/**
 * Who has no bar, in words that fit one line at 320: "BHP.AX, TSLA: no move read" for one reason and at most two
 * names; else a count by reason, "No bar for 4: 3 no move, 1 no price"; and past two reasons, or when that would be
 * too long for the line, only the count, with where each one is named. `doubted` are the names drawn in grey: with nobody left out the line says why, and with
 * both it sends the reader to Portfolio, which names each. Null when there is nothing to say.
 */
export function leftOutLine(leftOut: HoldingMoves['leftOut'], doubted: string[] = []): string | null {
  if (leftOut.length === 0) return doubted.length === 0 ? null : doubted.length <= 2 ? `${doubted.join(', ')}: splits not checked` : `Splits not checked for ${doubted.length} holdings`;
  if (doubted.length > 0) return 'No bar or a grey bar: Portfolio names each';
  const reasons = (Object.keys(WHY) as NoMove[]).filter((reason) => leftOut.some((row) => row.reason === reason));
  if (reasons.length === 1 && leftOut.length <= 2) return `${leftOut.map((row) => row.symbol).join(', ')}: ${WHY[reasons[0]!]}`;
  const counted = `No bar for ${leftOut.length}: ${reasons.map((reason) => `${leftOut.filter((row) => row.reason === reason).length} ${WHY_SHORT[reason]}`).join(', ')}`;
  return reasons.length > 2 || counted.length > ONE_LINE ? `No bar for ${leftOut.length}: Portfolio names each` : counted;
}
