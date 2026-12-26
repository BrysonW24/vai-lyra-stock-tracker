/**
 * Dividends and splits for one symbol, from Yahoo's price history - the same source that prices the
 * holding. Yahoo lists a dividend once its ex-date is set in the price history, so a date still ahead
 * appears only when Yahoo already carries it; nothing here estimates one. Amounts are per share in
 * today's shares (Yahoo restates them for later splits).
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { chartAddress } from '@/lib/market/chart-address';
import { chartIsForAnotherCompany } from '@/lib/market/same-company';
import { isTickerSymbol } from '@/lib/recent-tickers';
import { env } from '@/lib/env';
import type { Split } from '@/lib/holding-splits';
import { sourceKind, type SourceKind } from './holding-kind';
import { canReadAsxFeed, isAsxSymbol, readAsxActions } from './eodhd-asx';

export interface Dividend {
  exDate: string;
  amount: number;
}

export interface CorporateActions {
  currency: string | null;
  /** A company or a fund, as the price source has it. Left out when it does not say (lib/market/holding-kind.ts). */
  kind?: SourceKind;
  /** Oldest first. */
  dividends: Dividend[];
  splits: Split[];
  readAt: string;
  /** Where the dividends came from: the nightly stored rows, or a live read of the price history. */
  source?: 'stored' | 'live';
  /** False when the dividends are the stored rows and the live read for splits failed. */
  splitsKnown?: boolean;
  /** When the splits were read, where that is not `readAt`: stored dividends can be days older than the splits beside them. */
  splitsReadAt?: string;
  provider?: string;
}

const DAY_S = 86_400;
const TTL_SECONDS = 6 * 3_600;
const TIMEOUT_MS = 6_000;
/** Splits are looked for this far back; a dividend date may sit this far ahead. */
const BACK_DAYS = 3_653;
const AHEAD_DAYS = 120;

