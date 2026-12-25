/**
 * The browser's read of /api/holdings/closes, shared by the pieces of a page. It sends ticker symbols
 * in a POST body, without quantity, price or date, and without the reader's session: these are public closes.
 */
import type { ClosesRange } from '@/lib/market/daily-closes';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';

const TTL_MS = 30 * 60_000;
/** An answer with a day still trading in it is asked for again after this: the server keeps such a series only that long. */
const OPEN_TTL_MS = 5 * 60_000;
/** The route's limit for one request. */
const BATCH = 30;
interface Kept {
  at: number;
  keep: number;
  result: Promise<ClosesBySymbol | null>;
}
const cache = new Map<string, Kept>();

async function post(symbols: string[], range: ClosesRange): Promise<ClosesBySymbol | null> {
  const response = await fetch('/api/holdings/closes', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols, range }),
  });
  return response.ok ? (((await response.json()) as { closes?: ClosesBySymbol }).closes ?? null) : null;
}

/**
 * `key` is holdingsKey(holdings): the held tickers, sorted and joined by commas.
 * Null when the read failed. A failed read, or an answer with no prices for any name, is not kept, so it is tried again.
 */
export function requestHoldingCloses(key: string, range: ClosesRange): Promise<ClosesBySymbol | null> {
  const cacheKey = `${range}:${key}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < hit.keep) return hit.result;
  const symbols = key.split(',').filter(Boolean);
  const batches = Array.from({ length: Math.ceil(symbols.length / BATCH) }, (_, i) => symbols.slice(i * BATCH, (i + 1) * BATCH));
  const kept: Kept = { at: Date.now(), keep: TTL_MS, result: Promise.resolve(null) };
  kept.result = Promise.all(batches.map((batch) => post(batch, range)))
    .then((parts) => (parts.every(Boolean) ? (Object.assign({}, ...parts) as ClosesBySymbol) : null))
    .catch(() => null)
    .then((closes) => {
      if (!closes || !Object.values(closes).some((series) => series?.closes.length)) cache.delete(cacheKey);
      else if (Object.values(closes).some((series) => series?.lastDayFinished === false)) kept.keep = OPEN_TTL_MS;
      return closes;
    });
  cache.set(cacheKey, kept);
  return kept.result;
}
