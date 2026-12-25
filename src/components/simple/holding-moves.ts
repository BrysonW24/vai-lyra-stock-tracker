import { beforeMove } from '@/components/simple/SimpleBook';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { isPriced, splitUnresolved, type Book } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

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
 * What each holding did to the total over its latest session, for Home's What moved card. The parts add up to the
 * first card's own change (`bookDayChange`), or to `bookPartMove` when some were not read: the same moves, the same
 * exchange rate, in the same currency. A name held in two lots is one part, and is left out whole when either lot
 * has no move.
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

/** The bars a card of `room` rows draws: every name when they fit, else the largest moves and one bar for the rest, so the bars still add up. */
export function barsThatFit(moves: HoldingMoves['moves'], room: number): { own: HoldingMoves['moves']; rest: { count: number; money: number } | null } {
  if (moves.length <= room) return { own: moves, rest: null };
  const largest = [...moves].sort((a, b) => Math.abs(b.money) - Math.abs(a.money) || a.symbol.localeCompare(b.symbol)).slice(0, room - 1);
  const others = moves.filter((move) => !largest.includes(move));
  return { own: moves.filter((move) => largest.includes(move)), rest: { count: others.length, money: others.reduce((sum, move) => sum + move.money, 0) } };
}

const WHY: Record<NoMove, string> = { move: 'no move read', price: 'no price', rate: 'no exchange rate', split: 'split unclear' };
/** The same reasons, short enough to sit two to a line at 320 beside their counts. */
const WHY_SHORT: Record<NoMove, string> = { move: 'no move', price: 'no price', rate: 'no rate', split: 'split unclear' };

/**
 * Who has no bar, in words that fit one line at 320: "BHP.AX, TSLA: no move read" for one reason and at most two
 * names; else a count by reason, "No bar for 4: 3 no move, 1 no price"; and past two reasons only the count, with
 * where each one is named. Null when every name has a bar.
 */
export function leftOutLine(leftOut: HoldingMoves['leftOut']): string | null {
  if (leftOut.length === 0) return null;
  const reasons = (Object.keys(WHY) as NoMove[]).filter((reason) => leftOut.some((row) => row.reason === reason));
  if (reasons.length === 1 && leftOut.length <= 2) return `${leftOut.map((row) => row.symbol).join(', ')}: ${WHY[reasons[0]!]}`;
  if (reasons.length > 2) return `No bar for ${leftOut.length} holdings: Portfolio names each`;
  return `No bar for ${leftOut.length}: ${reasons.map((reason) => `${leftOut.filter((row) => row.reason === reason).length} ${WHY_SHORT[reason]}`).join(', ')}`;
}
