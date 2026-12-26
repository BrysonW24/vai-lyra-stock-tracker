import { cacheGet, cacheSet } from '@/lib/cache';
import { chartAddress } from '@/lib/market/chart-address';
import { answersForAnotherCompany } from '@/lib/market/same-company';
import { isTickerSymbol } from '@/lib/recent-tickers';
import { NOT_COVERED } from '@/lib/request-quote';
import { isRetired } from '@/lib/retired-symbols';
import { canReadAsxFeed, isAsxSymbol, readAsxQuote } from './eodhd-asx';
import { localDayIso } from '@/lib/local-day';

export interface MarketQuote {
  valid: boolean;
  symbol: string;
  name: string | null;
  price: number | null;
  currency: string | null;
  exchange: string | null;
  changePercent: number | null;
  /** The close of the session before `price`; absent or null when the source gives none. */
  previousClose?: number | null;
  /** ISO instant the price is from, when the source gives one. */
  asOf?: string | null;
  /** Exchange calendar day when the provider supplies a closing price without an instant. */
  sessionDate?: string;
  /**
   * Set when the close for `expectedSession` could not be checked: `price` is the last close that was, under its
   * own `sessionDate`. An older figure, to be said as one.
   */
  olderClose?: { expectedSession: string };
  /** Who the price came from, as the reader is told (the trade card names it). */
  source?: string;
  /** Set when Lyra no longer covers the name: the source was not asked. */
  retired?: boolean;
  /**
   * Set only when the price source answered that it has nothing under this symbol (a 404), for every symbol asked.
   * A source that did not answer (a timeout, a refusal, an error of its own) leaves it unset, so a read that
   * failed is never told as a missing listing.
   */
  notFound?: boolean;
  error?: string;
}

interface YahooMeta {
  symbol?: string;
  currency?: string;
  exchangeName?: string;
  fullExchangeName?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  /** Unix seconds of the price. */
  regularMarketTime?: number;
  shortName?: string;
  longName?: string;
}

interface YahooChart {
  meta?: YahooMeta & { exchangeTimezoneName?: string };
  timestamp?: number[];
  indicators?: { quote?: Array<{ close?: Array<number | null> }> };
}

/** One chart request: the chart, or whether the source answered that it has nothing under the symbol. */
interface ChartRead {
  chart: YahooChart | null;
  /** The source's own "not found" (404). False for a chart, and for a source that did not answer. */
  missing: boolean;
  /** Set when the source answered, but for another company now trading under this ticker. */
  another?: true;
}

/** How far ahead of this machine's clock a price may be stamped before it is not believed. */
const CLOCK_SLACK_MS = 5 * 60_000;

/** A time in Unix seconds that has happened. A price from the future is not a price. */
function isPastStamp(stamp: unknown): stamp is number {
  return typeof stamp === 'number' && Number.isFinite(stamp) && stamp > 0 && stamp * 1000 <= Date.now() + CLOCK_SLACK_MS;
}

/**
 * Whether the answer is for the listing that was asked for. The source can answer one symbol with another
 * company's price, so a different symbol is refused, and so is an ASX name not priced in Australian dollars.
 */
function isListingAsked(chart: YahooChart, symbol: string): boolean {
  const { symbol: answered, currency } = chart.meta ?? {};
  if (answered && answered.toUpperCase() !== symbol) return false;
  return !(isAsxSymbol(symbol) && currency && currency !== 'AUD');
}

async function yahooChart(symbol: string, range: '1d' | '5d'): Promise<ChartRead> {
  try {
    const url = chartAddress(symbol, `range=${range}&interval=1d`);
    // Never Next's saved answer: after its window Next serves the old answer once more, however old,
    // and refreshes behind it, so the first asker after a quiet spell got the last asker's price.
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    // A 404 is the source saying it has nothing under this symbol. A 429, a 5xx or anything else is no answer.
    if (!res.ok) return { chart: null, missing: res.status === 404 };
    const json = (await res.json()) as { chart?: { result?: YahooChart[] } };
    const chart = json.chart?.result?.[0] ?? null;
    if (!chart || !isListingAsked(chart, symbol)) return { chart: null, missing: false };
    return (await answersForAnotherCompany(symbol, chart.meta)) ? { chart: null, missing: false, another: true } : { chart, missing: false };
  } catch {
    // A timeout or a request that never left: no answer either.
    return { chart: null, missing: false };
  }
}

function latestDatedClose(chart: YahooChart, symbol: string): { price: number; sessionDate: string } | null {
  const closes = chart.indicators?.quote?.[0]?.close ?? [];
  const timestamps = chart.timestamp ?? [];
  const zone = chart.meta?.exchangeTimezoneName ?? (symbol.endsWith('.AX') ? 'Australia/Sydney' : 'America/New_York');
  for (let index = Math.min(closes.length, timestamps.length) - 1; index >= 0; index--) {
    const price = closes[index];
    const stamp = timestamps[index];
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || !isPastStamp(stamp)) continue;
    return { price, sessionDate: localDayIso(new Date(stamp * 1000), zone) };
  }
  return null;
}

