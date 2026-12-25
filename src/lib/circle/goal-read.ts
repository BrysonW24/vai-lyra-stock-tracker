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
import type { FundamentalsRow } from '@/lib/fundamentals-live';
import { INSIDER_WINDOW_DAYS } from '@/lib/ingestion/sourced-reasons';
import { closeOn, exchangeOf, isTradingDayOn, nyParts, tradingDaysBetween } from '@/lib/market-calendar';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { YARDSTICK_COLUMNS, type ScoreTestRow } from '@/lib/score-test';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { fetchAllRows, SIGNAL_OUTCOMES_MAX_PAGES } from '@/lib/supabase/paging';
import { addDays, finite, type Company } from './briefing-edition';
import { sourceName, type GoalIdeaRows, type InsiderRow } from './goal-ideas';
import { isWeekend, type GoalSet } from './goal-note';
import { recentScan, rows, scanAt } from './read-sources';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Results further off than this are not told as a risk (goal-note.ts keeps the same limit). */
const RESULTS_AHEAD_DAYS = 100;
/** Fundamentals are stored about once a day, and one older than a quarter is not told. */
const FACTS_BACK_DAYS = 100;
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

/** Everything a company is chosen from. Each part is read on its own, so one failure is told apart from another. */
export async function readGoalIdeaRows(client: SupabaseLike, ms: number, date: string): Promise<GoalIdeaRows> {
  // No company is shown at a weekend, so only what the total needs is read.
  if (isWeekend(date)) return { date, scans: null, prior: null, month: null, priceSource: await orNull(priceSourceOf(client)), companies: null, insiders: null, fundamentals: null, earnings: null, outcomes: null, labelledOn: null };
  const [recent, priceSource, companies, insiders, fundamentals, earnings, outcomes, labelled] = await Promise.all([
    orNull(
      recentScan(client, ms).then(async ({ scans, prior }) => {
        const last = scans[0]?.candle_time;
        // Three hours past the same time of day, so that a clock change in between still finds that day's last bar.
        return { scans, prior, month: last ? await scanAt(client, Date.parse(last) - 30 * DAY + 3 * HOUR) : [] };
      }),
    ),
    orNull(priceSourceOf(client)),
    orNull(every<Company>(() => client.from('stock_tickers').select('symbol,company_name,industry').eq('is_active', true).order('symbol'))),
    // Planned purchases too: a correction can be the filing that says a purchase was planned.
    orNull(
      every<InsiderRow>(() =>
        client.from('insider_buys').select('accession,symbol,owner_cik,role,traded_on,filed_on,shares,value_usd,planned,source_url,read_at').gte('filed_on', addDays(date, -INSIDER_WINDOW_DAYS)).order('accession'),
      ),
    ),
    orNull(
      every<FundamentalsRow>(() =>
        client.from('fundamental_snapshots').select('symbol,snapshot_date,revenue_growth_yoy,source_name').gte('snapshot_date', addDays(date, -FACTS_BACK_DAYS)).order('snapshot_date').order('symbol'),
      ),
    ),
    orNull(
      every<{ symbol: string | null; ticker: string | null; event_date: string | null; source_name: string | null; read_at: string | null }>(() =>
        client
          .from('company_events')
          .select('symbol,ticker,event_date,source_name,read_at')
          .eq('event_type', 'earnings')
          .gte('event_date', date)
          .lte('event_date', addDays(date, RESULTS_AHEAD_DAYS))
          .order('event_date')
          .order('id'),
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
  return {
    date,
    scans: recent?.scans ?? null,
    prior: recent?.prior ?? null,
    month: recent?.month ?? null,
    priceSource,
    companies,
    insiders,
    fundamentals,
    earnings:
      earnings?.flatMap((r) => {
        const symbol = (r.symbol || r.ticker || '').toUpperCase();
        return symbol && r.event_date ? [{ symbol, date: r.event_date.slice(0, 10), source: r.source_name, readAt: r.read_at }] : [];
      }) ?? null,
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

/** The last stored bar of the session before the one this bar is in: twelve hours back is always between two sessions. */
async function sessionBefore(client: SupabaseLike, symbol: string, at: string): Promise<Bar | null> {
  const [row] = await rows<{ close: number | string | null; candle_time: string }>(
    client.from('stock_indicators').select('close,candle_time').eq('symbol', symbol).lt('candle_time', new Date(Date.parse(at) - 12 * HOUR).toISOString()).order('candle_time', { ascending: false }).limit(1),
  );
  const close = finite(row?.close);
  return row && close !== null && close > 0 ? { close, at: row.candle_time } : null;
}

export interface StandingSources {
  client: SupabaseLike;
  /** Lyra's own card of an account: each holding at its latest price in their currency, with share splits counted. */
  card: (userId: string) => Promise<ContextCard>;
}

/** The reader's total at the last closing prices, against their path that day. Null when it cannot be worked out. */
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
    const { status, difference } = standingOn(plan, date, cash);
    return { status, difference, dayChange: null, cashOnly: true, source: 'the cash you entered', on: date };
  }

  const source = sourceName(priceSource);
  if (!source) return null;
  const priced = await Promise.all(
    card.holdings.map(async ({ symbol, value, price, priceAsOf, split }) => {
      if (value === null || !price || !priceAsOf) return null;
      const newest: Bar = { close: price, at: priceAsOf };
      // A bar from a day still trading is not a closing price, so the session before it is used.
      const last = closingDay(symbol, newest.at) ? newest : split ? null : await sessionBefore(io.client, symbol, newest.at);
      const on = last && closingDay(symbol, last.at);
      if (!last || !on) return null;
      const before = split ? null : await sessionBefore(io.client, symbol, last.at);
      const was = before && closingDay(symbol, before.at);
      const next = was && tradingDaysBetween(was, on, exchangeOf(symbol)) === 1;
      const now = (value / price) * last.close;
      const moved = next ? (value / price) * (last.close - before.close) : null;
      return { on, value: now, moved: moved !== null && Math.abs(last.close / before!.close - 1) < SPLIT_SHARE ? moved : null };
    }),
  );
  if (priced.some((holding) => holding === null)) return null;
  const all = priced as Array<NonNullable<(typeof priced)[number]>>;
  // Markets can have shut on different days. The older day is the one the total can be vouched for.
  const on = all.map((holding) => holding.on).sort()[0]!;
  const { status, difference } = standingOn(plan, on, all.reduce((sum, holding) => sum + holding.value, 0) + (cash ?? 0));
  // Shares bought that day did not make the whole day's move, and with no day saved the row's own is the latest it can be.
  const throughout = held.every((lot) => (lot.purchase_date ?? lot.created_at ?? '9999').slice(0, 10) < on);
  const whole = throughout && all.every((holding) => holding.on === on && holding.moved !== null);
  return { status, difference, dayChange: whole ? all.reduce((sum, holding) => sum + holding.moved!, 0) : null, source, on };
}
