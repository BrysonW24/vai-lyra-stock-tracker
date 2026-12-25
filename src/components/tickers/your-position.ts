import { formatCurrency, formatNumber, formatSignedPercent, formatWholeCurrency } from '@/lib/format';
import { moveDayWords } from '@/lib/home-words';
import { holdingLines, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { currencyOf, gainNotes, hasCost, isPriced, NO_COST, totalsByCurrency, unpricedNote } from '@/lib/portfolio-totals';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';

/**
 * "Your position" on the stock page (mockups/ticker-v3.html, frame 1f): what the reader holds of this one
 * name. Drawn: "US$3,364", "40 shares", the line since bought, "+22% since bought", "Today +US$59.60".
 *
 * Every figure comes from the functions Portfolio itself uses (portfolio-totals, portfolio-lines), so this
 * card and the Portfolio screen cannot disagree. That was why the card it replaces printed no figure at all
 * (YourBookOnName: "an old count before its splits are read"). So where Portfolio holds a figure back, this
 * does too: a share count still being checked across a split prints no count, no value and no gain; one whose
 * splits could not be read keeps its value under a caution and has no gain and no day's money ("Share count
 * unclear", as an opened holding says on Portfolio); a holding saved with no cost has no gain; a price with no
 * day change has no "Today" row. A row with nothing to show is left out, and the reason is given in
 * Portfolio's own sentence.
 */

export type Tone = 'up' | 'down' | 'flat';

export interface YourPosition {
  /** "US$3,364": what the lots are worth, in whole dollars as Portfolio draws book money. Null when no lot has a price. */
  value: string | null;
  /** "40 shares", "1 share", "40 shares in 2 lots". Null while a share count is in doubt across a split. */
  shares: string | null;
  /** "+22%" with its tone, over the lots that have a cost saved. Null when there is no gain to draw. */
  sinceBought: { text: string; tone: Tone } | null;
  /** What stands where the gain cannot be drawn: "No cost saved", "Checking splits" or "Share count unclear". Null when it is drawn. */
  noGain: string | null;
  /**
   * The change since bought in percent, for the line beside the value: it starts at 0, which is what was paid,
   * then a point a day. So the line rises or falls as the figure beside it does. Null when it cannot be drawn.
   */
  line: (number | null)[] | null;
  /** "Today" or "On Friday", with "+US$59.60": the price card's own move times the shares held. */
  today: { label: string; text: string; tone: Tone } | null;
  /** Portfolio's own sentences for a figure that is missing or in doubt. */
  notes: string[];
}

/**
 * The page's year of daily prices as the closes the line is made from. The last day has no close yet while
 * the price card says the session is still open.
 */
export function closesOf(series: { points: { date: string; value: number }[] } | undefined, signal: Pick<SignalRow, 'priceFinal'>): ClosesBySymbol[string] {
  if (!series || series.points.length < 2) return undefined;
  return { dates: series.points.map((point) => point.date), closes: series.points.map((point) => point.value), lastDayFinished: signal.priceFinal !== false };
}

type Priced = Pick<SignalRow, 'symbol' | 'close' | 'priceChange1d' | 'sample' | 'priceDay' | 'priceFinal' | 'lastUpdated'>;

/** A US dollar amount never reads as the reader's own dollars: "US$3,364". Other currencies carry their own sign. */
const named = (text: string, currency: string) => (currency === 'USD' ? `US${text}` : text);
const toneOf = (value: number): Tone => (value > 0 ? 'up' : value < 0 ? 'down' : 'flat');
/** "+22%" from ten up, "+3.8%" under it, as the drawing writes a change. */
const percent = (value: number) => formatSignedPercent(value, Math.abs(value) >= 9.95 ? 0 : 1);
/** A share count in doubt: its splits are still being read, or cannot be told without a purchase date. */
const inDoubt = (holding: PortfolioHolding) => holding.splitCheck === 'pending' || Boolean(holding.splitUnclear);
/** Splits that could not be read, the one split doubt an account's holding carries: the count may be an old one. */
const unread = (holding: PortfolioHolding) => holding.splitCheck === 'failed';
/** The words an opened holding carries on Portfolio where its gain and its day's money would be (PortfolioView). */
const COUNT_UNCLEAR = 'Share count unclear';
const CHECKING = 'Checking splits';

/** What stands in the gain's place, in Portfolio's order: no cost saved, then a check still running, then a count in doubt. */
function noGainWordsFor(lots: readonly PortfolioHolding[]): string {
  if (!lots.some((lot) => hasCost(lot))) return NO_COST;
  if (lots.some((lot) => lot.splitCheck === 'pending')) return CHECKING;
  if (lots.some((lot) => unread(lot) || lot.splitUnclear)) return COUNT_UNCLEAR;
  return NO_COST;
}

function sharesWords(lots: readonly PortfolioHolding[]): string {
  const count = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const shown = formatNumber(count, Number.isInteger(count) ? 0 : 4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return `${shown} ${count === 1 ? 'share' : 'shares'}${lots.length > 1 ? ` in ${lots.length} lots` : ''}`;
}

/**
 * The reader's position in one name, or null when they hold none of it. `holdings` may be the whole book:
 * only this name's lots are read. `closes` is the name's daily closes when the page has them (the line
 * needs them); `signal` is the row the price card draws, for the day's move; `now` is the time the day's words
 * are read at, the present unless given.
 */
export function yourPosition(
  holdings: readonly PortfolioHolding[],
  symbol: string,
  options: { closes?: ClosesBySymbol[string]; signal?: Priced | null; now?: Date } = {},
): YourPosition | null {
  const upper = symbol.toUpperCase();
  const lots = holdings.filter((holding) => holding.symbol.toUpperCase() === upper && holding.retired !== true);
  if (lots.length === 0) return null;

  const doubt = lots.some(inDoubt);
  // The value stays under its caution, as on Portfolio; the gain and the day's money rest on the count, so they do not.
  const countUnsure = doubt || lots.some(unread);
  const totals = totalsByCurrency([...lots]);
  // One name is one currency. Lots saved in two are never added into one figure.
  const total = totals.length === 1 ? totals[0]! : null;
  const currency = total?.currency ?? currencyOf(lots[0]!);
  const value = total && !doubt ? named(formatWholeCurrency(total.value, currency), currency) : null;

  // One lot prints the percent Portfolio prints on its row; several lots, the gain over their cost.
  const costed = lots.filter((lot) => isPriced(lot) && hasCost(lot) && lot.splitCheck !== 'pending');
  const gainPct = countUnsure || !total || costed.length === 0
    ? null
    : costed.length === 1 && lots.length === 1
      ? costed[0]!.unrealisedPnlPercent
      : total.cost > 0 && Number.isFinite(total.pnl) ? (total.pnl / total.cost) * 100 : null;
  const sinceBought = gainPct !== null && Number.isFinite(gainPct) ? { text: percent(gainPct), tone: toneOf(gainPct) } : null;

  const drawn = sinceBought && options.closes ? holdingLines([...lots], { [lots[0]!.symbol]: options.closes }, null, 'Bought') : null;
  const points = drawn?.lines[0]?.points ?? null;
  // The points are measured from what was paid, and the first close is rarely that price. The line starts at 0,
  // what was paid, so its colour and its dashed level say what the figure says. The last close can sit on the
  // other side of the price paid from the live price; a line that would contradict the figure is not drawn.
  const ends = points?.filter((point): point is number => point !== null).at(-1);
  const agrees = ends !== undefined && gainPct !== null && (ends === 0 || gainPct === 0 || Math.sign(ends) === Math.sign(gainPct));
  const line = points && agrees ? [0, ...points] : null;

  const signal = options.signal;
  const pct = signal?.priceChange1d;
  let today: YourPosition['today'] = null;
  if (signal && !countUnsure && signal.sample !== true && typeof pct === 'number' && Number.isFinite(pct) && pct > -100 && Number.isFinite(signal.close)) {
    // The same move the price card prints, taken back to the previous close, times the shares held.
    const perShare = signal.close - signal.close / (1 + pct / 100);
    const money = perShare * lots.reduce((sum, lot) => sum + lot.quantity, 0);
    const words = moveDayWords([{ ...signal, sample: false }], options.now);
    today = {
      label: words.charAt(0).toUpperCase() + words.slice(1),
      text: `${money < 0 ? '-' : '+'}${named(formatCurrency(Math.abs(money), currency), currency)}`,
      tone: toneOf(pct),
    };
  }

  // unpricedNote already carries the sentence for a share count that cannot be told across a split.
  const notes = [unpricedNote([...lots]), gainNotes([...lots])].filter((note): note is string => Boolean(note));
  return {
    value,
    shares: doubt ? null : sharesWords(lots),
    sinceBought,
    noGain: sinceBought ? null : noGainWordsFor(lots),
    line,
    today,
    notes: [...new Set(notes)],
  };
}
