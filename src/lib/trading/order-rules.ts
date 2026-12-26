/**
 * When a waiting order in the practice account fills, and at what price: a limit, a stop or a stop-limit, all with
 * pretend money. Drawn in practice-account-orders-v3.html.
 *
 * Worked out from finished days' open, high and low (day-bars.ts), so the answer is the same whenever it is asked for.
 * A fill is never at a price the day did not reach, and a day that could not be read stops the count: a later day
 * cannot say whether the order had already filled.
 * Pure: no network, nothing saved, and the clock is passed in.
 */
import { PAPER_SLIPPAGE_RATE } from '@/lib/edge/costs';
import { exchangeOf, isTradingDayOn } from '@/lib/market-calendar';
import type { DayBar } from '@/lib/market/day-bars';
import { sessionDay } from '@/lib/saved-price-since';
import { exchangeDay, plusDays } from './trade-splits';

/** Prices as the person typed them. Named as paper_orders names them. A stop only sells: no other one is drawn. */
export type OrderRule =
  | { type: 'limit'; side: 'buy' | 'sell'; limit: number }
  | { type: 'stop'; side: 'sell'; stop: number }
  | { type: 'stop_limit'; side: 'sell'; stop: number; limit: number };

export type WaitingOrder = OrderRule & {
  symbol: string;
  /** When it was placed, as an instant. */
  placedAt: string;
};

/** How long an order waits, in days on the calendar (ruled 26 Dec 2026). It then ends, and the cash set aside comes back. */
export const ORDER_WAITS_DAYS = 90;

/** The days an order covers, on its exchange's calendar. Known as it is placed, so its screen can say when it ends. */
export interface OrderDays {
  placedOn: string;
  /**
   * The first trading day that can fill it: the day it was placed when that was before the exchange opened, so every
   * price of the day comes after it, and otherwise the next one (ruled 26 Dec 2026).
   */
  firstDay: string;
  /** The last day that can fill it. */
  endsOn: string;
}

export interface OrderFill {
  on: string;
  /** What filled it: the day opened there or past it, or reached the stop or the limit later in the day. */
  at: 'open' | 'stop' | 'limit';
  /** The day's own price that filled it, before the usual 0.1%. */
  dayPrice: number;
  /** What the trade is saved at. Both prices are in the shares the days are counted in, which are today's. */
  price: number;
}

export type OrderAnswer = { days: OrderDays } & (
  | { state: 'filled'; fill: OrderFill }
  /** `checkedTo` is the last day looked at, null when none has finished yet. `stopReachedOn` is a stop-limit's, once it waits for its limit. */
  | { state: 'waiting'; checkedTo: string | null; stopReachedOn: string | null }
  /** Not known. 'splits': the share's splits. A day: that day's prices, and nothing after it was looked at. */
  | { state: 'unread'; what: 'splits' | { day: string } }
  /** Its 90 days are over. `unreadDay` is a day that could not be read, so Lyra cannot say it would not have filled. */
  | { state: 'ended'; unreadDay: string | null }
);

export interface DaysRead {
  /** Oldest first, as `readDayBars` gives them for a year. Empty when the source has none for this name. */
  days: ReadonlyArray<Pick<DayBar, 'date' | 'range'>>;
  /** False while the last day is still trading. It is then not looked at. */
  lastDayFinished: boolean;
}

type Range = NonNullable<DayBar['range']>;

export function orderDays(symbol: string, placedAt: string): OrderDays {
  const exchange = exchangeOf(symbol);
  const placedOn = exchangeDay(new Date(placedAt), exchange);
  // The last session that had opened by then: the day before, for an order placed before the open.
  let firstDay = plusDays(sessionDay(placedAt, symbol) ?? placedOn, 1);
  while (!isTradingDayOn(firstDay, exchange)) firstDay = plusDays(firstDay, 1);
  return { placedOn, firstDay, endsOn: plusDays(placedOn, ORDER_WAITS_DAYS) };
}

/** What filled a limit that day, or null when no price reached it. */
function limitOn(side: 'buy' | 'sell', limit: number, day: Range): Pick<OrderFill, 'at' | 'dayPrice'> | null {
  const better = side === 'buy' ? day.open <= limit : day.open >= limit;
  if (better) return { at: 'open', dayPrice: day.open };
  const reached = side === 'buy' ? day.low <= limit : day.high >= limit;
  return reached ? { at: 'limit', dayPrice: limit } : null;
}

