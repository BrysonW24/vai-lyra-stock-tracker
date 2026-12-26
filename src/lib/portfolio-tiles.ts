/**
 * A small chart for each holding on Portfolio (portfolio-v3.html, and portfolio-sparks-v3.html for the two days under
 * each line): what each tile prints and draws, over the period picked on the first card. Pure, so it can be checked by hand; the kit's `HoldingTiles` draws it.
 *
 * Each tile is worked out on its own holding: its price in its own currency, over its own trading days. So no
 * exchange rate is needed, and one holding that cannot be drawn never costs another its line.
 */
import type { HoldingTile, SeriesSlot } from '@/components/ScreenKitCharts';
import { formatSharePrice } from '@/lib/format';
import { DAY_NOT_KNOWN, moveWithDay } from '@/lib/home-words';
import { dayOfWeekWords, signedPct, WHY } from '@/lib/portfolio-first-card';
import { holdingLines, type ClosesBySymbol, type HoldingLine, type LineSpan, type NotInLine } from '@/lib/portfolio-lines';
import { currencyOf, uniqueNames } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * Under this many closes there is no line. A line on its own is stretched to the tile's height, so two closes a hair
 * apart would draw as a climb. A week has five closes at most, and three over Christmas.
 */
const LEAST: Record<LineSpan, number> = { '1W': 3, '1M': 5, '1Y': 5, Bought: 5 };

const OVER: Record<LineSpan, string> = { '1W': 'Over 1 week', '1M': 'Over 1 month', '1Y': 'Over 1 year', Bought: 'Since you bought' };
const START: Partial<Record<LineSpan, string>> = { '1W': 'The dashed line is the price a week ago.', '1M': 'The dashed line is the price a month ago.', Bought: 'The dashed line is the price you paid.' };

const tone = (value: number): HoldingTile['sinceTone'] => (Math.abs(value) < 0.05 ? 'flat' : value > 0 ? 'up' : 'down');
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** "Fri 18 Dec" without its weekday: a tile has room for the date alone. */
const shortDay = (day: string) => dayOfWeekWords(day).split(' ').slice(1).join(' ');

/**
 * The card's first sentence: the period, and the day its percents run to. Two markets can end a day apart, so
 * both days are given when the holdings do not share one. With no line at all there is no percent to date.
 */
function over(span: LineSpan, lines: HoldingLine[]): string {
  const ends = [...new Set(lines.map((line) => line.to))].sort();
  if (ends.length === 0) return `${OVER[span]}.`;
  const open = lines.filter((line) => line.lastDayOpen).length;
  if (ends.length === 1) return `${OVER[span]}, to ${dayOfWeekWords(ends[0]!)}${open === 0 ? '' : open === lines.length ? ' so far' : ', some still trading'}.`;
  // A day still trading has a price, not yet a close.
  const each = `each holding's last ${open > 0 ? 'price' : 'close'}`;
  const [first, last] = [shortDay(ends[0]!), shortDay(ends[ends.length - 1]!)];
  return `${OVER[span]}, ${ends.length === 2 ? `to ${first} or ${last}` : `to a day between ${first} and ${last}`}, ${each}.`;
}

/**
 * The line under a tile's price. A tile is about 15 letters wide on a small phone, so the words are short:
 * the move with its day (an older day is its date alone, "14 Dec"); a move or a price with no day says so in the same words; and with no move the price still gets its day.
 */
