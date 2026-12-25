import 'server-only';
import { addDays } from '@/lib/goal';
import { colourSales, colourSymbols, goalColour, salesSince, type GoalColour } from '@/lib/goal-colour';
import type { LocalHolding } from '@/lib/local-portfolio';
import type { LocalTradeLog } from '@/lib/local-trades';
import { readHoldingActions } from '@/lib/market/corporate-actions';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { fromRow, type Row } from '@/lib/portfolio-import/save-sales';
import { convert, currencyOf, type FxRates } from '@/lib/portfolio-totals';
import { isRetired } from '@/lib/retired-symbols';
import { fetchAllRows } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { everySale, type ReadLot } from '@/lib/true-return/sold-lots';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

const LOT_COLUMNS = 'id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, trade_number, fingerprint, piece, created_at';
const LOG_COLUMNS = 'id, symbol, side, notional_value, quantity_delta, fill_price, cash_delta, status, source, created_at, undone_at, currency, traded_on, fee';
/** The holding just before the sale (migration 149). */
const BESIDE_COLUMNS = 'previous_quantity, previous_average_buy_price, previous_brokerage_fee, previous_purchase_date';
/** The columns that can come back as text. None can be empty: a sale with no fee typed is saved with 0 (migration 149). */
type Amounts = 'notional_value' | 'quantity_delta' | 'fill_price' | 'cash_delta' | 'fee';
type Stored = number | string | null;
type LogRow = Omit<LocalTradeLog, Amounts> & Record<Amounts, number | string> & {
  previous_quantity?: Stored;
  previous_average_buy_price?: Stored;
  previous_brokerage_fee?: Stored;
  previous_purchase_date?: string | null;
};

export interface SalesReaders {
  /** Each share's splits, by ticker alone. */
  splits: (symbols: string[]) => Promise<Awaited<ReturnType<typeof readHoldingActions>>>;
  /** A ticker Lyra no longer covers may now be another company, so its history is never asked for. */
  retired: (symbol: string) => Promise<boolean>;
}
/**
 * The holding an account's sale came off, before and after it. The account keeps one average cost and one first
 * purchase day, and a sale moves neither, so the shares sold cost that average. The buying fees stay whole on the
 * shares kept until the last of them is sold, and `costOf` counts them there, so only the sale that closes the holding
 * carries them: what is sold and what is held then add up to what was paid. Nothing when the row does not say.
 */
function besideSale(row: LogRow): Pick<LocalTradeLog, 'holding_before' | 'holding_after'> {
  const quantity = Number(row.previous_quantity ?? 0);
  if (!(quantity > 0)) return {};
  const left = Math.round((quantity - Math.abs(Number(row.quantity_delta))) * 1e6) / 1e6;
  const holding: LocalHolding = {
    symbol: row.symbol,
    quantity,
    averageBuyPrice: Number(row.previous_average_buy_price ?? 0),
    brokerageFee: left > 0 ? 0 : Number(row.previous_brokerage_fee ?? 0),
    ...(row.previous_purchase_date ? { purchaseDate: row.previous_purchase_date } : {}),
  };
  return { holding_before: holding, holding_after: left > 0 ? { ...holding, quantity: left } : null };
}

const READERS: SalesReaders = { splits: (symbols) => readHoldingActions(symbols), retired: isRetired };

/**
 * The signed-in reader's sales of the past months, each counted once, for the colour: the ones a broker's
 * file listed (`sold_lots`) and the ones recorded in Ask (`user_trade_logs`), on their own session so row access holds
 * them to their own rows. Splits are asked for by ticker alone. A sale recorded in Ask does not say which purchase it
 * used, so it is left out by name, and the colour then says it cannot tell.
 * `atAverage` costs it at the holding's average instead, and marks it so. Only Portfolio's return asks for that: the
 * goal counts the shares bought since it was set one purchase at a time, and an average would count some of them twice.
 * Null when they could not all be read, signed out included: never "no sales".
 */
export async function readGoalSales(today: string, readers: SalesReaders = READERS, /** Only sales after this day: the colour's months, or the day a goal was set. */ since = salesSince(today), { atAverage = false }: { atAverage?: boolean } = {}): Promise<SoldShares | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const userId = auth.user.id;
    // A sale is logged on or after its day, so nothing logged before that time is a sale in it.
    const loggedFrom = `${addDays(since, -1) ?? since}T00:00:00Z`;
    const [lots, logs] = await Promise.all([
      fetchAllRows<Row & { created_at: string }>((from, to) => supabase.from('sold_lots').select(LOT_COLUMNS).eq('user_id', userId).eq('source', 'import').is('undone_at', null).gt('sold_on', since).order('id').range(from, to)),
      fetchAllRows<LogRow>((from, to) => supabase.from('user_trade_logs').select(atAverage ? `${LOG_COLUMNS}, ${BESIDE_COLUMNS}` : LOG_COLUMNS).eq('user_id', userId).eq('status', 'applied').eq('side', 'sell').gte('created_at', loggedFrom).order('id').range(from, to)),
    ]);
    if (!lots.complete || !logs.complete) return null;
    const kept: ReadLot[] = lots.rows.map((row) => ({ ...fromRow(row), savedAt: row.created_at }));
    const sells: LocalTradeLog[] = logs.rows.map((row) => ({ ...row, notional_value: Number(row.notional_value), quantity_delta: Number(row.quantity_delta), fill_price: Number(row.fill_price), cash_delta: Number(row.cash_delta), fee: Number(row.fee) }));
    const symbols = [...new Set([...kept, ...sells].map(({ symbol }) => symbol))];
    if (symbols.length === 0) return { parcels: [], leftOut: [], kept: {} };
    const ended = await Promise.all(symbols.map((symbol) => readers.retired(symbol)));
    const splits = await readers.splits(symbols.filter((_, at) => !ended[at]));
    // No holding is handed over: what is still held is counted from the account's own holding, whole fees included.
    const sold = everySale(sells, [], kept, splits, today);
    // Only a sale read from a broker's file has a fingerprint.
    return atAverage ? { ...sold, parcels: sold.parcels.map((parcel) => ('fingerprint' in parcel ? parcel : { ...parcel, atAverage: true })) } : sold;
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
  readSales?: (today: string) => Promise<SoldShares | null>;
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
  { read = readDailyCloses, readSales = readGoalSales, waitMs = COLOUR_WAIT_MS }: ColourReaders = {},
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
    const [series, rates, base] = await Promise.all([
      Promise.all(symbols.map((symbol) => read(symbol, '1y').catch(() => null))),
      rateRead,
      baseRead,
    ]);
    // A read that failed just now is like a slow one: no colour on this visit, and no share is told it has no price.
    if (series.some((closes) => closes === null)) return null;
    const closes = Object.fromEntries(symbols.map((symbol, at) => [symbol, series[at]]));
    // One rate a currency into the reader's own, the same at both ends of a month. With no currency saved, the first share's.
    const held = holdings.find((holding) => symbols.includes(holding.symbol));
    const into = base ?? (held ? currencyOf(held) : sales.lots[0]!.currency);
    return goalColour(holdings, closes, (currency) => convert(1, currency, into, rates), today, sales.lots);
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
