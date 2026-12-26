/**
 * A person's own pretend trades, for Track Record: each idea they have kept, and how the name moved
 * against an index fund over the same days (paper_trade_ideas, migration 134).
 *
 * One person's rows only, so this is never part of the track record's public reply, which is cached and
 * the same for everyone. It counts ideas and gives no rate and no average: a handful of trades that one
 * person chose says nothing about how often anything works.
 *
 * A price nobody could read is null and stays null. It is never nought, and it never counts as ahead or behind.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { ASX_MARKET_CALENDAR_END, US_MARKET_CALENDAR_END, exchangeOf, isTradingDayOn, tradingDaysBetween, type Exchange } from '@/lib/market-calendar';
import { sessionDay } from '@/lib/saved-price-since';
import { fetchAllRows } from '@/lib/supabase/paging';
import { countedFrom, exchangeDay, lastTradingDay, plusDays, sharesBecameBySale, type SplitsOf } from './trade-splits';
import type { ReadSplits } from './trade-splits-read';

/** Trading days after the buy at which a result is read, as the table has them. */
export const RESULT_DAYS = [5, 20, 60] as const;
export type ResultDays = (typeof RESULT_DAYS)[number];

const COLUMNS =
  'paper_trade_id, symbol, bought_at, reason, currency, entry_price, stop_price, target_price, index_symbol, index_entry_price, index_exit_price, ' +
  'stop_reached_on, target_reached_on, levels_checked_to, return_5d, return_20d, return_60d, index_return_5d, index_return_20d, index_return_60d, ' +
  'paper_trades(quantity, entry_price, price_day:signal_snapshot->>priceDay, reasons:signal_snapshot->reasons, exit_time, exit_price)';

interface TradeRow {
  entry_price: number | null;
  /** The day the price paid is from. Missing on a trade saved before it was kept. */
  price_day?: string | null;
  /** The reason tags Lyra's scan showed when it was bought, as kept with the trade. Missing on a trade saved before they were kept. */
  reasons?: unknown;
  /** How many shares the pretend money bought. Missing from a reply made before it was read. */
  quantity?: number | null;
  exit_time: string | null;
  exit_price: number | null;
}

/** One idea with its trade, as the database answers. Results are percentages: 4.2 is up 4.2%. */
export interface IdeaRow {
  paper_trade_id: string;
  symbol: string;
  bought_at: string;
  reason: string | null;
  currency: string | null;
  entry_price: number | null;
  stop_price: number | null;
  target_price: number | null;
  index_symbol: string | null;
  index_entry_price: number | null;
  index_exit_price: number | null;
  stop_reached_on: string | null;
  target_reached_on: string | null;
  levels_checked_to: string | null;
  return_5d: number | null;
  return_20d: number | null;
  return_60d: number | null;
  index_return_5d: number | null;
  index_return_20d: number | null;
  index_return_60d: number | null;
  /** Where the idea was tried from. Only asked for by the one-trade read. */
  came_from?: string | null;
  paper_trades: TradeRow | null;
}

/** How the name moved, and the index fund over the same days. Percent. A null index means it could not be read. */
export interface Move {
  pct: number;
  indexPct: number | null;
}

export interface ResultStep {
  days: ResultDays;
  /** The day it is read, on the stock's own exchange. Null past the end of the exchange's holiday list. */
  dueOn: string | null;
  /**
   * 'in': read. 'due': the day has not come, or came too lately for the nightly job to have saved it (`late`).
   * 'not_read': still no figure DAYS_TO_SAVE days after it, so the page must not call it due. Not final: the
   * job tries again every night, and a figure that turns up is shown.
   */
  state: 'in' | 'due' | 'not_read';
  /** Due, and its day has already passed: the page must not name that day as still to come. */
  late: boolean;
  move: Move | null;
}

export interface Level {
  price: number;
  reachedOn: string | null;
  /** The last day checked, with every day up to it. Null: nothing has been checked, so say nothing about it. */
  checkedTo: string | null;
}

