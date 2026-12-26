/**
 * What the daily goal message is written from, read from the database: the companies it may show (the same for
 * everyone, read once a firing) and one reader's total against their own path.
 *
 * A part that could not be read is null and never an empty list, so the message says it could not look and never
 * that there was nothing. A total is only given when every holding has a closing price: part of one would tell a
 * person they are behind when they are not.
 */
import type { ContextCard } from '@/lib/ai/context-card';
import { standingOn } from '@/lib/goal';
import type { SavedGoal } from '@/lib/goal-input';
import { INSIDER_WINDOW_DAYS } from '@/lib/ingestion/sourced-reasons';
import { closeOn, exchangeOf, isTradingDayOn, nyParts, tradingDaysBetween } from '@/lib/market-calendar';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { againstYearEarlier } from '@/lib/sec/quarters';
import { keptQuartersOrThrow } from '@/lib/sec/read';
import { YARDSTICK_COLUMNS, type ScoreTestRow } from '@/lib/score-test';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { fetchAllRows, SIGNAL_OUTCOMES_MAX_PAGES } from '@/lib/supabase/paging';
import { addDays, finite, type Company, type Scan } from './briefing-edition';
import { sourceName, type GoalIdeaRows, type InsiderRow, type QuarterSales } from './goal-ideas';
import { isWeekend, type GoalSet } from './goal-note';
import { ownBar } from './goal-own-price';
import { recentScan, rows } from './read-sources';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A day's move of half or more in stored prices is more often a share split than a move. */
const SPLIT_SHARE = 0.5;

const orNull = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);

type Page = { order: (column: string, options?: { ascending: boolean }) => Page; range: (from: number, to: number) => PromiseLike<{ data: never[] | null; error: unknown }> };

/** Every row of a query, or a throw: a list cut short must not pass for the whole one. `query` puts it in a fixed order. */
async function every<T>(query: () => Page, maxPages?: number): Promise<T[]> {
  const read = await fetchAllRows<T>((from, to) => query().range(from, to) as PromiseLike<{ data: T[] | null; error: unknown }>, maxPages ? { maxPages } : {});
  if (!read.complete) throw new Error('unreadable');
  return read.rows;
}

/** Where the scan's prices come from, as stored with them. */
async function priceSourceOf(client: SupabaseLike): Promise<string | null> {
  const [bar] = await rows<{ source: string | null }>(client.from('stock_candles').select('source').eq('timeframe', '1h').order('candle_time', { ascending: false }).limit(1));
  return bar?.source ?? null;
}

/**
 * The newest quarter's sales against the year before, as each company filed them with the SEC and as Lyra already keeps
 * them: SEC is never asked here. Left out when none are kept, or when either figure was restated since, because the
 * first two may no longer compare: the message then says that its sales could not be checked. A read that fails is a
 * throw, so no company is chosen.
 */
async function salesOf(symbols: string[]): Promise<QuarterSales[]> {
  const kept = await Promise.all(symbols.map(async (symbol) => ({ symbol, read: await keptQuartersOrThrow(symbol) })));
  return kept.flatMap(({ symbol, read }) => {
    const pair = read && againstYearEarlier(read.quarters, read.newestEnd);
    const [now, before] = [pair?.latest.sales, pair?.yearEarlier.sales];
    if (!now || !before || before.value <= 0 || now.value < 0 || now.revisions?.length || before.revisions?.length) return [];
    return [{ symbol, growth: 100 * (now.value / before.value - 1), quarterTo: pair!.latest.periodEnd, source: `SEC ${now.form}`, filed: now.filed }];
  });
}

/** A market shut for a long weekend and a holiday is four days without a bar. Older than this is not "a month before". */
const MONTH_SLACK_DAYS = 5;

/**
 * These companies' prices at the last hourly bar about 30 days before the scan's last one, from the hourly prices Lyra
 * already stores. A scan row that old is kept for only some names and no longer holds a price, so it cannot say how far
 * a company has run. A price from another source than the one the message names, or with none, is left out, and so is
 * every price when the nearest bar is days older than that: the run is then not told, never told from a stale price.
 * It throws when the prices' source could not be read, so that a failed read is tried again and not told as no run.
 */
