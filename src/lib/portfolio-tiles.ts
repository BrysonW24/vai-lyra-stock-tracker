/**
 * A small chart for each holding on Portfolio (portfolio-v3.html): what each tile prints and draws, over the period
 * picked on the first card. Pure, so it can be checked by hand; the kit's `HoldingTiles` draws it.
 *
 * Each tile is worked out on its own holding: its price in its own currency, over its own trading days. So no
 * exchange rate is needed, and one holding that cannot be drawn never costs another its line.
 */
import type { HoldingTile, SeriesSlot } from '@/components/ScreenKitCharts';
import { formatCurrency } from '@/lib/format';
import { dayOfWeekWords, signedPct, WHY } from '@/lib/portfolio-first-card';
import { holdingLines, type ClosesBySymbol, type HoldingLine, type LineSpan, type NotInLine } from '@/lib/portfolio-lines';
import { currencyOf, uniqueNames } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * Under this many closes there is no line. A small line is stretched to the tile's height, so two closes a hair apart
 * would draw as a climb. A week has five closes at most, and three over Christmas.
 */
const LEAST: Record<LineSpan, number> = { '1W': 3, '1M': 5, '1Y': 5, Bought: 5 };

const OVER: Record<LineSpan, string> = { '1W': 'Over 1 week.', '1M': 'Over 1 month.', '1Y': 'Over 1 year.', Bought: 'Since you bought.' };
const START: Partial<Record<LineSpan, string>> = { '1W': 'The dashed line is the price a week ago.', '1M': 'The dashed line is the price a month ago.' };

const tone = (value: number): HoldingTile['sinceTone'] => (Math.abs(value) < 0.05 ? 'flat' : value > 0 ? 'up' : 'down');
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** "Fri 18 Dec" without its weekday: a tile has room for the date alone. */
const shortDay = (day: string) => dayOfWeekWords(day).split(' ').slice(1).join(' ');

export interface TilesInput {
  holdings: PortfolioHolding[];
  /** The order the tiles are drawn in: the colours' own, largest holding first. */
  order: Iterable<string>;
  /** Null when the daily prices could not be read. */
  closes: ClosesBySymbol | null;
  span: LineSpan;
  slotOf: (symbol: string) => SeriesSlot;
  /** The day's percent the holding's own row shows, or null when it was not read. */
  moveOf: (holding: PortfolioHolding) => number | null;
  /** When that move is from: "today", "on Thursday", "last session". */
  whenOf: (holding: PortfolioHolding) => string;
  companyOf: (symbol: string) => string | undefined;
  hrefOf: (holding: PortfolioHolding) => string | undefined;
}

/** Why a holding has no line, in the few words a tile has room for. */
function noLine(reason: NotInLine, holding: PortfolioHolding): string {
  if (reason === 'new' && holding.purchaseDate) return `Bought ${dayOfWeekWords(holding.purchaseDate.slice(0, 10))}, too recent for a line`;
  return capital(WHY[reason]);
}

/** The card's two sentences and a tile for each name. */
export function tilesCard({ holdings, order, closes, span, slotOf, moveOf, whenOf, companyOf, hrefOf }: TilesInput): { words: string[]; tiles: HoldingTile[] } {
  const names = [...new Set([...order, ...uniqueNames(holdings)])].filter((name) => holdings.some((holding) => holding.symbol === name));
  let drawn = 0;
  let late = false;
  const tiles = names.map((symbol): HoldingTile => {
    const lots = holdings.filter((holding) => holding.symbol === symbol);
    const first = lots[0]!;
    // One holding is one currency, so there is no rate to give.
    const read = closes ? holdingLines(lots, closes, null, span) : null;
    const line: HoldingLine | undefined = read?.lines[0];
    const held = line?.points.filter((point) => point !== null).length ?? 0;
    const short = held < LEAST[span];
    const priced = lots.find((lot) => Number.isFinite(lot.currentPrice));
    const move = lots.map(moveOf).find((value) => value !== null) ?? null;
    if (line && !short) drawn += 1;
    if (line?.late && !short) late = true;
    return {
      symbol,
      company: companyOf(symbol),
      // A line that starts inside the period says from when: its percent is not the whole period's.
      since: !line ? noLine(read?.leftOut[0]?.reason ?? 'closes', first) : `${signedPct(line.changePct)}${line.late ? ` from ${shortDay(line.from)}` : ''}${short ? ', too short for a line' : ''}`,
      sinceTone: line ? tone(line.changePct) : 'flat',
      price: priced ? formatCurrency(priced.currentPrice, currencyOf(priced)) : 'Not priced',
      // The day's name is cut to three letters so the move and its day stay on one line.
      day: move === null ? 'Move not read' : `${signedPct(move)} ${whenOf(first).replace(/^on (\w{3})\w*$/, 'on $1')}`,
      dayTone: move === null ? 'flat' : tone(move),
      values: line && !short ? line.points : undefined,
      slot: slotOf(symbol),
      href: hrefOf(first),
    };
  });
  // Nothing is said of a dashed line that is not on the card.
  return { words: drawn > 0 ? [OVER[span], (late ? undefined : START[span]) ?? 'The dashed line is where each line starts.'] : [OVER[span]], tiles };
}
