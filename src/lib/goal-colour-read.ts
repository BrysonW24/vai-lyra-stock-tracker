import 'server-only';
import { colourSales, colourSymbols, goalColour, salesSince, type GoalColour } from '@/lib/goal-colour';
import { buysInTodaysShares } from '@/lib/goal-lots';
import { knownSplits, type SplitActions } from '@/lib/holding-splits';
import { readBuysSince } from '@/lib/logged-buys';
import { readHoldingActions } from '@/lib/market/corporate-actions';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { fromRow, type Row } from '@/lib/portfolio-import/save-sales';
import { convert, currencyOf, type FxRates } from '@/lib/portfolio-totals';
import { isRetired } from '@/lib/retired-symbols';
import { fetchAllRows } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { accountSales, type AccountSaleRow } from '@/lib/true-return/account-sales';
import { everySale, type ReadLot } from '@/lib/true-return/sold-lots';
import { saleDay, type SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

const LOT_COLUMNS = 'id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, trade_number, fingerprint, piece, created_at';
const LOG_COLUMNS = 'id, symbol, side, notional_value, quantity_delta, fill_price, cash_delta, status, source, created_at, undone_at, currency, traded_on, fee, portfolio_position_id, previous_quantity, previous_average_buy_price, previous_brokerage_fee, previous_purchase_date';

export interface SalesReaders {
  /** Each share's splits, by ticker alone. */
  splits: (symbols: string[]) => Promise<Awaited<ReturnType<typeof readHoldingActions>>>;
  /** A ticker Lyra no longer covers may now be another company, so its history is never asked for. */
  retired: (symbol: string) => Promise<boolean>;
}

/** The sales, and the split record of each share sold at an average that has split, to read its purchases by (`buysInTodaysShares`). */
export type GoalSales = SoldShares & { splits?: Record<string, SplitActions> };

const READERS: SalesReaders = { splits: (symbols) => readHoldingActions(symbols), retired: isRetired };

/**
 * The signed-in reader's sales of the past months, each counted once: the ones a broker's file listed (`sold_lots`) and
 * the ones recorded in Ask (`user_trade_logs`), on their own session so row access holds them to their own rows. The
 * goal card's colour, the goal page's reason and Portfolio's return all read them here, so all three count the same.
 * A sale recorded in Ask costs its holding's average, as its row has it (`accountSales`), and is marked `atAverage`.
 * All of those are read, whatever their day, because each one's part of the buying fee depends on the ones before it.
 * Splits are asked for by ticker alone, and only for shares sold in the time asked for.
 * Null when they could not all be read, signed out included: never "no sales".
 */
export async function readGoalSales(today: string, readers: SalesReaders = READERS, /** Only sales after this day: the colour's months, or the day a goal was set. */ since = salesSince(today)): Promise<GoalSales | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const userId = auth.user.id;
    const [lots, logs] = await Promise.all([
      fetchAllRows<Row & { created_at: string }>((from, to) => supabase.from('sold_lots').select(LOT_COLUMNS).eq('user_id', userId).eq('source', 'import').is('undone_at', null).gt('sold_on', since).order('id').range(from, to)),
      fetchAllRows<AccountSaleRow>((from, to) => supabase.from('user_trade_logs').select(LOG_COLUMNS).eq('user_id', userId).eq('status', 'applied').eq('side', 'sell').order('id').range(from, to)),
    ]);
    if (!lots.complete || !logs.complete) return null;
    const kept: ReadLot[] = lots.rows.map((row) => ({ ...fromRow(row), savedAt: row.created_at }));
    const { logs: sells, feesSold } = accountSales(logs.rows);
    const symbols = [...new Set([...kept, ...sells.filter((log) => saleDay(log) > since)].map(({ symbol }) => symbol))];
    if (symbols.length === 0) return { parcels: [], leftOut: [], kept: {} };
    const ended = await Promise.all(symbols.map((symbol) => readers.retired(symbol)));
    const splits = await readers.splits(symbols.filter((_, at) => !ended[at]));
    // No holding is handed over: what is still held is counted from the account's own holding, less the fee gone with these sales.
    const sold = everySale(sells.filter(({ symbol }) => symbols.includes(symbol)), [], kept, splits, today);
    // Only a sale read from a broker's file has a fingerprint.
    const parcels = sold.parcels.filter(({ soldOn }) => soldOn > since).map((parcel) => (parcel.fingerprint ? parcel : { ...parcel, atAverage: true }));
    const averaged = new Set(parcels.filter((parcel) => !parcel.fingerprint).map(({ symbol }) => symbol));
    const split = [...averaged].flatMap((symbol) => {
      const known = knownSplits<SplitActions>(splits[symbol]);
      return known && known.splits.length > 0 ? [[symbol, known] as const] : [];
    });
    return {
      parcels,
      leftOut: sold.leftOut.filter(({ soldOn }) => soldOn === null || soldOn > since),
      kept: {},
      ...(Object.keys(feesSold).length > 0 ? { feesSold } : {}),
      ...(split.length > 0 ? { splits: Object.fromEntries(split) } : {}),
    };
  } catch {
    return null;
  }
}

