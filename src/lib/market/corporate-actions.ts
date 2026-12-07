/**
 * Dividends and splits for one symbol, from Yahoo's price history - the same source that prices the
 * holding. Yahoo lists a dividend once its ex-date is set in the price history, so a date still ahead
 * appears only when Yahoo already carries it; nothing here estimates one. Amounts are per share in
 * today's shares (Yahoo restates them for later splits).
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import type { Split } from '@/lib/holding-splits';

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

/** The close on or just before `day`, restated for later splits, or null. */
export async function readCloseOn(symbol: string, day: string, lastSplit: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const at = Date.parse(`${day}T23:59:59Z`) / 1000;
  if (!SYMBOL_RE.test(symbol) || !Number.isFinite(at)) return null;
  // A later split restates the close again, so it is part of the key.
  const key = `actions:close:${symbol}:${day}:${lastSplit}`;
  const kept = await cacheGet<number>(key);
  if (kept) return kept;
  try {
    const json = (await chart(symbol, at - 10 * DAY_S, at, 'interval=1d', fetchImpl)) as Chart;
    const closes = json.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
    const close = [...closes].reverse().find((value): value is number => typeof value === 'number' && value > 0) ?? null;
    if (close !== null) await cacheSet(key, close, 30 * 86_400);
    return close;
  } catch {
    return null;
  }
}

export interface HoldingActions extends CorporateActions {
  closes: Record<string, number>;
}

/** Actions for each symbol, with the closes needed to read records bought before a split. */
export async function readHoldingActions(
  holdings: ReadonlyArray<{ symbol: string; purchaseDate?: string | null }>,
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, HoldingActions | null>> {
  const symbols = [...new Set(holdings.map((holding) => holding.symbol))];
  const entries = await Promise.all(
    symbols.map(async (symbol) => {
      const actions = await readActions(symbol, nowMs, fetchImpl);
      if (!actions) return [symbol, null] as const;
      const lastSplit = actions.splits.at(-1)?.date;
      const days = holdings.flatMap((h) => (h.symbol === symbol && h.purchaseDate && lastSplit && h.purchaseDate < lastSplit ? [h.purchaseDate] : []));
      const closes: Record<string, number> = {};
      for (const day of new Set(days)) {
        const close = await readCloseOn(symbol, day, lastSplit!, fetchImpl);
        if (close !== null) closes[day] = close;
      }
      return [symbol, { ...actions, closes }] as const;
    }),
  );
  return Object.fromEntries(entries);
}
