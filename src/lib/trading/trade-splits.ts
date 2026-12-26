/**
 * Share splits on a pretend trade. The price paid and the number of shares are kept as they were on the day of the
 * buy; a later price is in the shares of its own day. Put side by side unchanged, 10 shares bought at US$100 and
 * sold at US$12 after a 10-for-1 split read as a loss of 88%, when they are 100 shares bought at US$10 and up 20%.
 *
 * The rule is the nightly 5, 20 and 60 day results' own (paper_idea_outcomes.py and call_outcomes.py): count every
 * split after the day the price paid is from, up to the day of the later price. The splits are the same record
 * (trade-splits-read.ts). Nothing here estimates a split, and nothing saved is ever rewritten.
 * Pure: safe in a page as well as on the server.
 */
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import type { Split } from '@/lib/holding-splits';
import { localDayIso } from '@/lib/local-day';
import { exchangeOf, isTradingDayOn, type Exchange } from '@/lib/market-calendar';
import { sessionDay, splitFactorSince } from '@/lib/saved-price-since';

/** The splits of one symbol. Null: they could not be read, which is never "there were none". */
export type SplitsOf = (symbol: string) => readonly Split[] | null;

export const exchangeDay = (at: Date, exchange: Exchange): string => localDayIso(at, exchange === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us);

export const plusDays = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The last day the exchange traded up to and including `day`. */
export function lastTradingDay(day: string, exchange: Exchange): string {
  let at = day;
  while (!isTradingDayOn(at, exchange)) at = plusDays(at, -1);
  return at;
}

/** The hour the exchange opens on its own clock, in minutes: 9:30am in New York, 10am in Sydney. */
const OPENS: Record<Exchange, number> = { US: 9 * 60 + 30, ASX: 10 * 60 };

function openingOf(day: string, exchange: Exchange): number {
  const guess = Date.parse(`${day}T00:00:00Z`) + OPENS[exchange] * 60_000;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: exchange === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(guess));
  const part = (type: string) => Number(parts.find((each) => each.type === type)?.value);
  // How far that exchange's clock is ahead of UTC on the day.
  const ahead = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute')) - guess;
  return guess - ahead;
}

/**
 * The moment the exchange last opened, in milliseconds. A split takes effect at an opening, so a list of splits read
 * before this one does not know that day's: a share that split 10 for 1 this morning would show a loss of 90%.
 */
export function lastOpening(now: Date, exchange: Exchange): number {
  const day = lastTradingDay(exchangeDay(now, exchange), exchange);
  const opened = openingOf(day, exchange);
  return opened <= now.getTime() ? opened : openingOf(lastTradingDay(plusDays(day, -1), exchange), exchange);
}

/**
 * The day results are counted from, by the same rule as the nightly job (paper_idea_outcomes.py): the day the price
 * paid is from. A buy before Monday's open is at Friday's close, so Monday is its first day. The day of the buy
 * stands when that was not kept or could not be right.
 */
export function countedFrom(priceDay: string | null | undefined, boughtOn: string): string {
  return priceDay && /^\d{4}-\d{2}-\d{2}$/.test(priceDay) && !Number.isNaN(Date.parse(priceDay)) && priceDay <= boughtOn ? priceDay : boughtOn;
}

/** How many shares one share of day `from` is on day `to`: 10 after a 10-for-1 split. Null when the splits could not be read. */
export function sharesBecame(symbol: string, from: string, to: string, splitsOf: SplitsOf): number | null {
  // No day in between, so no split can be either, and nothing has to be read to know it.
  if (from >= to) return 1;
  const splits = splitsOf(symbol);
  if (!splits) return null;
  const factor = splitFactorSince(splits, from, to);
  return factor > 0 && Number.isFinite(factor) ? factor : null;
}

/**
 * The same, up to a sale that is already saved. The day its price is from is not kept with it: it is the latest
 * session at the sale or, when the scan had not run since, the one before. A split that took effect between the two
 * could be on either side of that price, so the answer is then null and not a guess.
 */
export function sharesBecameBySale(symbol: string, from: string, soldAt: string, splitsOf: SplitsOf): number | null {
  const session = sessionDay(soldAt, symbol);
  if (!session) return null;
  const exchange = exchangeOf(symbol);
  const latest = lastTradingDay(session, exchange);
  const before = lastTradingDay(plusDays(latest, -1), exchange);
  const factor = sharesBecame(symbol, from, latest, splitsOf);
  return factor === sharesBecame(symbol, from, before, splitsOf) ? factor : null;
}

/** One saved buy of a share, as its row in paper_trades has it. */
export interface SavedBuy {
  symbol: string;
  quantity: number;
  entry_price?: number | null;
  entry_time?: string | null;
  /** The day the price paid is from, where it was kept. */
  price_day?: string | null;
}

/** The day a buy's price is from. Null when the row has no time on it, which no buy Lyra saves is without. */
export function buyDay(buy: SavedBuy): string | null {
  const at = buy.entry_time ? Date.parse(buy.entry_time) : Number.NaN;
  return Number.isFinite(at) ? countedFrom(buy.price_day, exchangeDay(new Date(at), exchangeOf(buy.symbol))) : null;
}

/** `sharesBecame` for a saved buy. A row with no day has no split to place, so it stands as it was saved. */
export function buyBecame(buy: SavedBuy, to: string, splitsOf: SplitsOf): number | null {
  const from = buyDay(buy);
  return from === null ? 1 : sharesBecame(buy.symbol, from, to, splitsOf);
}

/** `sharesBecameBySale` for a saved buy. */
export function soldBuyBecame(buy: SavedBuy, soldAt: string, splitsOf: SplitsOf): number | null {
  const from = buyDay(buy);
  return from === null ? 1 : sharesBecameBySale(buy.symbol, from, soldAt, splitsOf);
}

/** A number of shares as it can be shown: 0.1 + 0.2 is 0.3. */
const shares = (quantity: number) => Number(quantity.toFixed(6));

/**
 * A holding counted in the shares of its price's day, from the buys still open in it: more shares at a lower price,
 * and the same money paid. `factors` is what one share of each buy became. Null when that is not known for one of
 * them, or when the buys are on both sides of a split and do not add up to the holding.
 */
export function heldInLaterShares<Held extends { quantity: number; average_price: number }>(held: Held, buys: readonly SavedBuy[], factors: ReadonlyArray<number | null>): Held | null {
  if (factors.some((factor) => factor === null)) return null;
  const known = factors as number[];
  if (known.every((factor) => factor === known[0])) {
    const factor = known[0] ?? 1;
    return factor === 1 ? held : { ...held, quantity: shares(held.quantity * factor), average_price: held.average_price / factor };
  }
  // The saved average mixes prices from before and after the split, so it is worked out again from the buys.
  const saved = buys.reduce((sum, buy) => sum + Number(buy.quantity), 0);
  if (Math.abs(saved - held.quantity) > 1e-9) return null;
  const quantity = shares(buys.reduce((sum, buy, i) => sum + Number(buy.quantity) * known[i]!, 0));
  const paid = buys.reduce((sum, buy) => sum + Number(buy.quantity) * Number(buy.entry_price), 0);
  return quantity > 0 && Number.isFinite(paid) ? { ...held, quantity, average_price: paid / quantity } : null;
}
