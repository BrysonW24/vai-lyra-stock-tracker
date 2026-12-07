/** The browser's read of /api/holdings/actions, shared by the panels on a page. */
import type { HoldingActions } from '@/lib/market/corporate-actions';

export type ActionsBySymbol = Record<string, HoldingActions | null>;

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; result: Promise<ActionsBySymbol | null> }>();

export function holdingsQuery(holdings: ReadonlyArray<{ symbol: string; purchaseDate?: string | null }>): string {
  return [...new Set(holdings.map((h) => (h.purchaseDate ? `${h.symbol}@${h.purchaseDate}` : h.symbol)))].sort().join(',');
}

/** Null when the read failed; a failed read is not kept, so it is tried again. */
export function requestHoldingActions(query: string): Promise<ActionsBySymbol | null> {
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.result;
  const result = fetch(`/api/holdings/actions?h=${encodeURIComponent(query)}`)
    .then(async (response) => (response.ok ? (((await response.json()) as { actions?: ActionsBySymbol }).actions ?? null) : null))
    .catch(() => null)
    .then((actions) => {
      if (!actions) cache.delete(query);
      return actions;
    });
  cache.set(query, { at: Date.now(), result });
  return result;
}
