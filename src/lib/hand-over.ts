/**
 * What one page hands the next when a link is followed, such as the stock "Log a trade" was tapped on. It goes
 * through this tab's session storage and never the address: what a person holds or trades is their own, and an
 * address is kept in history, in logs and in anything it is pasted into. It is read once, so going back to the page
 * later, or reloading it, starts clean.
 */
export type HandOver = 'trade' | 'holding' | 'purchase-date' | 'edit-holding' | 'trade-check';

const KEY = 'lyra.hand-over.';
/** A link that was never followed through must not open a form on some later visit. */
const GOOD_FOR_MS = 2 * 60_000;

export function handOver(to: HandOver, symbol: string, now: number = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY + to, JSON.stringify({ symbol: symbol.trim().toUpperCase(), at: now }));
  } catch {
    // Storage is off: the link still opens its page, with nothing filled in.
  }
}

/** The symbol handed over, once. Null when there is none, it is too old, or it cannot be read. */
export function takeHandOver(to: HandOver, now: number = Date.now()): string | null {
  try {
    const kept = window.sessionStorage.getItem(KEY + to);
    window.sessionStorage.removeItem(KEY + to);
    const { symbol, at } = JSON.parse(kept ?? '{}') as { symbol?: unknown; at?: unknown };
    if (typeof symbol !== 'string' || !symbol || typeof at !== 'number') return null;
    return now >= at && now - at <= GOOD_FOR_MS ? symbol : null;
  } catch {
    return null;
  }
}