export interface PretendTrade {
  id: string;
  symbol: string;
  /** Why they made it, in their own words. Null when they gave none. */
  reason: string | null;
  /**
   * What Lyra's scan showed when it was bought, as its tags read, and the day that scan's price is from. An empty
   * list: kept, and no tags were shown (the name was not a strong setup, its row was read on hourly bars, or none
   * of the reasons held), so the page says only that. Null: none was kept, as on every trade made before they were.
   */
  lyraReasons: { tags: string[]; day: string } | null;
  currency: string | null;
  /** The exchange's own day. The result days are counted from the day the price is from, which can be earlier. */
  boughtOn: string;
  /** The day its results are counted from: the day the price paid is from. */
  countedFrom: string;
  /** Trading days on its own exchange since that day, to today. Null past the end of the exchange's holiday list, where it would be a guess. */
  daysIn: number | null;
  boughtPrice: number | null;
  /** How many shares it bought, for what the pretend money became. Left out when it is not known. */
  shares?: number | null;
  indexSymbol: string | null;
  steps: ResultStep[];
  /** The longest result there is. Null before the first one: show the price paid, never a made-up result. */
  latest: (Move & { days: ResultDays }) | null;
  stop: Level | null;
  target: Level | null;
  /**
   * Set once the shares were sold. A null move means a price is missing or, with `splitsUnread`, that both prices are
   * there and Lyra could not tell whether the share split between them: no move is given, as it could be a made-up loss.
   * `splitThatDay` says the splits were read, and one is so close to the sale that its price may be from either side.
   */
  sold: { on: string; move: Move | null; splitsUnread?: true; splitThatDay?: true; /** The price it sold at, only when the share split since the buy: the prices beside it are from before the split. */ priceAfterSplit?: number } | null;
  /**
   * Only for a trade that was sold with a stop or target neither of which was reached. 'neither_reached': every day up
   * to the sale was read. 'not_known': some day was not, or a price was touched on the day of the sale and nobody
   * can say if that was before it. Null otherwise.
   */
  atSale: 'neither_reached' | 'not_known' | null;
}

/** Counts of the ideas kept. Every idea is in exactly one of ahead, behind, level, noResult and noIndex. */
export interface PretendCounts {
  kept: number;
  ahead: number;
  behind: number;
  level: number;
  noResult: number;
  noIndex: number;
}

export type PretendTradesRead =
  | { state: 'ready'; trades: PretendTrade[]; counts: PretendCounts }
  /** Nothing to show: no idea kept yet, or the table is not there yet. */
  | { state: 'none' }
  /** Not read, or only part of it was. The page says so, and never shows some of the trades as all of them. */
  | { state: 'failed' };

/**
 * Calendar days after the due day before a missing figure is called not read. The job runs on weeknights and
 * never uses the exchange's current day, so a result due on a Friday is saved on Monday; this allows one missed run too.
 */
const DAYS_TO_SAVE = 5;

const CALENDAR_END: Record<Exchange, string> = { US: US_MARKET_CALENDAR_END, ASX: ASX_MARKET_CALENDAR_END };
const number = (value: unknown): number | null => (value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
const price = (value: unknown): number | null => {
  const read = number(value);
  return read !== null && read > 0 ? read : null;
};

/** The nth day the exchange trades after `from`, not counting `from`. Null past its holiday list, where the day would be a guess. */
export function tradingDayAfter(from: string, days: number, exchange: Exchange): string | null {
  const cursor = new Date(`${from}T00:00:00Z`);
  for (let left = days; left > 0; ) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.toISOString().slice(0, 10);
    if (day > CALENDAR_END[exchange]) return null;
    if (isTradingDayOn(day, exchange)) left -= 1;
  }
  return cursor.toISOString().slice(0, 10);
}

/** The move from a price paid to a later one, with the shares each share bought became since. Null when any of it is not known. */
const moved = (from: number | null, to: number | null, became: number | null = 1): number | null =>
  from !== null && to !== null && became !== null ? (to / (from / became) - 1) * 100 : null;

function atSale(row: IdeaRow, exchange: Exchange): PretendTrade['atSale'] {
  const session = sessionDay(row.paper_trades?.exit_time, row.symbol);
  const levels = [level(row.stop_price, row.stop_reached_on, null), level(row.target_price, row.target_reached_on, null)].filter((each) => each !== null);
  if (!session || levels.length === 0 || levels.some((each) => each.reachedOn)) return null;
  return row.levels_checked_to && row.levels_checked_to >= lastTradingDay(session, exchange) ? 'neither_reached' : 'not_known';
}

function level(at: unknown, reachedOn: string | null, checkedTo: string | null): Level | null {
  const set = price(at);
  return set === null ? null : { price: set, reachedOn, checkedTo };
}