function dayLine(move: number | null, when: string | null, priced: { day: string; open: boolean } | null): string {
  // A percent with no day is a figure nobody can place, and both do not fit, so the tile says which is missing.
  if (move !== null) return moveWithDay(signedPct(move), when === null ? null : when.replace(/^on (\w{3})\w*$/, 'on $1').replace(/^on (?:\w+ )?(\d{1,2} \w{3})$/, '$1')).text;
  if (!priced) return DAY_NOT_KNOWN;
  return priced.open ? 'Price today' : `Price ${shortDay(priced.day)}`;
}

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
  /** When that move is from: "today", "on Thursday"; null when no day came with it. */
  whenOf: (holding: PortfolioHolding) => string | null;
  /** The session the holding's price is from, and whether it is still trading; null when no day was read. */
  pricedOn: (holding: PortfolioHolding) => { day: string; open: boolean } | null;
  companyOf: (symbol: string) => string | undefined;
  hrefOf?: (holding: PortfolioHolding) => string | undefined;
  /** Opens a holding in place, as a phone does. */
  onOpen?: (holding: PortfolioHolding) => void;
  /** What the page calls a holding, for the keyboard's way back to its tile. */
  keyOf?: (holding: PortfolioHolding) => string;
}

/** Why a holding has no line, in the few words a tile has room for: what stands beside its name, then under it. */
function noLine(reason: NotInLine, lots: PortfolioHolding[]): Pick<HoldingTile, 'since' | 'note'> {
  const since = lots.flatMap((lot) => (lot.purchaseDate ? [lot.purchaseDate.slice(0, 10)] : [])).sort()[0];
  return reason === 'new' && since ? { since: `Bought ${dayOfWeekWords(since)}`, note: 'Too recent for a line' } : { since: capital(WHY[reason]) };
}

/** What a line that is not the whole period's says under itself: the day it starts on, and that it is too short to draw. */
function under(line: HoldingLine, short: boolean): string | undefined {
  const from = line.late ? `${line.late === 'bought' ? 'Bought' : 'First price'} ${shortDay(line.from)}` : null;
  return from ? `${from}${short ? ', too short for a line' : ''}` : short ? 'Too short for a line' : undefined;
}

/** The card's two sentences and a tile for each name. */
export function tilesCard({ holdings, order, closes, span, slotOf, moveOf, whenOf, pricedOn, companyOf, hrefOf, onOpen, keyOf }: TilesInput): { words: string[]; tiles: HoldingTile[] } {
  const names = [...new Set([...order, ...uniqueNames(holdings)])].filter((name) => holdings.some((holding) => holding.symbol === name));
  let drawn = 0;
  let late = false;
  const measured: HoldingLine[] = [];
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
    const dayWords = priced ? dayLine(move, whenOf(first), pricedOn(priced)) : 'Move not read';
    if (line) measured.push(line);
    if (line && !short) drawn += 1;
    if (line?.late && !short) late = true;
    return {
      symbol,
      company: companyOf(symbol),
      // A line that starts inside the period says from when: its percent is not the whole period's.
      ...(line ? { since: signedPct(line.changePct), note: under(line, short) } : noLine(read?.leftOut[0]?.reason ?? 'closes', lots)),
      sinceTone: line ? tone(line.changePct) : 'flat',
      price: priced ? formatSharePrice(priced.currentPrice, currencyOf(priced)) : 'Not priced',
      // The day's name is cut to three letters so the move and its day stay on one line.
      day: dayWords,
      // Green or red only where the move itself is printed.
      dayTone: move === null || !dayWords.includes('%') ? 'flat' : tone(move),
      values: line && !short ? line.points : undefined,
      // The line's own first and last day, named under it (portfolio-sparks-v3.html): a reader could not tell whether a
      // line was this week. The day it really starts on, which is later for a share bought or first priced part way through.
      days: line && !short ? { from: line.from, to: line.to } : undefined,
      // Since bought, 0% is the price paid, which is seldom the first close.
      start: span === 'Bought' ? 0 : undefined,
      slot: slotOf(symbol),
      href: hrefOf?.(first),
      onOpen: onOpen ? () => onOpen(first) : undefined,
      openKey: keyOf?.(first),
    };
  });
  // Nothing is said of a dashed line that is not on the card.
  return { words: drawn > 0 ? [over(span, measured), (late ? undefined : START[span]) ?? 'The dashed line is where each line starts.'] : [over(span, measured)], tiles };
}
