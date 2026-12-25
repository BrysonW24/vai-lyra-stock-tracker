/**
 * "Did it pay?": one pretend trade's share and the index fund kept with it, day by day from the price paid.
 *
 * The closes are the ones Portfolio's lines already read (daily-closes.ts), so nothing new is asked for and nothing is
 * stored. Each day is measured as the nightly job measures it (paper_idea_outcomes.py): from the price kept at the
 * buy, with any share split since taken out, so a line agrees with the 5, 20 and 60 day results beside it.
 *
 * A price nobody could read is never nought and never guessed: the whole line is 'no_price', with why.
 */
import { tradingCurrency } from '@/lib/fx';
import type { Split } from '@/lib/holding-splits';
import { readActions } from '@/lib/market/corporate-actions';
import { readDailyCloses, type ClosesRange, type DailyCloses } from '@/lib/market/daily-closes';
import { isRetired } from '@/lib/retired-symbols';
import { splitFactorSince } from '@/lib/saved-price-since';
import type { IdeaRow, PretendTrade } from './pretend-trades';

export interface PricePoint {
  /** The exchange's own day. */
  on: string;
  /** In today's shares, so a split does not read as a fall. */
  price: number;
  /** Percent from the first point: 4.2 is up 4.2%. */
  pct: number;
}

export type PriceLine =
  | {
      state: 'ready';
      symbol: string;
      source: 'Yahoo Finance';
      /** The price measured from, and the day it is from. The first of `points`. */
      from: { on: string; price: number };
      /** Oldest first, to the latest day there is, also after a sale: the page cuts it at the day sold. */
      points: PricePoint[];
      /** The day of the last point. */
      to: string;
      /** False when the last point is a price from a session still open, and not yet that day's close. */
      lastDayFinished: boolean;
    }
  | {
      state: 'no_price';
      symbol: string | null;
      /** 'no_start': no price was kept at the buy. 'no_fund': Lyra has no index fund for this currency. 'not_read': the source gave no closes that reach back to the buy. */
      why: 'no_start' | 'no_fund' | 'not_read';
    };

/** What the page is given. A visitor has no pretend trades, and somebody else's trade is simply not found. */
export type DidItPayReply =
  | { state: 'signed_out' }
  | { state: 'not_found' }
  | { state: 'failed' }
  | { state: 'ready'; trade: PretendTrade; share: PriceLine; index: PriceLine };

/** A line from the price kept at the buy. Pure. `splits` null: not known, and a fall that may be a split is not shown. */
export function priceLine(symbol: string, from: { on: string; price: number }, closes: DailyCloses | null, splits: readonly Split[] | null): PriceLine {
  const notRead: PriceLine = { state: 'no_price', symbol, why: 'not_read' };
  const last = closes?.dates.at(-1);
  // A history that starts after the buy would leave out its first days without saying so.
  if (!closes || !splits || !last || closes.dates[0]! > from.on) return notRead;
  const factor = splitFactorSince(splits, from.on, last);
  const base = from.price / factor;
  if (!(base > 0) || !Number.isFinite(base)) return notRead;

  const after = new Map<string, number>();
  closes.dates.forEach((day, place) => {
    const close = closes.closes[place];
    if (day > from.on && close !== undefined && close > 0) after.set(day, close);
  });
  const points: PricePoint[] = [
    { on: from.on, price: base, pct: 0 },
    ...[...after].map(([on, price]) => ({ on, price, pct: Number(((price / base - 1) * 100).toFixed(4)) })),
  ];
  return {
    state: 'ready',
    symbol,
    source: 'Yahoo Finance',
    from: { on: from.on, price: base },
    points,
    to: points.at(-1)!.on,
    lastDayFinished: points.length === 1 || closes.lastDayFinished,
  };
}

/** A year of closes is what the app reads most and so has to hand. Five years only for a buy a year does not reach. */
const YEAR_REACHES_DAYS = 360;
export function rangeFor(from: string, now: Date): ClosesRange {
  return now.getTime() - Date.parse(`${from}T00:00:00Z`) > YEAR_REACHES_DAYS * 86_400_000 ? '5y' : '1y';
}

async function readLine(symbol: string, on: string, price: number, now: Date): Promise<PriceLine> {
  // A retired ticker can now be another company, so its closes are never asked for.
  if (await isRetired(symbol)) return { state: 'no_price', symbol, why: 'not_read' };
  const [closes, actions] = await Promise.all([
    readDailyCloses(symbol, rangeFor(on, now)),
    readActions(symbol, now.getTime()).catch(() => null),
  ]);
  return priceLine(symbol, { on, price }, closes, actions && actions.splitsKnown !== false ? actions.splits : null);
}

const positive = (value: number | null): number | null => {
  const read = value === null ? Number.NaN : Number(value);
  return Number.isFinite(read) && read > 0 ? read : null;
};

/** Both lines for one trade. Each is read apart, so one that cannot be read never takes the other with it. */
export async function readDidItPay(row: IdeaRow, trade: PretendTrade, now: Date): Promise<{ share: PriceLine; index: PriceLine }> {
  const indexStart = positive(row.index_entry_price);
  const share = trade.boughtPrice === null ? null : readLine(trade.symbol, trade.countedFrom, trade.boughtPrice, now);
  const index = trade.indexSymbol && indexStart !== null ? readLine(trade.indexSymbol, trade.countedFrom, indexStart, now) : null;
  return {
    share: (await share) ?? { state: 'no_price', symbol: trade.symbol, why: 'no_start' },
    index: (await index) ?? { state: 'no_price', symbol: trade.indexSymbol, why: tradingCurrency(trade.symbol) === null ? 'no_fund' : 'no_start' },
  };
}