/** The tags as the sheet showed them. Null unless a list was kept; a part of it that is not a tag is left out. */
function tagsKept(kept: unknown): string[] | null {
  if (!Array.isArray(kept)) return null;
  return kept.flatMap((each) => {
    const short = each && typeof each === 'object' ? (each as { short?: unknown }).short : null;
    return typeof short === 'string' && short.trim() ? [short.trim().slice(0, 60)] : [];
  });
}

/** Which of the row's two symbols need their splits read: only a sale is measured here, and only when a day passed since the price paid. */
function splitsNeeded(row: IdeaRow): string[] {
  const soldAt = row.paper_trades?.exit_time;
  if (!soldAt) return [];
  const exchange = exchangeOf(row.symbol);
  const from = countedFrom(row.paper_trades?.price_day, exchangeDay(new Date(row.bought_at), exchange));
  const became = (symbol: string) => sharesBecameBySale(symbol, from, soldAt, () => null);
  return [row.symbol, ...(row.index_symbol && row.index_exit_price !== null ? [row.index_symbol] : [])].filter((symbol) => became(symbol) === null);
}

/** One idea as the page shows it. Pure. `splitsOf` is the split record; the two reads below always give it. */
export function pretendTrade(row: IdeaRow, now: Date, splitsOf: SplitsOf = () => []): PretendTrade {
  const exchange = exchangeOf(row.symbol);
  const today = exchangeDay(now, exchange);
  const boughtOn = exchangeDay(new Date(row.bought_at), exchange);
  const from = countedFrom(row.paper_trades?.price_day, boughtOn);
  // Lyra's part is written just after the trade and can be missing. The trade itself always has the price paid.
  const boughtPrice = price(row.entry_price) ?? price(row.paper_trades?.entry_price);

  const results: Record<ResultDays, [unknown, unknown]> = {
    5: [row.return_5d, row.index_return_5d],
    20: [row.return_20d, row.index_return_20d],
    60: [row.return_60d, row.index_return_60d],
  };
  const steps = RESULT_DAYS.map((days): ResultStep => {
    const pct = number(results[days][0]);
    const dueOn = tradingDayAfter(from, days, exchange);
    if (pct !== null) return { days, dueOn, state: 'in', late: false, move: { pct, indexPct: number(results[days][1]) } };
    const notRead = dueOn !== null && today > plusDays(dueOn, DAYS_TO_SAVE);
    return { days, dueOn, state: notRead ? 'not_read' : 'due', late: !notRead && dueOn !== null && today > dueOn, move: null };
  });
  const last = steps.filter((step) => step.move !== null).at(-1);

  const tags = tagsKept(row.paper_trades?.reasons);
  const soldAt = row.paper_trades?.exit_time ?? null;
  const exitPrice = price(row.paper_trades?.exit_price);
  const became = (symbol: string) => (soldAt ? sharesBecameBySale(symbol, from, soldAt, splitsOf) : 1);
  const shareBecame = became(row.symbol);
  const soldMove = moved(boughtPrice, exitPrice, shareBecame);
  return {
    id: row.paper_trade_id,
    symbol: row.symbol,
    reason: row.reason?.trim() || null,
    lyraReasons: tags ? { tags, day: from } : null,
    currency: row.currency,
    boughtOn,
    countedFrom: from,
    daysIn: today > CALENDAR_END[exchange] ? null : today > from ? tradingDaysBetween(from, today, exchange) : 0,
    boughtPrice,
    ...(price(row.paper_trades?.quantity) !== null ? { shares: price(row.paper_trades?.quantity) } : {}),
    indexSymbol: row.index_symbol,
    steps,
    latest: last?.move ? { ...last.move, days: last.days } : null,
    stop: level(row.stop_price, row.stop_reached_on, row.levels_checked_to),
    target: level(row.target_price, row.target_reached_on, row.levels_checked_to),
    sold: soldAt
      ? {
          on: exchangeDay(new Date(soldAt), exchange),
          move: soldMove === null ? null : { pct: soldMove, indexPct: moved(price(row.index_entry_price), price(row.index_exit_price), row.index_symbol ? became(row.index_symbol) : 1) },
          ...(boughtPrice !== null && exitPrice !== null && shareBecame === null ? { splitsUnread: true as const, ...(splitsOf(row.symbol) ? { splitThatDay: true as const } : {}) } : {}),
          ...(exitPrice !== null && shareBecame !== null && shareBecame !== 1 ? { priceAfterSplit: exitPrice } : {}),
        }
      : null,
    atSale: atSale(row, exchange),
  };
}

