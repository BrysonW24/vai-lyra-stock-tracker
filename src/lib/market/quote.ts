import { cacheGet, cacheSet } from '@/lib/cache';
import { NOT_COVERED } from '@/lib/request-quote';
import { isRetired } from '@/lib/retired-symbols';
import { canReadAsxFeed, isAsxSymbol, readAsxQuote } from './eodhd-asx';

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
  /** Who the price came from, as the reader is told (the trade card names it). */
  source?: string;
  /** Set when Lyra no longer covers the name: the source was not asked. */
  retired?: boolean;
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

async function lookupYahoo(symbol: string): Promise<YahooMeta | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      next: { revalidate: 300 },
      // The dashboard prices unscanned holdings through here, so a hung source must not hang a page.
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { chart?: { result?: Array<{ meta?: YahooMeta }> } };
    const meta = json?.chart?.result?.[0]?.meta;
    return meta && meta.regularMarketPrice != null ? meta : null;
  } catch {
    return null;
  }
}

/** 60s bounds preview staleness. The trade-confirm leg (POST /api/trades) deliberately uses
 *  lookupMarketQuoteUncached so a logged fill price never comes from this cache - though it
 *  still rides the Yahoo fetch's pre-existing `next: { revalidate: 300 }` window above. */
const QUOTE_TTL_SECONDS = 60;

const notCovered = (symbol: string): MarketQuote => ({
  valid: false, retired: true, symbol, name: null, price: null, currency: null, exchange: null, changePercent: null, error: NOT_COVERED,
});

export async function lookupMarketQuote(rawSymbol: string): Promise<MarketQuote> {
  const raw = rawSymbol.toUpperCase().trim();
  if (!raw || !/^[A-Z0-9.\-]{1,12}$/.test(raw)) {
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
  if (!raw || !/^[A-Z0-9.\-]{1,12}$/.test(raw)) {
    return { valid: false, symbol: raw, name: null, price: null, currency: null, exchange: null, changePercent: null, error: 'Enter a ticker symbol.' };
  }
  if (await isRetired(raw)) return notCovered(raw);
  let resolved = raw;
  let meta = await lookupYahoo(raw);
  if (!meta && !raw.includes('.')) {
    resolved = `${raw}.AX`;
    meta = await lookupYahoo(resolved);
  }
  if (!meta && isAsxSymbol(resolved) && await canReadAsxFeed()) {
    const close = await readAsxQuote(resolved);
    if (close) return close;
  }

  if (!meta) {
    return { valid: false, symbol: raw, name: null, price: null, currency: null, exchange: null, changePercent: null, error: `No market data found for ${raw}.` };
  }

  const price = meta.regularMarketPrice ?? null;
  const prev = meta.chartPreviousClose ?? null;
  const changePercent = price != null && prev != null && prev !== 0 ? ((price - prev) / prev) * 100 : null;

  return {
    valid: true,
    symbol: meta.symbol ?? resolved,
    name: meta.longName ?? meta.shortName ?? null,
    price,
    currency: meta.currency ?? null,
    exchange: meta.fullExchangeName ?? meta.exchangeName ?? null,
    changePercent,
    previousClose: prev,
    asOf: typeof meta.regularMarketTime === 'number' ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    source: 'Yahoo Finance',
  };
}
