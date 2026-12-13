/**
 * The browser's read of /api/holdings/actions, shared by the panels on a page. It sends ticker symbols
 * in a POST body, without quantity, price or date. ASX requests may carry a session for feed access.
 */
import type { HoldingActions } from '@/lib/market/corporate-actions';

export type ActionsBySymbol = Record<string, HoldingActions | null>;

const TTL_MS = 5 * 60_000;
/** The route's limit for one request. */
const BATCH = 30;
const cache = new Map<string, { at: number; result: Promise<ActionsBySymbol | null> }>();

export function holdingsKey(holdings: ReadonlyArray<{ symbol: string }>): string {
  return [...new Set(holdings.map((h) => h.symbol))].sort().join(',');
}

async function post(symbols: string[], account: boolean): Promise<ActionsBySymbol | null> {
  const response = await fetch('/api/holdings/actions', {
    method: 'POST',
    credentials: account && symbols.some((symbol) => symbol.endsWith('.AX')) ? 'same-origin' : 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols }),
  });
  return response.ok ? (((await response.json()) as { actions?: ActionsBySymbol }).actions ?? null) : null;
}

/** Null when the read failed; a failed read is not kept, so it is tried again. */
export function requestHoldingActions(key: string, account = false): Promise<ActionsBySymbol | null> {
  const cacheKey = account ? `account:${key}` : key;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.result;
  const symbols = key.split(',').filter(Boolean);
  const batches = Array.from({ length: Math.ceil(symbols.length / BATCH) }, (_, i) => symbols.slice(i * BATCH, (i + 1) * BATCH));
  const result = Promise.all(batches.map((symbols) => post(symbols, account)))
    .then((parts) => (parts.every(Boolean) ? (Object.assign({}, ...parts) as ActionsBySymbol) : null))
    .catch(() => null)
    .then((actions) => {
      if (!actions) cache.delete(cacheKey);
      return actions;
    });
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}
