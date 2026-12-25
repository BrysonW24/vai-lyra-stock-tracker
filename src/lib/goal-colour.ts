import { addDays, addMonths } from '@/lib/goal';
import { BACKWARDS_MEANING, BACKWARDS_PCT, goingBackwards, type Backwards, type HeldLot, type PriceBook } from '@/lib/goal-backwards';
import { datedByPurchase, tellableBuys, type LoggedBuy } from '@/lib/goal-lots';
import { wholeMoneyNamed } from '@/lib/money-named';
import { currencyOf } from '@/lib/portfolio-totals';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * The colour in the goal card (goal-monthly-v3.html, frames 7 to 9): amber after more than a month of the reader's
 * shares going backwards, red after three months of it, with the one or two shares that took the most off. The rule
 * is goal-backwards.ts; this file gives it the shares held today and their past closes, and says the result.
 * Being behind the path is never a colour.
 *
 * What is counted: the shares held today, each from the day it was bought, and the shares sold in the past months,
 * each up to the day it was sold and at the price it went for (`colourSales`). So a share that fell and was sold
 * still counts for the months it fell in, and the colour does not go because it was sold. The sales are the ones
 * main's own rule counts (`everySale`), read in goal-colour-read.ts. A sale in that time that cannot be counted
 * means no colour at all, and the share is named. A holding taken off by hand leaves no sale to read.
 * A sale recorded in Ask comes off the holding's average, so that share's later purchases are told apart (goal-lots.ts).
 * A share Lyra no longer covers has no price to read and is left out.
 */

/** How far back a sale can still change the colour. The rule looks back half a year, a week and a month: 221 days at most. */
export const SALES_WINDOW_DAYS = 240;
/** Sales on or before this day cannot change today's colour. */
export const salesSince = (today: string): string => addDays(today, -SALES_WINDOW_DAYS) ?? today;

export type ColourSales = { lots: HeldLot[] } | { /** The share whose sale could not be counted. */ unread: string };

/** The sold shares for the rule, in today's shares, or the first share whose sale in that time cannot be counted. */
export function colourSales(sold: Pick<SoldShares, 'parcels' | 'leftOut'>, today: string, /** Only sales after this day. */ since = salesSince(today)): ColourSales {
  // A sale with no day could be in that time: it is not known to be outside it.
  const missed = sold.leftOut.find((sale) => sale.soldOn === null || sale.soldOn > since);
  if (missed) return { unread: missed.symbol };
  const lots: HeldLot[] = [];
  for (const parcel of sold.parcels) {
    if (parcel.soldOn <= since) continue;
    const shares = parcel.sharesToday;
    if (!(shares > 0) || !(parcel.cost > 0) || !(parcel.worth >= 0)) return { unread: parcel.symbol };
    lots.push({
      symbol: parcel.symbol, currency: parcel.currency, quantity: shares, boughtPrice: parcel.cost / shares, boughtOn: parcel.boughtOn, soldOn: parcel.soldOn, soldPrice: parcel.worth / shares,
      // Split since: its purchases were logged in the old shares, so they are not told apart.
      ...(parcel.atAverage && shares === parcel.shares ? { atAverage: true } : {}),
    });
  }
  return { lots };
}

/** Daily closes for one share, oldest first, splits already taken out by the source. */
export interface CloseSeries {
  dates: string[];
  closes: number[];
  /** False while the last day is still trading, so its figure is not yet a close. */
  lastDayFinished?: boolean;
}

