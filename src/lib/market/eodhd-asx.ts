import { cacheGet, cacheSet, upstashCommand } from '@/lib/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { cache } from 'react';
import { localDayIso } from '@/lib/local-day';
import type { UniverseTicker } from '@/lib/universe';
import type { MarketQuote } from './quote';
import type { HoldingActions } from './corporate-actions';
import { asxCloseWindow, assessAsxCloses, type AsxCloses } from './asx-close';

const SYMBOL = /^[A-Z0-9-]{1,9}\.AX$/;
export const EODHD_ASX_SOURCE = 'EODHD · ASX';
const DAY_MS = 86_400_000;

export function asxFeedEnabled(): boolean {
  return process.env.ENABLE_EODHD_ASX?.trim() === 'true' && Boolean(process.env.EODHD_API_KEY?.trim());
}

/** The licensed feed is only for authenticated Lyra accounts. Solo retains its existing sources. */
export const canReadAsxFeed = cache(async () => {
  if (!asxFeedEnabled()) return false;
  try {
    const supabase = await createSupabaseServerClient();
    return Boolean((await supabase?.auth.getUser())?.data.user);
  } catch {
    return false;
  }
});

export function isAsxSymbol(symbol: string): boolean {
  return SYMBOL.test(symbol);
}

function finitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function providerSymbol(symbol: string): string {
  return `${symbol.slice(0, -3)}.AU`;
}

// EODHD resets its plan allowance at midnight GMT. Count calls atomically across Vercel instances.
let localBudget = { day: '', used: 0 };
async function reserveCalls(cost: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const configured = Number(process.env.EODHD_ASX_DAILY_CALLS || 20);
  const limit = Number.isSafeInteger(configured) && configured > 0 ? configured : 20;
  try {
    const count = await upstashCommand([
      'EVAL',
      'local n=tonumber(redis.call("GET",KEYS[1]) or "0"); local c=tonumber(ARGV[1]); if n+c>tonumber(ARGV[2]) then return 0 end; redis.call("SET",KEYS[1],n+c,"EX",172800); return 1',
      1, `lyra:eodhd:asx:budget:${day}`, cost, limit,
    ]);
    if (count !== null) return Number(count) === 1;
    if (process.env.VERCEL) return false; // A deployed feed needs its shared budget store.
  } catch {
    return false;
  }
  if (localBudget.day !== day) localBudget = { day, used: 0 };
  if (localBudget.used + cost > limit) return false;
  localBudget.used += cost;
  return true;
}

