/**
 * The browser's read of /api/holdings/closes, shared by the pieces of a page. It sends ticker symbols
 * in a POST body, without quantity, price or date, and without the reader's session: these are public closes.
 */
import type { ClosesRange } from '@/lib/market/daily-closes';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';

const TTL_MS = 30 * 60_000;
/** The route's limit for one request. */
const BATCH = 30;
const cache = new Map<string, { at: number; result: Promise<ClosesBySymbol | null> }>();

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
 * Null when the read failed; a failed read is not kept, so it is tried again.
 */
export function requestHoldingCloses(key: string, range: ClosesRange): Promise<ClosesBySymbol | null> {
  const cacheKey = `${range}:${key}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.result;
  const symbols = key.split(',').filter(Boolean);
  const batches = Array.from({ length: Math.ceil(symbols.length / BATCH) }, (_, i) => symbols.slice(i * BATCH, (i + 1) * BATCH));
  const result = Promise.all(batches.map((batch) => post(batch, range)))
    .then((parts) => (parts.every(Boolean) ? (Object.assign({}, ...parts) as ClosesBySymbol) : null))
    .catch(() => null)
    .then((closes) => {
      if (!closes) cache.delete(cacheKey);
      return closes;
    });
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}