/** A close this many days before the day asked for is too old to stand for it: a long weekend is four. */
const STALE_DAYS = 7;
const daysApart = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The last close at or before a day, or null when there is none within a week of it. */
export function closeOn(series: CloseSeries | null | undefined, day: string): number | null {
  if (!series) return null;
  let low = 0;
  let high = series.dates.length - 1;
  let at = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (series.dates[mid]! <= day) {
      at = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  if (at < 0 || daysApart(series.dates[at]!, day) > STALE_DAYS) return null;
  const close = series.closes[at];
  return typeof close === 'number' && Number.isFinite(close) && close > 0 ? close : null;
}

export const priceBook = (closes: Record<string, CloseSeries | null | undefined>, rate: (currency: string) => number | null): PriceBook => ({
  priceOn: (symbol, day) => closeOn(closes[symbol], day),
  rate,
});

/** A holding that goes into the colour: held, and still covered. */
const counted = (holding: PortfolioHolding) => holding.quantity > 0 && !holding.retired;
/** The shares whose closes the colour needs. */
export const colourSymbols = (holdings: PortfolioHolding[]): string[] => [...new Set(holdings.filter(counted).map((holding) => holding.symbol))];

/** The shares held today as the rule reads them. What was paid is the average price for one share. */
export const heldLots = (holdings: PortfolioHolding[]): HeldLot[] =>
  holdings.filter(counted).map((holding) => ({
    symbol: holding.symbol,
    currency: currencyOf(holding),
    quantity: holding.quantity,
    boughtPrice: holding.averagePrice,
    boughtOn: holding.purchaseDate ? holding.purchaseDate.slice(0, 10) : null,
  }));

/** `withSold`: a share sold in the months the figure covers is counted in it, so the card must not say it is only the shares held today. */
export type GoalColour = (Backwards & { withSold?: boolean }) | { state: 'unreadable'; symbol: string; missing: 'split' | 'cost' | 'sale' };

/**
 * The day the figure starts from: a sale after it is in the figure. Amber speaks of the past month. Red speaks of
 * the past three, stepped back as the rule steps: two months, then one more, each ending on a month's last day
 * where the month is shorter. So on 30 April it reaches 28 January, not 30 January.
 */
export function figureSince(state: 'amber' | 'red', today: string): string {
  if (state === 'amber') return addMonths(today, -1) ?? today;
  return addMonths(addMonths(today, -2) ?? today, -1) ?? today;
}

/** The colour for a book today. A share whose split could not be read has no count to trust, so there is no colour and it is named. */
export function goalColour(holdings: PortfolioHolding[], closes: Record<string, CloseSeries | null | undefined>, rate: (currency: string) => number | null, today: string, /** Shares sold in the past months (`colourSales`). */ sold: readonly HeldLot[] = [], /** Purchases logged in that time, of the shares sold at an average. */ buys: readonly LoggedBuy[] = []): GoalColour {
  const unclear = holdings.find((holding) => counted(holding) && (holding.splitUnclear || holding.splitCheck));
  if (unclear) return { state: 'unreadable', symbol: unclear.symbol, missing: 'split' };
  const lots = datedByPurchase([...heldLots(holdings), ...sold], tellableBuys(buys, holdings), salesSince(today));
  if (lots.length === 0) return { state: 'neutral' };
  const result = goingBackwards(lots, priceBook(closes, rate), today);
  // A share bought during a month starts it at what was paid. With none saved, that is what is missing, not a price Lyra failed to read.
  if (result.state === 'unreadable' && result.missing === 'price' && holdings.some((holding) => counted(holding) && holding.symbol === result.symbol && !(holding.averagePrice > 0))) {
    return { state: 'unreadable', symbol: result.symbol, missing: 'cost' };
  }
  if (result.state === 'amber' || result.state === 'red') {
    const since = figureSince(result.state, today);
    if (sold.some((lot) => typeof lot.soldOn === 'string' && lot.soldOn > since)) return { ...result, withSold: true };
  }
  return result;
}

/** What the card draws: a note, and what one tap opens. */
export interface ColourNote {
  /** The kit's notice kinds: amber, red, or a plain note when Lyra cannot tell. */
  kind: 'caution' | 'trouble' | 'info';
  headline: string;
  lines: string[];
  /** "What amber means", and the lines it opens, in main's own words. */
  meaning?: { label: string; lines: string[] };
  /** Where what is missing can be put right. */
  link?: { label: string; href: string };
}

/** One tap down: what is counted of the shares the reader sold. */
export const SOLD_COUNTED = ['Shares sold in these months count up to the day they were sold, where Lyra has the sale saved.', 'A sale Lyra could not match to a purchase is left out, and so is a share taken off your holdings by hand.'] as const;

const MISSING = {
  'buy date': 'has no buy date.',
  price: 'has no price Lyra could read.',
  'currency rate': 'is in a currency Lyra has no rate for today.',
  split: 'has a share split Lyra could not read.',
  cost: 'has no price paid saved.',
  sale: 'was sold in the past months, and Lyra cannot count that sale.',
} as const;

/** Null when the shares are not going backwards: no colour is drawn. */
export function colourNote(colour: GoalColour): ColourNote | null {
  if (colour.state === 'neutral') return null;
  if (colour.state === 'unreadable') {
    return {
      kind: 'info',
      headline: 'Lyra cannot tell if your shares went backwards',
      lines: [`${colour.symbol} ${MISSING[colour.missing]}`],
      ...(colour.missing === 'buy date' ? { link: { label: 'Add the date', href: '/holdings' } } : colour.missing === 'cost' ? { link: { label: 'Add the price', href: '/holdings' } } : {}),
    };
  }
  const red = colour.state === 'red';
  // Whose fall it is, in the same sentence, and true of the figure beside it.
  const whose = colour.withSold ? 'Your shares, with what you sold,' : 'The shares you hold today';
  const fell = Math.abs(colour.changePct).toFixed(1);
  return {
    kind: red ? 'trouble' : 'caution',
    headline: `${whose} have fallen ${fell === '0.0' ? 'less than 0.1' : fell}% in a month`,
    lines: [
      ...(red ? [`${whose} fell more than ${BACKWARDS_PCT}% for the third month in a row.`] : []),
      // A share that took off less than one whole unit of its currency would read as taking off nothing.
      ...colour.reasons.filter((reason) => Math.abs(reason.change) >= 0.5).map((reason) => `${reason.symbol} took off ${wholeMoneyNamed(Math.abs(reason.change), reason.currency)}.`),
    ],
    meaning: { label: red ? 'What red means' : 'What amber means', lines: [...BACKWARDS_MEANING[red ? 'red' : 'amber'], BACKWARDS_MEANING.counted, ...SOLD_COUNTED] },
  };
}