async function monthBefore(client: SupabaseLike, last: string, symbols: string[], priceSource: string | null): Promise<Scan[]> {
  if (!symbols.length) return [];
  // No source at all is a failed read of the prices, which is unknown and never "no price a month ago".
  if (priceSource === null) throw new Error('the source of the prices could not be read');
  const named = sourceName(priceSource);
  if (!named) return [];
  const hourly = (columns: string) => client.from('stock_candles').select(columns).eq('timeframe', '1h').in('symbol', symbols);
  // Three hours past the same time of day, so that a clock change in between still finds that day's last bar.
  const before = Date.parse(last) - 30 * DAY + 3 * HOUR;
  const [bar] = await rows<{ candle_time: string }>(
    hourly('candle_time').lt('candle_time', new Date(before).toISOString()).gte('candle_time', new Date(before - MONTH_SLACK_DAYS * DAY).toISOString()).order('candle_time', { ascending: false }).limit(1),
  );
  if (!bar) return [];
  const closes = await rows<{ symbol: string; close: number | string | null; source: string | null }>(hourly('symbol,close,source').eq('candle_time', bar.candle_time).limit(1000));
  return closes.flatMap(({ symbol, close, source }) => {
    const price = finite(close);
    return price === null || price <= 0 || sourceName(source) !== named ? [] : [{ symbol, candle_time: bar.candle_time, signal_status: '', signal_score: null, raw_payload: { close: price } }];
  });
}

/**
 * These companies' closing prices from that bar a month before to the scan's last one, a row a company a day, from
 * the same stored hourly prices and the same source. Only a bar that closed its market counts, and the last of a day
 * wins. It throws when the list comes back cut short, so that part of a month is never drawn as the whole of it.
 */
async function closesSince(client: SupabaseLike, first: string, last: string, symbols: string[], priceSource: string | null): Promise<NonNullable<GoalIdeaRows['closes']>> {
  const named = sourceName(priceSource);
  if (!symbols.length || !named) return [];
  const until = new Date(Date.parse(last) + 1).toISOString();
  const bars = await every<{ symbol: string; candle_time: string; close: number | string | null; source: string | null }>(() =>
    client.from('stock_candles').select('symbol,candle_time,close,source').eq('timeframe', '1h').in('symbol', symbols).gte('candle_time', new Date(Date.parse(first)).toISOString()).lt('candle_time', until).order('candle_time').order('symbol') as unknown as Page,
  );
  const days = new Map<string, { symbol: string; on: string; close: number }>();
  for (const { symbol, candle_time, close, source } of bars) {
    const on = closingDay(symbol, candle_time);
    const price = finite(close);
    if (on && price !== null && price > 0 && sourceName(source) === named) days.set(`${symbol}/${on}`, { symbol, on, close: price });
  }
  return [...days.values()];
}

