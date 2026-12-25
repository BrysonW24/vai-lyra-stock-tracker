import { addDays, addMonths } from './goal';

/**
 * Whether a person's shares have been going backwards, for the goal card. Being behind the path is never
 * a colour; this is. A month's result is the change in price of the shares they held, each only while
 * they held it. Money added or taken out, dividends and currency moves are not part of it.
 *
 * The rule, as ruled on 24 Dec 2026:
 *  - A month went backwards when it lost more than 1% of its starting value.
 *  - Amber: the month to today and the month to a week ago both went backwards.
 *  - Red: each of the last three months went backwards.
 *  - Once amber, it stays until a month ends level or better, so it does not flick on and off.
 *  - A price or a buy date that cannot be read means no colour, and names the share.
 */

/** Shares bought together, or the part of them sold together. Prices are in the share's own currency. */
export interface HeldLot {
  symbol: string;
  currency: string;
  quantity: number;
  boughtPrice: number;
  /** Null: they did not say when. */
  boughtOn: string | null;
  soldOn?: string | null;
  soldPrice?: number | null;
  /** Sold off a holding that keeps one average price and its first purchase day (goal-lots.ts). */
  atAverage?: boolean;
}

export interface PriceBook {
  /** The last close at or before a day, allowing for splits, or null when there is none to trust. */
  priceOn(symbol: string, day: string): number | null;
  /** One rate a currency, into the person's own. The same rate is used for both ends of a month. */
  rate(currency: string): number | null;
}

/** What one share took off over the past month, in its own currency (below zero). */
export interface TakenOff {
  symbol: string;
  currency: string;
  change: number;
}

export type Backwards =
  | { state: 'neutral' }
  | { state: 'amber' | 'red'; changePct: number; reasons: TakenOff[] }
  | { state: 'unreadable'; symbol: string; missing: 'price' | 'buy date' | 'currency rate' };

/** A month that lost more than this share of its starting value went backwards. */
export const BACKWARDS_PCT = 1;
/** How far back to look for the day it turned amber. */
const LOOK_BACK_DAYS = 183;

interface MonthResult {
  start: number;
  change: number;
  bySymbol: Map<string, { currency: string; own: number; common: number }>;
}
type Unread = Extract<Backwards, { state: 'unreadable' }>;
const isUnread = (result: MonthResult | Unread): result is Unread => 'state' in result;

/** The result of the month ending on `end`. */
function monthTo(lots: readonly HeldLot[], book: PriceBook, end: string): MonthResult | Unread {
  const start = addMonths(end, -1)!;
  const result: MonthResult = { start: 0, change: 0, bySymbol: new Map() };
  for (const lot of lots) {
    const unread = (missing: Unread['missing']): Unread => ({ state: 'unreadable', symbol: lot.symbol, missing });
    if (lot.soldOn && lot.soldOn <= start) continue;
    if (!lot.boughtOn) return unread('buy date');
    if (lot.boughtOn > end) continue;
    // Bought during the month: it starts at what they paid, so a purchase cannot shrink the loss.
    const from = lot.boughtOn > start ? lot.boughtPrice : book.priceOn(lot.symbol, start);
    // Sold during the month: it counts up to the day it was sold, at the price it went for.
    const to = lot.soldOn && lot.soldOn <= end ? (lot.soldPrice ?? null) : book.priceOn(lot.symbol, end);
    if (from === null || to === null || !(from > 0) || !(to >= 0)) return unread('price');
    const rate = book.rate(lot.currency);
    if (rate === null || !(rate > 0)) return unread('currency rate');
    const own = (to - from) * lot.quantity;
    result.start += from * lot.quantity * rate;
    result.change += own * rate;
    const share = result.bySymbol.get(lot.symbol) ?? { currency: lot.currency, own: 0, common: 0 };
    share.own += own;
    share.common += own * rate;
    result.bySymbol.set(lot.symbol, share);
  }
  return result;
}

/** Half a cent: arithmetic on prices can leave a hair either side of level, and that is level. */
const HAIR = 0.005;
const isLevel = (month: MonthResult) => month.change > -HAIR;
const wentBackwards = (month: MonthResult) => month.change < -(month.start * BACKWARDS_PCT) / 100 - HAIR;

export function goingBackwards(lots: readonly HeldLot[], book: PriceBook, today: string): Backwards {
  const months = new Map<string, MonthResult | Unread>();
  const month = (end: string) => {
    const known = months.get(end) ?? monthTo(lots, book, end);
    months.set(end, known);
    return known;
  };

  const now = month(today);
  if (isUnread(now)) return now;
  if (isLevel(now)) return { state: 'neutral' };
  const coloured = (state: 'amber' | 'red'): Backwards => ({
    state,
    changePct: (now.change / now.start) * 100,
    // The one or two that took the most off, compared in one currency and shown in their own.
    reasons: [...now.bySymbol.entries()]
      .filter(([, share]) => share.common < -HAIR)
      .sort(([, a], [, b]) => a.common - b.common)
      .slice(0, 2)
      .map(([symbol, share]) => ({ symbol, currency: share.currency, change: Math.round(share.own * 100) / 100 })),
  });

  if (wentBackwards(now)) {
    const before = month(addMonths(today, -1)!);
    if (isUnread(before)) return before;
    if (wentBackwards(before)) {
      const first = month(addMonths(today, -2)!);
      if (isUnread(first)) return first;
      if (wentBackwards(first)) return coloured('red');
    }
  }

  // Back a day at a time to whichever came last: a day it turned amber, or a day that cleared it.
  for (let back = 0; back <= LOOK_BACK_DAYS; back += 1) {
    const day = month(addDays(today, -back)!);
    if (isUnread(day)) return day;
    if (isLevel(day)) return { state: 'neutral' };
    if (!wentBackwards(day)) continue;
    const weekBefore = month(addDays(today, -back - 7)!);
    if (isUnread(weekBefore)) return weekBefore;
    if (wentBackwards(weekBefore)) return coloured('amber');
  }
  return { state: 'neutral' };
}

/** What the colour means, in plain words, for one tap down. */
export const BACKWARDS_MEANING = {
  amber: [
    `Amber starts when your shares lose more than ${BACKWARDS_PCT}% in a month, and lost more than ${BACKWARDS_PCT}% in the month to a week before.`,
    'It stays, even when the loss gets smaller, until a month ends level or better.',
  ],
  red: [`Red means your shares lost more than ${BACKWARDS_PCT}% in each of the last three months.`, 'It turns amber once one of those months holds up, and goes when a month ends level or better.'],
  counted: 'Each share counts only while you held it, in its own currency, and dividends are left out.',
} as const;