function stopOn(stop: number, day: Range): Pick<OrderFill, 'at' | 'dayPrice'> | null {
  if (day.open <= stop) return { at: 'open', dayPrice: day.open };
  return day.low <= stop ? { at: 'stop', dayPrice: stop } : null;
}

/** Cents, or a hundredth of a cent for a share under a dollar, where a cent is a large part of the price. */
const rounded = (price: number) => Number(price.toFixed(price < 1 ? 4 : 2));

/**
 * The usual 0.1% against the person, but never past their limit, nor past the lowest or highest price of the day.
 * Rounding never hands it back: 0.1% is under half a cent below US$5, so a buy at 1.0033 would round to 1.00.
 */
function withCost(side: 'buy' | 'sell', dayPrice: number, day: Range, limit: number | null): number {
  if (side === 'buy') return Math.min(Math.max(rounded(dayPrice * (1 + PAPER_SLIPPAGE_RATE)), dayPrice), day.high, limit ?? Infinity);
  return Math.max(Math.min(rounded(dayPrice * (1 - PAPER_SLIPPAGE_RATE)), dayPrice), day.low, limit ?? 0);
}

/** The order with its prices in today's shares, as the daily prices are: US$180 is US$18 after a 10-for-1 split. */
function restated(order: OrderRule, factor: number): OrderRule {
  if (order.type === 'limit') return { ...order, limit: order.limit / factor };
  if (order.type === 'stop') return { ...order, stop: order.stop / factor };
  return { ...order, stop: order.stop / factor, limit: order.limit / factor };
}

const isPrice = (value: number) => Number.isFinite(value) && value > 0;

/** Refused here as well as on the ticket: a limit above its stop would sell at a price the day may never have reached. */
function check(order: WaitingOrder): void {
  const prices = [...('limit' in order ? [order.limit] : []), ...('stop' in order ? [order.stop] : [])];
  if (!prices.every(isPrice)) throw new Error('An order needs a price above nought');
  if (order.type === 'stop_limit' && order.limit > order.stop) throw new Error('A stop-limit needs its limit at its stop or below it');
  if (Number.isNaN(Date.parse(order.placedAt))) throw new Error('An order needs the time it was placed');
}

/**
 * What became of one order by `now`. Throws for an order no ticket can place, so one bad row is caught on its own.
 * `shareBecame` is how many shares one share of the ticket's price is today (`sharesBecame` in trade-splits.ts, from
 * the day that price is from), or null when the splits could not be read. It is asked for so it cannot be forgotten.
 */
export function workOutOrder(placed: WaitingOrder, read: DaysRead, shareBecame: number | null, now: Date): OrderAnswer {
  check(placed);
  const exchange = exchangeOf(placed.symbol);
  const days = orderDays(placed.symbol, placed.placedAt);
  if (shareBecame === null || !isPrice(shareBecame)) return { days, state: 'unread', what: 'splits' };

  const order = restated(placed, shareBecame);
  const finished = read.lastDayFinished ? read.days : read.days.slice(0, -1);
  const ranges = new Map(finished.map((day) => [day.date, day.range]));
  const today = exchangeDay(now, exchange);
  const ended = today > days.endsOn;
  let checkedTo: string | null = null;
  let stopReachedOn: string | null = null;

  for (let on = days.firstDay; on <= days.endsOn && on <= today; on = plusDays(on, 1)) {
    const day = ranges.get(on);
    if (day === undefined) {
      // Today's prices are not due until it has closed. A day the exchange was shut has none.
      if (on === today || !isTradingDayOn(on, exchange)) continue;
    }
    if (!day) return ended ? { days, state: 'ended', unreadDay: on } : { days, state: 'unread', what: { day: on } };

    let hit: Pick<OrderFill, 'at' | 'dayPrice'> | null;
    if (order.type === 'limit') hit = limitOn(order.side, order.limit, day);
    else if (order.type === 'stop') hit = stopOn(order.stop, day);
    else if (stopReachedOn !== null) hit = limitOn('sell', order.limit, day);
    else {
      hit = stopOn(order.stop, day);
      if (hit && hit.dayPrice < order.limit) {
        // It opened past both. It is a plain sell limit from here, this same day included.
        stopReachedOn = on;
        hit = limitOn('sell', order.limit, day);
      }
    }
    if (hit) {
      const limit = 'limit' in order ? order.limit : null;
      return { days, state: 'filled', fill: { on, ...hit, price: withCost(order.side, hit.dayPrice, day, limit) } };
    }
    checkedTo = on;
  }
  return ended ? { days, state: 'ended', unreadDay: null } : { days, state: 'waiting', checkedTo, stopReachedOn };
}