/** Everything a company is chosen from. Each part is read on its own, so one failure is told apart from another. */
export async function readGoalIdeaRows(client: SupabaseLike, ms: number, date: string): Promise<GoalIdeaRows> {
  // No company is shown at a weekend, so only what the total needs is read.
  if (isWeekend(date)) return { date, scans: null, prior: null, month: null, priceSource: await orNull(priceSourceOf(client)), companies: null, insiders: null, sales: null, earnings: null, outcomes: null, labelledOn: null };
  const [recent, priceSource, companies, insiders, outcomes, labelled] = await Promise.all([
    orNull(recentScan(client, ms)),
    orNull(priceSourceOf(client)),
    orNull(every<Company>(() => client.from('stock_tickers').select('symbol,company_name,industry').eq('is_active', true).order('symbol'))),
    // Planned purchases too: a correction can be the filing that says a purchase was planned.
    orNull(
      every<InsiderRow>(() =>
        client.from('insider_buys').select('accession,symbol,owner_cik,role,traded_on,filed_on,shares,value_usd,planned,source_url,read_at').gte('filed_on', addDays(date, -INSIDER_WINDOW_DAYS)).order('accession'),
      ),
    ),
    // The yardsticks with them: without those the market test can only answer "too early", which would hide a fail.
    orNull(
      every<ScoreTestRow>(
        () => client.from('signal_outcomes').select(`symbol, signal_status, signal_candle_time, return_1d, return_5d, return_20d, return_60d, ${YARDSTICK_COLUMNS}`).order('id'),
        SIGNAL_OUTCOMES_MAX_PAGES,
      ),
    ),
    // New setups are labelled every weeknight, so the newest row's day is the day of the last labelling, or before it.
    orNull(rows<{ created_at: string }>(client.from('signal_outcomes').select('created_at').order('created_at', { ascending: false }).limit(1))),
  ]);
  const labelledAt = labelled?.[0]?.created_at;
  // Only a company with something new about it can be chosen, so only those are looked up.
  const fresh = new Set([...(insiders ?? []).map((row) => String(row.symbol ?? '')), ...(recent?.scans ?? []).flatMap((scan) => (scan.signal_status === 'strong_setup' ? [scan.symbol] : []))].map((symbol) => symbol.trim().toUpperCase()).filter(Boolean));
  const last = recent?.scans[0]?.candle_time;
  const [sales, month] = await Promise.all([orNull(salesOf([...fresh])), recent ? orNull(last ? monthBefore(client, last, [...fresh], priceSource) : Promise.resolve([])) : null]);
  // The line of a run is extra: without it the run is still told as a figure.
  const monthBar = month?.[0]?.candle_time;
  const closes = monthBar && last ? await orNull(closesSince(client, monthBar, last, [...fresh], priceSource)) : null;
  return {
    date,
    scans: recent?.scans ?? null,
    prior: recent?.prior ?? null,
    month,
    closes,
    priceSource,
    companies,
    insiders,
    sales,
    // Every results date Lyra stores comes from Finnhub, whose terms are not settled, so there is none to tell.
    earnings: [],
    outcomes,
    labelledOn: labelledAt ? new Date(labelledAt).toLocaleDateString('en-CA', { timeZone: SYDNEY }) : null,
  };
}

/** The ASX shuts at 4pm in Sydney, and at 2:10pm on the last trading day before Christmas and of the year. */
function asxClose(day: string): number {
  const early = ['12-25', '01-01'].some((holiday) => {
    const year = Number(day.slice(0, 4)) + (holiday === '01-01' ? 1 : 0);
    const last = addDays(`${year}-${holiday}`, -1);
    return day <= last && tradingDaysBetween(day, last, 'ASX') === 0;
  });
  return early ? 14 * 60 + 10 : 16 * 60;
}