interface Chart {
  chart?: {
    result?: Array<{
      meta?: { currency?: string; exchangeTimezoneName?: string; instrumentType?: string; longName?: string; shortName?: string };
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
  const kind = sourceKind(result.meta);
  return {
    currency: result.meta.currency ?? null,
    ...(kind ? { kind } : {}),
    dividends: dividends.sort((a, b) => a.exDate.localeCompare(b.exDate)),
    splits: splits.sort((a, b) => a.date.localeCompare(b.date)),
    readAt,
  };
}

/**
 * Whether a kept answer's splits were read at or after a moment. An answer is kept for hours, and a split takes effect
 * at the open, so one kept from before the open does not know that day's. From 0 any kept answer will do.
 */
export function splitsReadSince(kept: Pick<CorporateActions, 'readAt' | 'source' | 'splitsReadAt'>, from: number): boolean {
  // Stored dividends kept with no time for the splits beside them: when those were read is not known.
  const readAt = kept.splitsReadAt ?? (kept.source === 'stored' ? undefined : kept.readAt);
  return from <= 0 || (readAt !== undefined && Date.parse(readAt) >= from);
}

async function chart(symbol: string, from: number, to: number, query: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(chartAddress(symbol, `period1=${Math.floor(from)}&period2=${Math.floor(to)}&${query}`), {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`yahoo ${res.status}`);
  return res.json();
}

interface StoredRow {
  ex_date: string;
  amount: number | string;
  currency: string | null;
  read_at: string;
}

/** A stored read older than this is topped up from the live source (the nightly job missed it). */
const STORED_FRESH_DAYS = 4;
const STORED_TIMEOUT_MS = 3_000;

/**
 * The dividends the nightly job (workers/dividends, table `dividends`) already wrote for this name,
 * oldest first, with the time they were read. Null when there is no database, no table yet, no row for
 * the name, or the read failed - then the caller reads live, exactly as before.
 */
export async function readStoredDividends(
  symbol: string,
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
): Promise<{ currency: string | null; dividends: Dividend[]; readAt: string } | null> {
  if (!url || !key || !isTickerSymbol(symbol)) return null;
  const since = new Date(nowMs - BACK_DAYS * DAY_S * 1000).toISOString().slice(0, 10);
  try {
    const res = await fetchImpl(
      `${url}/rest/v1/dividends?select=ex_date,amount,currency,read_at&symbol=eq.${encodeURIComponent(symbol)}&ex_date=gte.${since}&order=ex_date.asc&limit=500`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(STORED_TIMEOUT_MS) },
    );
    if (!res.ok) return null;
    const rows = ((await res.json()) as StoredRow[]).filter((row) => Number(row.amount) > 0 && typeof row.ex_date === 'string');
    if (!rows.length) return null;
    return {
      currency: rows.find((row) => row.currency)?.currency ?? null,
      dividends: rows.map((row) => ({ exDate: row.ex_date, amount: Number(row.amount) })),
      readAt: rows.map((row) => row.read_at).sort().at(-1)!,
    };
  } catch {
    return null;
  }
}

/** Splits, and whether it is a company or a fund, from the price history; null when the source did not answer, 'another' when it answered for another company. */
async function readSplits(symbol: string, nowMs: number, fetchImpl: typeof fetch): Promise<Pick<CorporateActions, 'splits' | 'kind'> | null | 'another'> {
  try {
    const now = nowMs / 1000;
    const answer = await chart(symbol, now - BACK_DAYS * DAY_S, now, 'interval=1mo&events=splits', fetchImpl);
    if (await chartIsForAnotherCompany(symbol, answer)) return 'another';
    const parsed = parseActions(answer, new Date(nowMs).toISOString());
    return parsed && { splits: parsed.splits, ...(parsed.kind ? { kind: parsed.kind } : {}) };
  } catch {
    return null;
  }
}

/**
 * Null when neither the stored rows nor the source answered - never an empty list, which would read as
 * "none". The stored rows come first (with the day they were read); the live read is only the fall-back
 * for a name with no stored row, or a stored read more than a few days old. Null too when the ticker is another
 * company's now, stored rows or not: they may be its dividends, and its splits would restate a holding wrongly.
 */
export async function readActions(symbol: string, nowMs: number = Date.now(), fetchImpl: typeof fetch = fetch, splitsFrom = 0): Promise<CorporateActions | null> {
  if (!isTickerSymbol(symbol)) return null;
  if (process.env.EODHD_ASX_FULL_HISTORY === 'true' && isAsxSymbol(symbol) && await canReadAsxFeed()) return readAsxActions(symbol, nowMs, splitsFrom);
  // v3: an answer kept before it carried `kind` would leave every company unknown for six hours.
  const key = `actions:v3:${symbol}`;
  const kept = await cacheGet<CorporateActions>(key);
  // `splitsFrom` is a moment, in milliseconds: a kept answer whose splits were read before it is asked for again.
  if (kept && splitsReadSince(kept, splitsFrom)) return kept;
  const stored = await readStoredDividends(symbol, nowMs, fetchImpl);
  const fresh = stored !== null && nowMs - Date.parse(stored.readAt) < STORED_FRESH_DAYS * DAY_S * 1000;
  if (stored && fresh) {
    const read = await readSplits(symbol, nowMs, fetchImpl);
    if (read === 'another') return null;
    const result: CorporateActions = { ...stored, ...(read ?? { splits: [], splitsKnown: false }), source: 'stored' };
    // Only a complete answer is kept: a failed splits read must not be pinned for six hours.
    if (read) await cacheSet(key, { ...result, splitsReadAt: new Date(nowMs).toISOString() }, TTL_SECONDS);
    return result;
  }
  try {
    const now = nowMs / 1000;
    const answer = await chart(symbol, now - BACK_DAYS * DAY_S, now + AHEAD_DAYS * DAY_S, 'interval=1mo&events=div%2Csplits', fetchImpl);
    if (await chartIsForAnotherCompany(symbol, answer)) return null;
    const parsed = parseActions(answer, new Date(nowMs).toISOString());
    if (parsed) {
      const live: CorporateActions = { ...parsed, source: 'live' };
      await cacheSet(key, live, TTL_SECONDS);
      return live;
    }
    return stored ? { ...stored, splits: [], source: 'stored', splitsKnown: false } : null;
  } catch {
    // The live read failed: an old stored read is still better than nothing, and it carries its date.
    return stored ? { ...stored, splits: [], source: 'stored', splitsKnown: false } : null;
  }
}

/** Daily closes up to the last split, restated for it, by exchange day. Empty when the source failed or answered for another company. */
async function readCloses(symbol: string, lastSplit: string, nowMs: number, fetchImpl: typeof fetch): Promise<Record<string, number>> {
  // A later split restates every close again, so it is part of the key.
  const key = `actions:closes:${symbol}:${lastSplit}`;
  const kept = await cacheGet<Record<string, number>>(key);
  if (kept) return kept;
  try {
    const to = Date.parse(`${lastSplit}T23:59:59Z`) / 1000;
    const json = (await chart(symbol, nowMs / 1000 - BACK_DAYS * DAY_S, to, 'interval=1d', fetchImpl)) as Chart;
    if (await chartIsForAnotherCompany(symbol, json)) return {};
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
 * is compared against these where the record already is. `splitsFrom` is as in `readActions`.
 */
export async function readHoldingActions(
  symbols: ReadonlyArray<string>,
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  splitsFrom = 0,
): Promise<Record<string, HoldingActions | null>> {
  const entries = await Promise.all(
    [...new Set(symbols)].map(async (symbol) => {
      if (process.env.EODHD_ASX_FULL_HISTORY === 'true' && isAsxSymbol(symbol) && await canReadAsxFeed()) return [symbol, await readAsxActions(symbol, nowMs, splitsFrom)] as const;
      const actions = await readActions(symbol, nowMs, fetchImpl, splitsFrom);
      if (!actions) return [symbol, null] as const;
      const lastSplit = actions.splits.at(-1)?.date;
      return [symbol, { ...actions, closes: lastSplit ? await readCloses(symbol, lastSplit, nowMs, fetchImpl) : {} }] as const;
    }),
  );
  return Object.fromEntries(entries);
}