/** A looked-up price is kept 60 seconds, so a preview is at most a minute behind the source and
 *  Yahoo is asked at most once a minute for a name. The trade-confirm leg (POST /api/trades) uses
 *  lookupMarketQuoteUncached, which asks Yahoo every time (the fetch above is never saved), so a
 *  logged fill price never comes from this cache or any other. */
const QUOTE_TTL_SECONDS = 60;

const notCovered = (symbol: string): MarketQuote => ({
  valid: false, retired: true, symbol, name: null, price: null, currency: null, exchange: null, changePercent: null, error: NOT_COVERED,
});

export async function lookupMarketQuote(rawSymbol: string): Promise<MarketQuote> {
  const raw = rawSymbol.toUpperCase().trim();
  if (!isTickerSymbol(raw)) {
    return { valid: false, symbol: raw, name: null, price: null, currency: null, exchange: null, changePercent: null, error: 'Enter a ticker symbol.' };
  }

  // Before the cache: a quote kept from before the name was retired is not served either.
  if (await isRetired(raw)) return notCovered(raw);

  // Cache (Redis when configured, in-process otherwise). Only VALID quotes are stored -
  // a transient Yahoo failure must not pin "no data" for a real ticker.
  const key = await canReadAsxFeed() ? `quote:asx-enabled:${raw}` : `quote:${raw}`;
  const hit = await cacheGet<MarketQuote>(key);
  if (hit) return hit;
  const quote = await lookupMarketQuoteUncached(raw);
  // Awaited: fire-and-forget writes can be dropped when a serverless instance freezes.
  if (quote.valid) await cacheSet(key, quote, QUOTE_TTL_SECONDS);
  return quote;
}

/** Cache-bypassing lookup for the paths where staleness matters (logging a fill price). */
export async function lookupMarketQuoteUncached(rawIn: string): Promise<MarketQuote> {
  const raw = rawIn.toUpperCase().trim();
  if (!isTickerSymbol(raw)) {
    return { valid: false, symbol: raw, name: null, price: null, currency: null, exchange: null, changePercent: null, error: 'Enter a ticker symbol.' };
  }
  if (await isRetired(raw)) return notCovered(raw);
  let resolved = raw;
  let read = await yahooChart(raw, '1d');
  let chart = read.chart;
  // True only while every symbol asked for came back as one the source has nothing under.
  let missing = read.missing;
  // The ASX listing is tried only when the source has nothing under the bare symbol. When it merely did not
  // answer, ALL would become ALL.AX: another company's price, under the reader's own ticker.
  if (missing && !raw.includes('.')) {
    resolved = `${raw}.AX`;
    if (await isRetired(resolved)) return notCovered(resolved);
    read = await yahooChart(resolved, '1d');
    chart = read.chart;
    missing = missing && read.missing;
  }
  const noPrice = (): MarketQuote => ({
    valid: false, symbol: raw, name: null, price: null, currency: null, exchange: null, changePercent: null,
    error: `No dated market price found for ${raw}.`, ...(missing ? { notFound: true } : {}),
  });
  // The ticker is another company's now. A longer read would only bring more of its prices, so nothing else is asked.
  if (read.another) return noPrice();
  const regularPrice = chart?.meta?.regularMarketPrice;
  const regularTime = chart?.meta?.regularMarketTime;
  const hasDatedRegularPrice = typeof regularPrice === 'number' && Number.isFinite(regularPrice)
    && regularPrice > 0 && isPastStamp(regularTime);
  let close = hasDatedRegularPrice ? null : latestDatedClose(chart ?? {}, resolved);
  if (!hasDatedRegularPrice && !close) {
    const week = await yahooChart(resolved, '5d');
    if (week.another) return noPrice();
    chart = week.chart ?? chart;
    close = latestDatedClose(chart ?? {}, resolved);
  }
  if ((!hasDatedRegularPrice && !close) || !chart?.meta?.currency) {
    if (isAsxSymbol(resolved) && await canReadAsxFeed()) {
      const asxClose = await readAsxQuote(resolved);
      if (asxClose) return asxClose;
    }
    return noPrice();
  }

  const meta = chart.meta;
  const price = hasDatedRegularPrice ? regularPrice : close?.price ?? null;
  // `chartPreviousClose` is the close before the whole chart. That is yesterday's only on a one-day chart with a
  // live price; on the five-day read it is a week old, and a week's move would be told as today's.
  const prev = hasDatedRegularPrice ? meta?.chartPreviousClose ?? null : null;
  const changePercent = hasDatedRegularPrice && price != null && prev !== null && prev !== 0 ? ((price - prev) / prev) * 100 : null;

  return {
    valid: true,
    symbol: meta?.symbol ?? resolved,
    name: meta?.longName ?? meta?.shortName ?? null,
    price,
    currency: meta?.currency ?? null,
    exchange: meta?.fullExchangeName ?? meta?.exchangeName ?? null,
    changePercent,
    previousClose: prev,
    asOf: hasDatedRegularPrice ? new Date(regularTime * 1000).toISOString() : null,
    ...(close ? { sessionDate: close.sessionDate } : {}),
    source: 'Yahoo Finance',
  };
}
