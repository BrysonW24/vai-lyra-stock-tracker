/**
 * Dividends and splits for one symbol, from Yahoo's price history - the same source that prices the
 * holding. Yahoo lists a dividend once its ex-date is set in the price history, so a date still ahead
 * appears only when Yahoo already carries it; nothing here estimates one. Amounts are per share in
 * today's shares (Yahoo restates them for later splits).
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import type { Split } from '@/lib/holding-splits';
import { canReadAsxFeed, isAsxSymbol, readAsxActions } from './eodhd-asx';

export interface Dividend {
  exDate: string;
  amount: number;
}

export interface CorporateActions {
  currency: string | null;
  /** Oldest first. */
  dividends: Dividend[];
  splits: Split[];
  readAt: string;
  source?: string;
}

const CHART = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const SYMBOL_RE = /^[A-Z0-9.\-]{1,12}$/;
const DAY_S = 86_400;
const TTL_SECONDS = 6 * 3_600;
const TIMEOUT_MS = 6_000;
/** Splits are looked for this far back; a dividend date may sit this far ahead. */
const BACK_DAYS = 3_653;
const AHEAD_DAYS = 120;

interface Chart {
  chart?: {
    result?: Array<{
      meta?: { currency?: string; exchangeTimezoneName?: string };
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      events?: {
        dividends?: Record<string, { date?: number; amount?: number }>;
        splits?: Record<string, { date?: number; numerator?: number; denominator?: number }>;
      };
    }>;
  };
}

function dayIn(epochSeconds: number, timezone: string | undefined): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(epochSeconds * 1000));
}

/** Exported for tests. Null for a response that is not a chart. */
export function parseActions(json: unknown, readAt: string): CorporateActions | null {
  const result = (json as Chart | null)?.chart?.result?.[0];
  if (!result?.meta) return null;
  const zone = result.meta.exchangeTimezoneName;
  const dividends = Object.values(result.events?.dividends ?? {}).flatMap((event) =>
    typeof event.date === 'number' && typeof event.amount === 'number' && event.amount > 0 ? [{ exDate: dayIn(event.date, zone), amount: event.amount }] : [],
  );
  const splits = Object.values(result.events?.splits ?? {}).flatMap(({ date, numerator, denominator }) =>
    typeof date === 'number' && numerator && denominator && numerator > 0 && denominator > 0
      ? [{ date: dayIn(date, zone), factor: numerator / denominator, label: `${numerator}-for-${denominator}` }]
      : [],
  );
  return {
    currency: result.meta.currency ?? null,
    dividends: dividends.sort((a, b) => a.exDate.localeCompare(b.exDate)),
    splits: splits.sort((a, b) => a.date.localeCompare(b.date)),
    readAt,
  };
}

async function chart(symbol: string, from: number, to: number, query: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(`${CHART}${encodeURIComponent(symbol)}?period1=${Math.floor(from)}&period2=${Math.floor(to)}&${query}`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`yahoo ${res.status}`);
  return res.json();
}

/** Null when the source did not answer - never an empty list, which would read as "none". */
export async function readActions(symbol: string, nowMs: number = Date.now(), fetchImpl: typeof fetch = fetch): Promise<CorporateActions | null> {
  if (!SYMBOL_RE.test(symbol)) return null;
  if (process.env.EODHD_ASX_FULL_HISTORY === 'true' && isAsxSymbol(symbol) && await canReadAsxFeed()) return readAsxActions(symbol, nowMs);
  const key = `actions:v1:${symbol}`;
  const kept = await cacheGet<CorporateActions>(key);
  if (kept) return kept;
  try {
    const now = nowMs / 1000;
    const parsed = parseActions(await chart(symbol, now - BACK_DAYS * DAY_S, now + AHEAD_DAYS * DAY_S, 'interval=1mo&events=div%2Csplits', fetchImpl), new Date(nowMs).toISOString());
    if (parsed) await cacheSet(key, parsed, TTL_SECONDS);
    return parsed;
  } catch {
    return null;
  }
}

/** Daily closes up to the last split, restated for it, by exchange day. Empty when the source failed. */
async function readCloses(symbol: string, lastSplit: string, nowMs: number, fetchImpl: typeof fetch): Promise<Record<string, number>> {
  // A later split restates every close again, so it is part of the key.
  const key = `actions:closes:${symbol}:${lastSplit}`;
  const kept = await cacheGet<Record<string, number>>(key);
  if (kept) return kept;
  try {
    const to = Date.parse(`${lastSplit}T23:59:59Z`) / 1000;
    const json = (await chart(symbol, nowMs / 1000 - BACK_DAYS * DAY_S, to, 'interval=1d', fetchImpl)) as Chart;
    const result = json.chart?.result?.[0];
    const closes: Record<string, number> = {};
    result?.timestamp?.forEach((at, index) => {
      const close = result.indicators?.quote?.[0]?.close?.[index];
      if (typeof close === 'number' && close > 0) closes[dayIn(at, result.meta?.exchangeTimezoneName)] = Number(close.toFixed(4));
    });
    if (Object.keys(closes).length) await cacheSet(key, closes, TTL_SECONDS);
    return closes;
  } catch {
    return {};
  }
}

export interface HoldingActions extends CorporateActions {
  /** For a symbol that has split: its daily closes, so a record can be read on the reader's device. */
  closes: Record<string, number>;
}

/**
 * Actions for each symbol over a fixed window. It is told symbols only: what a reader paid, and when,
 * is compared against these where the record already is.
 */
export async function readHoldingActions(
  symbols: ReadonlyArray<string>,
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, HoldingActions | null>> {
  const entries = await Promise.all(
    [...new Set(symbols)].map(async (symbol) => {
      if (process.env.EODHD_ASX_FULL_HISTORY === 'true' && isAsxSymbol(symbol) && await canReadAsxFeed()) return [symbol, await readAsxActions(symbol, nowMs)] as const;
      const actions = await readActions(symbol, nowMs, fetchImpl);
      if (!actions) return [symbol, null] as const;
      const lastSplit = actions.splits.at(-1)?.date;
      return [symbol, { ...actions, closes: lastSplit ? await readCloses(symbol, lastSplit, nowMs, fetchImpl) : {} }] as const;
    }),
  );
  return Object.fromEntries(entries);
}
