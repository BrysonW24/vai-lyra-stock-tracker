/**
 * What each trading day did for one ticker: where it opened, its highest and lowest price, where it closed, and how
 * many shares changed hands. For a chart that draws a bar a day.
 *
 * Every figure is the public daily chart's own. None is worked out from another: a day whose open, highest or lowest
 * did not come, or does not fit its close, keeps its close and has no range. Share splits are already taken out by the
 * source; dividends are not put back in.
 *
 * The hourly bars the scanner stores are not used. They cover scanned names only, and hours added up do not make the
 * day: checked on 24 Dec 2026 over a month, the source's own hours gave NVDA a different close on 18 days of 19, and
 * fewer shares traded than the day's figure on all four names tried.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { chartAddress } from '@/lib/market/chart-address';
import { chartIsForAnotherCompany } from '@/lib/market/same-company';
import { isRetired } from '@/lib/retired-symbols';
import { currencyForSymbol } from '@/lib/symbols';
import { dayIn, type DailyBars } from '@/lib/world/compute';
import { QUOTE_SYMBOL_RE } from '@/lib/world/fetch';
import { keepSeconds, lastDayFinished } from './daily-closes';

/** One month, three months or a year, counted back from the last day there is a price for. */
export const DAY_BAR_PERIODS = ['1mo', '3mo', '1y'] as const;
export type DayBarPeriod = (typeof DAY_BAR_PERIODS)[number];
const MONTHS: Record<DayBarPeriod, number> = { '1mo': 1, '3mo': 3, '1y': 12 };

export interface DayBar {
  /** The exchange's own calendar day, YYYY-MM-DD. */
  date: string;
  close: number;
  /** Null when the source did not give all three, or they do not fit the close. Such a day has no bar to draw. */
  range: { open: number; high: number; low: number } | null;
  /** Shares or fund units, where 0 is a real answer. Null when not known, and for anything else: the source counts a coin in dollars and a future in contracts. */
  sharesTraded: number | null;
}

interface YearOfDays {
  days: DayBar[];
  /** What the prices are in; 'unknown' for a unit that is not a currency code, such as London's pence. */
  currency: string;
  /** The day the source first has a price for this name, so a short chart can be told from a new listing. */
  firstTraded: string | null;
  /** False while the last day is still trading or has only just shut: its figures are the day so far. */
  lastDayFinished: boolean;
}

export type DayBarsRead =
  | (YearOfDays & {
      status: 'read';
      /** The first day of the period asked for. `days` starts later when the name is newer than that. */
      from: string;
      /** How many of `days` have no range. All of them means a line can be drawn and bars cannot. */
      daysWithoutRange: number;
    })
  /** The source answered that it has no prices for this name or gave another company's, or Lyra no longer covers it. */
  | { status: 'none' }
  /** The source did not answer usefully. Missing, not empty: nothing is known about the name's prices. */
  | { status: 'unread' };

type Column = Array<number | null> | undefined;