/** Which side of the index an idea's latest result falls, judged on the one decimal place the page prints. */
export function sideOfIndex(trade: Pick<PretendTrade, 'latest'>): 'ahead' | 'behind' | 'level' | 'no_result' | 'no_index' {
  if (!trade.latest) return 'no_result';
  if (trade.latest.indexPct === null) return 'no_index';
  const own = Number(trade.latest.pct.toFixed(1));
  const index = Number(trade.latest.indexPct.toFixed(1));
  return own > index ? 'ahead' : own < index ? 'behind' : 'level';
}

export function countPretendTrades(trades: readonly PretendTrade[]): PretendCounts {
  const sides = trades.map(sideOfIndex);
  const count = (side: ReturnType<typeof sideOfIndex>) => sides.filter((each) => each === side).length;
  return { kept: trades.length, ahead: count('ahead'), behind: count('behind'), level: count('level'), noResult: count('no_result'), noIndex: count('no_index') };
}

/** No split record was given, so nothing is known of any share. */
const NOT_READ: ReadSplits = async () => () => null;

/**
 * Only a missing table reads as nothing kept. PGRST200 is the same thing said another way: no link from an idea to
 * its trade, and 134 makes that link with the table. A wrong column or any other failure is a failed read.
 */
const NO_TABLE = new Set(['PGRST205', '42P01', 'PGRST200']);

/**
 * Every idea one signed-in person has kept, newest first. `client` is that person's own client, so
 * row-level security holds the read to their rows, and `userId` comes from the checked sign-in. `readSplits` is the
 * split record (trade-splits-read.ts), asked only about shares sold. Without it such a sale is not known, never a loss.
 */
export async function readPretendTrades(client: SupabaseClient, userId: string, now: Date, readSplits: ReadSplits = NOT_READ): Promise<PretendTradesRead> {
  let noTable = false;
  try {
    const { rows, complete } = await fetchAllRows<IdeaRow>(async (from, to) => {
      const { data, error } = await client
        .from('paper_trade_ideas')
        .select(COLUMNS)
        .eq('user_id', userId)
        .order('bought_at', { ascending: false })
        .order('paper_trade_id', { ascending: true })
        .range(from, to);
      if (error) noTable = NO_TABLE.has(error.code);
      return { data: data as unknown as IdeaRow[] | null, error };
    });
    if (noTable) return { state: 'none' };
    if (!complete) return { state: 'failed' };
    if (rows.length === 0) return { state: 'none' };
    const splitsOf = await readSplits(rows.flatMap(splitsNeeded));
    const trades = rows.map((row) => pretendTrade(row, now, splitsOf));
    return { state: 'ready', trades, counts: countPretendTrades(trades) };
  } catch {
    return { state: 'failed' };
  }
}

/** The list's columns (they already hold how many shares were bought), with where the idea came from. */
const ONE_COLUMNS = `came_from, ${COLUMNS}`;

export type PretendTradeRead =
  /** `shares`, `cameFrom` and `fundPaid` (the index fund's price kept with the buy) are null when the row does not hold them. */
  | { state: 'ready'; trade: PretendTrade; shares: number | null; cameFrom: string | null; fundPaid: number | null }
  /** No such trade of theirs: another person's reads the same as one that never was. */
  | { state: 'not_found' }
  | { state: 'failed' };

/**
 * One idea of one signed-in person's, for its own page. `client` is that person's own client, so row-level
 * security holds the read to their rows; the `user_id` filter says the same thing twice on purpose.
 */
export async function readPretendTrade(client: SupabaseClient, userId: string, id: string, now: Date, readSplits: ReadSplits = NOT_READ): Promise<PretendTradeRead> {
  try {
    const { data, error } = await client.from('paper_trade_ideas').select(ONE_COLUMNS).eq('user_id', userId).eq('paper_trade_id', id).limit(1);
    if (error) return NO_TABLE.has(error.code) ? { state: 'not_found' } : { state: 'failed' };
    const row = (data as unknown as IdeaRow[] | null)?.[0];
    if (!row) return { state: 'not_found' };
    const shares = Number(row.paper_trades?.quantity);
    const fundPaid = Number(row.index_entry_price);
    return {
      state: 'ready',
      trade: pretendTrade(row, now, await readSplits(splitsNeeded(row))),
      shares: Number.isFinite(shares) && shares > 0 ? shares : null,
      cameFrom: row.came_from ?? null,
      fundPaid: row.index_entry_price !== null && Number.isFinite(fundPaid) && fundPaid > 0 ? fundPaid : null,
    };
  } catch {
    return { state: 'failed' };
  }
}
