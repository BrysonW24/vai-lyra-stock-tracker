/**
 * The prices behind "Did it pay?": one pretend trade's share and the index fund kept with it, day by day from the
 * price paid. Server only: a page takes the types from here and draws with `drawnLines` (did-it-pay.ts).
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
import type { PretendTrade } from './pretend-trades';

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
      /**
       * Oldest first, to the latest day there is, also after a sale. A trading day the source gave no close for is not
       * in the list, so place each point by its day and leave a break where one is missing.
       */
      points: PricePoint[];
      /** The day of the last point. */
      to: string;
      /** False when the last point is a price from a session still open, and not yet that day's close. */
      lastDayFinished: boolean;
    }
  | {
      state: 'no_price';
      symbol: string | null;
      /**
       * 'no_start': no price was kept at the buy. 'no_fund': Lyra has no index fund for this currency. 'not_read': the
       * source gave no closes that reach back to the buy. 'no_match': its close on the day of the buy is nowhere near
       * the price paid, or a later one disagrees with the result Lyra kept for that day, as when it has restated its
       * closes for a split its list of splits does not have yet.
       */
      why: 'no_start' | 'no_fund' | 'not_read' | 'no_match';
    };

export interface TradePrices {
  share: PriceLine;
  index: PriceLine;
}

/** What the page is given. A visitor has no pretend trades, and somebody else's trade is simply not found. */
export type TradePricesReply = { state: 'signed_out' | 'not_found' | 'failed' } | ({ state: 'ready' } & TradePrices);

/** A close on the day of the buy outside these is not one day's trading against the price paid. */
const SAME_SHARE = { low: 0.7, high: 1.4 };

/** A line from the price kept at the buy. Pure. `splits` null: not known, and a fall that may be a split is not shown. */
export function priceLine(symbol: string, from: { on: string; price: number }, closes: DailyCloses | null, splits: readonly Split[] | null): PriceLine {
  const notRead: PriceLine = { state: 'no_price', symbol, why: 'not_read' };
  const last = closes?.dates.at(-1);
  // A history that starts after the buy would leave out its first days without saying so.
  if (!closes || !splits || !last || closes.dates[0]! > from.on) return notRead;
  const factor = splitFactorSince(splits, from.on, last);
  const base = from.price / factor;
  if (!(base > 0) || !Number.isFinite(base)) return notRead;
  const thatDay = closes.closes[closes.dates.lastIndexOf(from.on)];
  if (thatDay !== undefined && (thatDay / base < SAME_SHARE.low || thatDay / base > SAME_SHARE.high)) return { state: 'no_price', symbol, why: 'no_match' };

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

/** A result Lyra kept: the day it was checked at the close, and the change from the price paid, in percent. */
export type KeptResult = { on: string; pct: number };

/** The source corrects a close by a hair now and then. The smallest split anyone makes moves a price by more than this. */
const SAME_RESULT = 0.02;

/**
 * The line, unless it disagrees with a kept result. The nightly job measures each one from the same day, the same
 * price and the same day's close, so the two are the same sum. This is what stops a small split, such as 5-for-4,
 * which a hard day's trading could pass for on the day of the buy. A checked day the line has no close for says nothing.
 */
export function unlessItDisagrees(line: PriceLine, kept: readonly KeptResult[]): PriceLine {
  if (line.state !== 'ready') return line;
  const agrees = kept.every(({ on, pct }) => {
    const point = line.points.find((each) => each.on === on);
    return !point || Math.abs((100 + point.pct) / (100 + pct) - 1) <= SAME_RESULT;
  });
  return agrees ? line : { state: 'no_price', symbol: line.symbol, why: 'no_match' };
}

/** A year of closes is what the app reads most and so has to hand. Five years only for a buy a year does not reach. */
const YEAR_REACHES_DAYS = 360;
export function rangeFor(from: string, now: Date): ClosesRange {
  return now.getTime() - Date.parse(`${from}T00:00:00Z`) > YEAR_REACHES_DAYS * 86_400_000 ? '5y' : '1y';
}

async function readLine(symbol: string, on: string, price: number, kept: readonly KeptResult[], now: Date): Promise<PriceLine> {
  // A retired ticker can now be another company, so its closes are never asked for.
  if (await isRetired(symbol)) return { state: 'no_price', symbol, why: 'not_read' };
  const [closes, actions] = await Promise.all([
    readDailyCloses(symbol, rangeFor(on, now)),
    readActions(symbol, now.getTime()).catch(() => null),
  ]);
  return unlessItDisagrees(priceLine(symbol, { on, price }, closes, actions && actions.splitsKnown !== false ? actions.splits : null), kept);
}

/** Both lines for one trade. Each is read apart, so one that cannot be read never takes the other with it. */
export async function readTradePrices(trade: PretendTrade, fundPaid: number | null, now: Date): Promise<TradePrices> {
  const kept = (which: 'pct' | 'indexPct'): KeptResult[] =>
    trade.steps.flatMap(({ dueOn, move }) => {
      const pct = move?.[which] ?? null;
      return dueOn !== null && pct !== null ? [{ on: dueOn, pct }] : [];
    });
  const share = trade.boughtPrice === null ? null : readLine(trade.symbol, trade.countedFrom, trade.boughtPrice, kept('pct'), now);
  const index = trade.indexSymbol && fundPaid !== null ? readLine(trade.indexSymbol, trade.countedFrom, fundPaid, kept('indexPct'), now) : null;
  return {
    share: (await share) ?? { state: 'no_price', symbol: trade.symbol, why: 'no_start' },
    index: (await index) ?? { state: 'no_price', symbol: trade.indexSymbol, why: tradingCurrency(trade.symbol) === null ? 'no_fund' : 'no_start' },
  };
}