/** Home waits this long for the sales and the closes and no longer. Past it there is no colour on this visit, and it is not coloured in later. */
export const COLOUR_WAIT_MS = 1_500;
/** A book with more names than this is not read on Home's own time. */
const MOST_NAMES = 60;

export interface ColourReaders {
  read?: typeof readDailyCloses;
  /** The reader's sales of the past months, or null when they could not be read. */
  readSales?: (today: string) => Promise<GoalSales | null>;
  /** Their purchases logged since a day, or null when they could not be read. */
  readBuys?: typeof readBuysSince;
  waitMs?: number;
}

/**
 * Whether the reader's shares have been going backwards, read before Home is drawn so the goal card holds still.
 * Their sales of the past months first, then a year of public daily closes for each share held or sold in that time,
 * by ticker alone: the same read the Portfolio lines make, kept for hours once a day has finished.
 * Null when it could not all be read in time, the sales included, or a read failed: no colour then, nothing said, and
 * never a guess. A share is named as having no price only when its closes were read and do not cover the days.
 */
export async function readGoalColour(
  { holdings, fx, baseCurrency, today }: { holdings: PortfolioHolding[]; /** The day's rate, or the read of it: only waited for once the closes are asked for. */ fx: FxRates | null | Promise<FxRates | null>; baseCurrency: string | null | Promise<string | null>; today: string },
  { read = readDailyCloses, readSales = readGoalSales, readBuys = readBuysSince, waitMs = COLOUR_WAIT_MS }: ColourReaders = {},
): Promise<GoalColour | null> {
  // Caught at once: a rate or a setting that could not be read is none, never an error left unhandled.
  const rateRead = Promise.resolve(fx).catch(() => null);
  const baseRead = Promise.resolve(baseCurrency).catch(() => null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), waitMs);
  });
  const gather = async (): Promise<GoalColour | null> => {
    const sold = await readSales(today);
    if (!sold) return null;
    const sales = colourSales(sold, today);
    // A sale in that time that cannot be counted: no colour, and the share is named.
    if ('unread' in sales) return { state: 'unreadable', symbol: sales.unread, missing: 'sale' };
    const symbols = [...new Set([...colourSymbols(holdings), ...sales.lots.map((lot) => lot.symbol)])];
    if (symbols.length === 0) return { state: 'neutral' };
    if (symbols.length > MOST_NAMES) return null;
    // A sale at an average does not say which purchases it used, so those shares' own purchases are read beside it.
    const averaged = new Set(sales.lots.filter((lot) => lot.atAverage).map((lot) => lot.symbol));
    const [series, rates, base, buys] = await Promise.all([
      Promise.all(symbols.map((symbol) => read(symbol, '1y').catch(() => null))),
      rateRead,
      baseRead,
      averaged.size > 0 ? readBuys(salesSince(today)) : [],
    ]);
    if (!buys) return null;
    // A read that failed just now is like a slow one: no colour on this visit, and no share is told it has no price.
    if (series.some((closes) => closes === null)) return null;
    const closes = Object.fromEntries(symbols.map((symbol, at) => [symbol, series[at]]));
    // One rate a currency into the reader's own, the same at both ends of a month. With no currency saved, the first share's.
    const held = holdings.find((holding) => symbols.includes(holding.symbol));
    const into = base ?? (held ? currencyOf(held) : sales.lots[0]!.currency);
    return goalColour(holdings, closes, (currency) => convert(1, currency, into, rates), today, sales.lots, buysInTodaysShares(buys.filter((buy) => averaged.has(buy.symbol)), sold.splits ?? {}, today));
  };
  try {
    // A read that fails after Home has stopped waiting is dropped here, not left unhandled.
    return await Promise.race([gather().catch(() => null), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
