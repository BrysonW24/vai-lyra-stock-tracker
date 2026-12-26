/**
 * What one page hands the next when a link is followed, such as the stock "Log a trade" was tapped on. It goes
 * through this tab's session storage and never the address: what a person holds or trades is their own, and an
 * address is kept in history, in logs and in anything it is pasted into. It is read once, so going back to the page
 * later, or reloading it, starts clean.
 */
export type HandOver = 'trade' | 'holding' | 'purchase-date' | 'edit-holding' | 'trade-check' | 'price-level';

const KEY = 'lyra.hand-over.';
/** A link that was never followed through must not open a form on some later visit. */
const GOOD_FOR_MS = 2 * 60_000;

function keep(to: string, what: object, now: number): void {
  try {
    window.sessionStorage.setItem(KEY + to, JSON.stringify({ ...what, at: now }));
  } catch {
    // Storage is off: the link still opens its page, with nothing filled in.
  }
}

/** What was kept, once. Null when there is none, it is too old, or it cannot be read. */
function take(to: string, now: number): Record<string, unknown> | null {
  try {
    const kept = window.sessionStorage.getItem(KEY + to);
    window.sessionStorage.removeItem(KEY + to);
    const what = JSON.parse(kept ?? '{}') as Record<string, unknown>;
    return typeof what.at === 'number' && now >= what.at && now - what.at <= GOOD_FOR_MS ? what : null;
  } catch {
    return null;
  }
}

/** Two links open the holdings page on one holding. A tap on either is the newest, so it drops the other's. */
const SAME_PAGE: Partial<Record<HandOver, HandOver>> = { 'purchase-date': 'edit-holding', 'edit-holding': 'purchase-date' };

export function handOver(to: HandOver, symbol: string, now: number = Date.now()): void {
  const other = SAME_PAGE[to];
  if (other) take(other, now);
  keep(to, { symbol: symbol.trim().toUpperCase() }, now);
}

/** The symbol handed over, once. Null when there is none, it is too old, or it cannot be read. */
export function takeHandOver(to: HandOver, now: number = Date.now()): string | null {
  const symbol = take(to, now)?.symbol;
  return typeof symbol === 'string' && symbol ? symbol : null;
}

/** What the position size calculator hands the trade plan: only the figures the reader typed. It has no company. */
export interface PlanFigures {
  account?: number;
  /** Percent of the account at risk on the trade. */
  riskPct?: number;
  /** The entry, and the stop below it when that was typed too. A stop never travels without the entry it was set for. */
  prices?: { entry: number; stop?: number };
}

export function handOverPlan(figures: PlanFigures, now: number = Date.now()): void {
  keep('plan', figures, now);
}

/** The figures handed over, once. One that is missing, or that the calculator could not have worked with, is left out. */
export function takePlanFigures(now: number = Date.now()): PlanFigures {
  const what = take('plan', now);
  const upTo = (value: unknown, max: number): value is number => typeof value === 'number' && value > 0 && value <= max;
  const { entry, stop } = (what?.prices ?? {}) as { entry?: unknown; stop?: unknown };
  return {
    account: upTo(what?.account, 100_000_000) ? what.account : undefined,
    riskPct: upTo(what?.riskPct, 100) ? what.riskPct : undefined,
    prices: upTo(entry, 1_000_000) ? { entry, stop: upTo(stop, 1_000_000) && stop < entry ? stop : undefined } : undefined,
  };
}