async function read<T>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  if (!asxFeedEnabled() || !(await reserveCalls(path.startsWith('fundamentals/') ? 10 : 1))) return null;
  const url = new URL(`https://eodhd.com/api/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('fmt', 'json');
  url.searchParams.set('api_token', process.env.EODHD_API_KEY!.trim());
  try {
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000) });
    return response.ok ? (await response.json()) as T : null;
  } catch {
    // Errors may include the request URL and its token. They never leave this adapter.
    return null;
  }
}

let directoryJob: Promise<UniverseTicker[]> | undefined;

export async function readAsxDirectory(): Promise<UniverseTicker[]> {
  if (!asxFeedEnabled()) return [];
  const key = 'eodhd:asx:directory:v1';
  const kept = await cacheGet<UniverseTicker[]>(key);
  if (kept) return kept;
  directoryJob ??= (async () => {
    const rows = await read<Array<{ Code?: string; Name?: string; Currency?: string }>>('exchange-symbol-list/AU');
    if (!Array.isArray(rows)) return [];
    const stocks = rows.flatMap((row): UniverseTicker[] => {
      const symbol = `${typeof row?.Code === 'string' ? row.Code.trim().toUpperCase() : ''}.AX`;
      return isAsxSymbol(symbol) && row.Currency === 'AUD' && typeof row.Name === 'string' && row.Name.trim()
        ? [{ symbol, name: row.Name.trim(), exchange: 'ASX', currency: 'AUD' }]
        : [];
    });
    if (stocks.length) await cacheSet(key, stocks, 86_400);
    return stocks;
  })().finally(() => { directoryJob = undefined; });
  return directoryJob;
}

interface Close {
  date: string;
  close: number;
}

async function readCloses(symbol: string, from: string, to: string): Promise<Close[] | null> {
  const rows = await read<Close[]>(`eod/${providerSymbol(symbol)}`, { from, to, period: 'd' });
  if (!Array.isArray(rows)) return null;
  return rows.filter((row) => validDay(row?.date) && row.date >= from && row.date <= to && finitePositive(row.close))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** A checked pair of closes outlives a long weekend, so a failed refresh still has something dated to show. */
const CHECKED_KEEP_SECONDS = 8 * 86_400;
/** How long a refused reply stands before the provider is asked again: reloads must not spend the day's calls. */
const RETRY_SECONDS = 1_800;
const checkedKey = (symbol: string) => `eodhd:asx:checked:v1:${symbol}`;

function quoteOf(symbol: string, name: string | null, closes: AsxCloses): MarketQuote {
  return {
    valid: true, symbol, name, price: closes.latest.close, previousClose: closes.prior.close, currency: 'AUD', exchange: 'ASX',
    changePercent: null, sessionDate: closes.latest.session, source: EODHD_ASX_SOURCE,
  };
}

/**
 * The latest ASX close with the close of the session just before it, so the two make one day's move. A reply
 * that does not hold exactly those two sessions is refused; the last pair that was checked is then given
 * under its own date and marked `olderClose`, never the refused figures.
 */
export async function readAsxQuote(symbol: string, now = new Date()): Promise<MarketQuote | null> {
  if (!asxFeedEnabled() || !isAsxSymbol(symbol)) return null;
  const listing = (await readAsxDirectory()).find((row) => row.symbol === symbol);
  if (!listing) return null;
  const window = asxCloseWindow(now);
  if (!window) return null;
  // A morning read expects yesterday's close; from 6 pm Sydney the day's own. Each slot is read once.
  const key = `eodhd:asx:close:v3:${symbol}:${window.day}:${window.slot}`;
  const kept = await cacheGet<MarketQuote>(key);
  if (kept) return kept;
  const last = await cacheGet<AsxCloses>(checkedKey(symbol));
  if (!(await cacheGet<string>(`${key}:refused`))) {
    const rows = await read<unknown>(`eod/${providerSymbol(symbol)}`, { from: window.previous, to: window.session, period: 'd' });
    const result = assessAsxCloses(symbol, window, rows, now.toISOString(), last);
    if ('closes' in result) {
      const quote = quoteOf(symbol, listing.name, result.closes);
      await cacheSet(checkedKey(symbol), result.closes, CHECKED_KEEP_SECONDS);
      await cacheSet(key, quote, 86_400);
      return quote;
    }
    await cacheSet(`${key}:refused`, result.refused, RETRY_SECONDS);
  }
  if (!last || last.symbol !== symbol || last.latest.session > window.session) return null;
  const quote = quoteOf(symbol, listing.name, last);
  return last.latest.session === window.session ? quote : { ...quote, olderClose: { expectedSession: window.session } };
}

export interface AsxFundamentals {
  sector: string | null;
  industry: string | null;
  trailingPE: number | null;
  readAt: string;
}

export async function readAsxFundamentals(symbol: string): Promise<AsxFundamentals | null> {
  if (!asxFeedEnabled() || !isAsxSymbol(symbol)) return null;
  if (process.env.EODHD_ASX_FUNDAMENTALS !== 'true') return null;
  const key = `eodhd:asx:fundamentals:v1:${symbol}`;
  const kept = await cacheGet<AsxFundamentals>(key);
  if (kept) return kept;
  const data = await read<{ General?: { Sector?: string; Industry?: string }; Highlights?: { PERatio?: number } }>(
    `fundamentals/${providerSymbol(symbol)}`,
  );
  if (!data?.General) return null;
  const fundamentals = {
    sector: typeof data.General.Sector === 'string' ? data.General.Sector.trim() || null : null,
    industry: typeof data.General.Industry === 'string' ? data.General.Industry.trim() || null : null,
    trailingPE: finitePositive(data.Highlights?.PERatio) ? data.Highlights.PERatio : null,
    readAt: new Date().toISOString(),
  };
  await cacheSet(key, fundamentals, 86_400);
  return fundamentals;
}

/** `splitsFrom`, in milliseconds: an answer kept from before that moment is asked for again. */
export async function readAsxActions(symbol: string, nowMs: number, splitsFrom = 0): Promise<HoldingActions | null> {
  if (!asxFeedEnabled() || !isAsxSymbol(symbol)) return null;
  if (process.env.EODHD_ASX_FULL_HISTORY !== 'true') return null;
  const key = `eodhd:asx:actions:v1:${symbol}`;
  const kept = await cacheGet<HoldingActions>(key);
  if (kept && (splitsFrom <= 0 || Date.parse(kept.readAt) >= splitsFrom)) return kept;
  const from = localDayIso(new Date(nowMs - 3653 * DAY_MS));
  const today = localDayIso(new Date(nowMs));
  const [dividendRows, splitRows] = await Promise.all([
    read<Array<{ date: string; value: number; currency: string }>>(`div/${providerSymbol(symbol)}`, {
      from, to: localDayIso(new Date(nowMs + 120 * DAY_MS)),
    }),
    read<Array<{ date: string; split: string }>>(`splits/${providerSymbol(symbol)}`, { from, to: today }),
  ]);
  if (!Array.isArray(dividendRows) || !Array.isArray(splitRows)) return null;
  // A non-AUD payment cannot be shown as AUD by the existing holding contract.
  if (dividendRows.some((row) => !validDay(row?.date) || row.currency !== 'AUD' || !finitePositive(row.value))) return null;
  const dividends = dividendRows.map((row) => ({ exDate: row.date, amount: row.value }))
    .sort((a, b) => a.exDate.localeCompare(b.exDate));
  const splits: HoldingActions['splits'] = [];
  for (const row of splitRows) {
    const ratio = typeof row?.split === 'string' ? /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(row.split) : null;
    if (!validDay(row?.date) || !ratio || !finitePositive(Number(ratio[1])) || !finitePositive(Number(ratio[2]))) return null;
    if (row.date <= today) splits.push({ date: row.date, factor: Number(ratio[1]) / Number(ratio[2]), label: `${ratio[1]}-for-${ratio[2]}` });
  }
  splits.sort((a, b) => a.date.localeCompare(b.date));
  const lastSplit = splits.at(-1);
  const history = lastSplit ? await readCloses(symbol, from, lastSplit.date) : [];
  if (!history || (lastSplit && !history.length)) return null;
  // The existing holding reconciliation expects closes in today's share units, without dividend adjustment.
  const closes = Object.fromEntries(history.map(({ date, close }) => [
    date, close / splits.reduce((factor, split) => date < split.date ? factor * split.factor : factor, 1),
  ]));
  const actions = { dividends, splits, closes, currency: 'AUD', readAt: new Date(nowMs).toISOString(), provider: EODHD_ASX_SOURCE };
  await cacheSet(key, actions, 86_400);
  return actions;
}