interface ChartBody {
  chart?: {
    result?: Array<{
      timestamp?: Array<number | null>;
      meta?: {
        currency?: string;
        instrumentType?: string;
        firstTradeDate?: number | null;
        exchangeTimezoneName?: string;
        regularMarketPrice?: number;
        regularMarketTime?: number;
        currentTradingPeriod?: { regular?: { start?: number; end?: number } };
      };
      indicators?: { quote?: Array<{ open?: Column; high?: Column; low?: Column; close?: Column; volume?: Column }> };
    }> | null;
  };
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPrice = (value: unknown): value is number => isNumber(value) && value > 0;
/** Seven figures is as fine as the source's own prices are, whatever their size: a coin at 0.000008 does not become 0. */
const tidy = (price: number) => Number(price.toPrecision(7));

function rangeOf(open: unknown, high: unknown, low: unknown, close: number): DayBar['range'] {
  if (!isPrice(open) || !isPrice(high) || !isPrice(low)) return null;
  const range = { open: tidy(open), high: tidy(high), low: tidy(low) };
  const fits = range.high >= Math.max(range.open, close) && range.low <= Math.min(range.open, close);
  return fits ? range : null;
}

/** The days in one chart answer, oldest first and one a day; null when it holds no priced day. */
function parseDays(symbol: string, body: unknown): { bars: DailyBars; year: Omit<YearOfDays, 'lastDayFinished'> } | null {
  const result = (body as ChartBody | null)?.chart?.result?.[0];
  if (!result) return null;
  const meta = result.meta ?? {};
  const timezone = meta.exchangeTimezoneName || 'UTC';
  const quote = result.indicators?.quote?.[0] ?? {};
  const countsShares = meta.instrumentType === 'EQUITY' || meta.instrumentType === 'ETF';
  const trade = isPrice(meta.regularMarketPrice) && isNumber(meta.regularMarketTime) ? { price: meta.regularMarketPrice, time: meta.regularMarketTime } : null;
  const tradeDay = trade && dayIn(trade.time, timezone);

  const byDay = new Map<string, DayBar & { time: number }>();
  (result.timestamp ?? []).forEach((time, i) => {
    if (!isNumber(time)) return;
    const date = dayIn(time, timezone);
    // Around the close the source sends the day's bar before its close is written: the latest trade of that day is its close.
    const given = quote.close?.[i];
    const price = isPrice(given) ? given : trade && date === tradeDay ? trade.price : null;
    if (price === null) return;
    const close = tidy(price);
    const volume = quote.volume?.[i];
    // It can also send the open day twice. The later one is the latest, so it stands.
    byDay.set(date, {
      date,
      close,
      range: rangeOf(quote.open?.[i], quote.high?.[i], quote.low?.[i], close),
      sharesTraded: countsShares && isNumber(volume) && volume >= 0 ? volume : null,
      time,
    });
  });
  // The day's bar has not come at all: its latest price is known, and nothing else about it.
  const newest = [...byDay.keys()].sort().at(-1);
  if (trade && tradeDay && newest && tradeDay > newest) {
    byDay.set(tradeDay, { date: tradeDay, close: tidy(trade.price), range: null, sharesTraded: null, time: trade.time });
  }

  const rows = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length === 0) return null;
  const session = meta.currentTradingPeriod?.regular;
  const period = isNumber(session?.start) && isNumber(session?.end) && session.end > session.start ? { start: session.start, end: session.end } : null;
  return {
    bars: { closes: rows.map((row) => row.close), times: rows.map((row) => row.time), timezone, period },
    year: {
      days: rows.map(({ date, close, range, sharesTraded }) => ({ date, close, range, sharesTraded })),
      currency: currencyForSymbol(symbol, meta.currency),
      firstTraded: isNumber(meta.firstTradeDate) ? dayIn(meta.firstTradeDate, timezone) : null,
    },
  };
}

/** The same day of the month, `months` earlier; the month's last day when it has no such day (31 March back to 28 February). */
function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(day, lastOfMonth))).toISOString().slice(0, 10);
}

function cut(year: YearOfDays, period: DayBarPeriod): DayBarsRead {
  const from = monthsBefore(year.days[year.days.length - 1]!.date, MONTHS[period]);
  const days = year.days.filter((day) => day.date >= from);
  return { ...year, status: 'read', days, from, daysWithoutRange: days.filter((day) => day.range === null).length };
}

/**
 * One ticker's days over a period. Works for any name the public chart carries, scanned or not, as far back as a year.
 * One year is read and kept, and the shorter periods are cut from it, so changing the period does not ask again.
 * A failed read is not kept, so it is tried again. `now` is the clock in milliseconds, passed in by tests.
 */
export async function readDayBars(ticker: string, period: DayBarPeriod, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<DayBarsRead> {
  const symbol = ticker.trim().toUpperCase();
  if (!QUOTE_SYMBOL_RE.test(symbol) || (await isRetired(symbol))) return { status: 'none' };
  const key = `market:day-bars:v1:${symbol}`;
  const kept = await cacheGet<YearOfDays>(key);
  if (kept) return cut(kept, period);
  try {
    const res = await fetchImpl(chartAddress(symbol, 'range=1y&interval=1d'), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    // A 404 is the source's answer that it has nothing under this name. Any other refusal says nothing about the name.
    if (res.status === 404) return { status: 'none' };
    if (!res.ok) return { status: 'unread' };
    const body: unknown = await res.json();
    if (await chartIsForAnotherCompany(symbol, body)) return { status: 'none' };
    const parsed = parseDays(symbol, body);
    if (!parsed) return { status: (body as ChartBody | null)?.chart?.result?.[0]?.meta ? 'none' : 'unread' };
    const seconds = now() / 1000;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: parsed.bars.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const year: YearOfDays = { ...parsed.year, lastDayFinished: lastDayFinished(parsed.bars, day, seconds) };
    await cacheSet(key, year, keepSeconds(parsed.bars, seconds));
    return cut(year, period);
  } catch {
    return { status: 'unread' };
  }
}