function sydneyParts(at: Date): { date: string; minutes: number } {
  const [hours, minutes] = at.toLocaleTimeString('en-GB', { timeZone: SYDNEY, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return { date: at.toLocaleDateString('en-CA', { timeZone: SYDNEY }), minutes: hours! * 60 + minutes! };
}

/** The day an hourly bar closed its market, or null when it is a bar from the middle of a day. */
export function closingDay(symbol: string, candleTime: string): string | null {
  const at = Date.parse(candleTime);
  if (Number.isNaN(at)) return null;
  const exchange = exchangeOf(symbol);
  if (exchange === 'ASX') {
    const { date, minutes } = sydneyParts(new Date(at));
    return isTradingDayOn(date, 'ASX') && minutes + 60 >= asxClose(date) ? date : null;
  }
  const { date } = nyParts(new Date(at));
  return isTradingDayOn(date, 'US') && at + HOUR >= closeOn(date).getTime() ? date : null;
}

interface Bar {
  close: number;
  at: string;
}

/**
 * The last stored bar of the session before the one this bar is in: twelve hours back is always between two sessions.
 * With `ownerId` it is read from that account's own rows, for a name only they have a price for.
 */
async function sessionBefore(client: SupabaseLike, symbol: string, at: string, ownerId?: string): Promise<Bar | null> {
  const before = new Date(Date.parse(at) - 12 * HOUR).toISOString();
  if (ownerId) {
    const own = await ownBar(client, ownerId, symbol, before);
    return own && { close: own.close, at: own.candle_time };
  }
  const [row] = await rows<{ close: number | string | null; candle_time: string }>(
    client.from('stock_indicators').select('close,candle_time').eq('symbol', symbol).lt('candle_time', before).order('candle_time', { ascending: false }).limit(1),
  );
  const close = finite(row?.close);
  return row && close !== null && close > 0 ? { close, at: row.candle_time } : null;
}

/** Where a total stands. A goal that is only an amount has no path, so it is told as how much of it they have. */
function against(plan: SavedGoal, on: string, total: number) {
  const { status, difference } = standingOn(plan, on, total);
  return { status, difference, ...(plan.kind === 'amount' && status === 'no_path' ? { progress: (100 * total) / plan.targetValue } : {}) };
}

export interface StandingSources {
  client: SupabaseLike;
  /** Lyra's own card of an account: each holding at its latest price in their currency, with share splits counted. */
  card: (userId: string) => Promise<ContextCard>;
}

/** The reader's total at the last closing prices, against their path that day. When it cannot be worked out: null, or how many holdings have no price. */
export async function readStanding(io: StandingSources, userId: string, plan: SavedGoal, date: string, priceSource: string | null): Promise<GoalSet['standing']> {
  const own = (table: string, columns: string) => io.client.from(table).select(columns).eq('user_id', userId);
  const [card, lots, money] = await Promise.all([
    io.card(userId),
    rows<{ symbol: string | null; quantity: number | string | null; purchase_date: string | null; created_at: string | null }>(own('portfolio_positions', 'symbol,quantity,purchase_date,created_at').eq('is_active', true).limit(1000)),
    rows<{ cash_available: number | string | null }>(own('operator_profiles', 'cash_available').limit(1)),
  ]);
  if (!card.holdings || card.currency !== plan.currency) return null;
  const cash = finite(money[0]?.cash_available);
  const held = lots.filter((lot) => lot.symbol && (finite(lot.quantity) ?? 0) > 0);
  // The card reads so many holdings and no more, and a total of some of them is not the total.
  if (new Set(held.map((lot) => lot.symbol!.toUpperCase())).size !== card.holdings.length) return null;

  if (!card.holdings.length) {
    if (cash === null) return null;
    return { ...against(plan, date, cash), dayChange: null, cashOnly: true, source: 'the cash you entered', on: date };
  }

  const source = sourceName(priceSource);
  if (!source) return null;
  const priced = await Promise.all(
    card.holdings.map(async ({ symbol, value, price, priceAsOf, ownPrice, split }) => {
      // The card holds a price back while a share split is in doubt: there is one, so it is not said to be missing.
      if (split === 'unchecked' || split === 'unclear') return null;
      if (!price || !priceAsOf) return 'no_price' as const;
      if (value === null) return null;
      const ownerId = ownPrice ? userId : undefined;
      const newest: Bar = { close: price, at: priceAsOf };
      // A bar from a day still trading is not a closing price, so the session before it is used.
      const last = closingDay(symbol, newest.at) ? newest : split ? null : await sessionBefore(io.client, symbol, newest.at, ownerId);
      const on = last && closingDay(symbol, last.at);
      if (!last || !on) return 'no_price' as const;
      const before = split ? null : await sessionBefore(io.client, symbol, last.at, ownerId);
      const was = before && closingDay(symbol, before.at);
      const next = was && tradingDaysBetween(was, on, exchangeOf(symbol)) === 1;
      const now = (value / price) * last.close;
      const moved = next ? (value / price) * (last.close - before.close) : null;
      return { on, value: now, moved: moved !== null && Math.abs(last.close / before!.close - 1) < SPLIT_SHARE ? moved : null };
    }),
  );
  const unpriced = priced.filter((holding) => holding === 'no_price').length;
  if (unpriced) return { status: 'no_figure', difference: null, dayChange: null, unpriced: { holdings: unpriced, of: priced.length }, source, on: date };
  const all = priced.flatMap((holding) => (holding && holding !== 'no_price' ? [holding] : []));
  if (all.length < priced.length) return null;
  // Markets can have shut on different days. The older day is the one the total can be vouched for.
  const on = all.map((holding) => holding.on).sort()[0]!;
  const total = all.reduce((sum, holding) => sum + holding.value, 0) + (cash ?? 0);
  // Shares bought that day did not make the whole day's move, and with no day saved the row's own is the latest it can be.
  const throughout = held.every((lot) => (lot.purchase_date ?? lot.created_at ?? '9999').slice(0, 10) < on);
  const whole = throughout && all.every((holding) => holding.on === on && holding.moved !== null);
  return { ...against(plan, on, total), dayChange: whole ? all.reduce((sum, holding) => sum + holding.moved!, 0) : null, ...(cash === null ? { noCash: true as const } : null), source, on };
}
