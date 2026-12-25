/**
 * The "goes ex-dividend" notices in market_events, as a screen may show them. A ticker outlives its company, and a
 * notice is written from a saved dividend, so each one's ticker is checked when it is read: another company's is left
 * out, and one that could not be checked says so. Nothing is deleted, so a wrong refusal puts itself right on the
 * next read. SERVER ONLY.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { chartAddress } from '@/lib/market/chart-address';
import { companyBehind } from '@/lib/market/same-company';

const PREFIX = 'ex-dividend:';
const TIMEOUT_MS = 3_000;
const KEEP_SECONDS = 3_600;

async function check(symbol: string): Promise<'same' | 'another' | 'unread'> {
  const key = `ex-dividend-company:${symbol}`;
  if (await cacheGet<string>(key)) return 'same';
  try {
    const res = await fetch(chartAddress(symbol, 'range=5d&interval=1d'), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return 'unread';
    const answer = (await res.json()) as { chart?: { result?: Array<{ meta?: { longName?: string; shortName?: string } }> | null } } | null;
    const found = await companyBehind(symbol, answer?.chart?.result?.[0]?.meta);
    // Only a pass is kept. A refusal is asked again, so the notice is back as soon as the right company is.
    if (found === 'same') await cacheSet(key, 'same', KEEP_SECONDS);
    return found;
  } catch {
    return 'unread';
  }
}

/** The rows a screen may show, in their order. Rows that are not ex-dividend notices pass through and ask nothing. */
export async function checkedNotices<T extends object>(rows: T[]): Promise<Array<T & { company_check?: 'unread' }>> {
  const tickerOf = (row: T) => {
    const subject = 'subject' in row ? row.subject : null;
    return typeof subject === 'string' && subject.startsWith(PREFIX) ? subject.slice(PREFIX.length) : null;
  };
  const tickers = [...new Set(rows.flatMap((row) => tickerOf(row) ?? []))];
  const found = new Map(await Promise.all(tickers.map(async (ticker) => [ticker, await check(ticker)] as const)));
  return rows.flatMap((row) => {
    const answer = found.get(tickerOf(row) ?? '');
    if (answer === 'another') return [];
    return [answer === 'unread' ? { ...row, company_check: 'unread' as const } : row];
  });
}
