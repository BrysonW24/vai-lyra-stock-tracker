/**
 * Demo-mode trade-log persistence - completes the local-twin family
 * (local-portfolio.ts, local-watchlist.ts).
 *
 * When Supabase isn't configured, `/api/trades` answers {demo:true} and the logged trade
 * used to vanish - the chat said "sign in to save" on a deployment with no accounts to
 * sign into. This stores the log in the browser instead, with the same row shape and the
 * same undo rule the server enforces (reverse-chronological per symbol), so the Trade Log
 * surface renders local rows unchanged. In live (Supabase) mode this is ignored - the DB
 * is the source of truth. Browser-local only; never a secret, never synced.
 */

export interface LocalTradeLog {
  id: string;
  symbol: string;
  side: string;
  notional_value: number;
  quantity_delta: number;
  fill_price: number;
  cash_delta: number;
  status: 'applied' | 'undone';
  source: string | null;
  created_at: string;
  undone_at: string | null;
  /** What the fill was priced in. Absent on device trades saved before it was recorded. */
  currency?: string;
  /** A brokerage fee the reader typed; part of the cash the trade took. */
  fee?: number;
  /** The day the reader said they bought (YYYY-MM-DD). Absent = the day it was logged. */
  traded_on?: string;
}

import { NOT_COVERED, requestTickerLookup } from '@/lib/request-quote';
import { isTypedPair } from '@/lib/trading/trade-intent';
import {
  addLocalHolding,
  loadLocalHoldings,
  removeLocalHolding,
  saveLocalHoldings,
} from './local-portfolio';
import { currencyForSymbol } from './symbols';
import {
  loadOnboardingSummary,
  saveOnboardingSummary,
} from './onboarding-summary';

const KEY = 'lyra.trades.logs';

/** Every id from this store carries this prefix - it is how callers route undo locally. */
export const LOCAL_TRADE_ID_PREFIX = 'local-';

/** Fire after any local-trade mutation so mounted views re-read without a reload. */
export const TRADES_CHANGED_EVENT = 'lyra:trades-changed';

function notify(): void {
  window.dispatchEvent(new Event(TRADES_CHANGED_EVENT));
}

/** Newest first, matching the server's ordering. */
export function loadLocalTradeLogs(): LocalTradeLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t): t is LocalTradeLog =>
          !!t && typeof (t as LocalTradeLog).id === 'string' && typeof (t as LocalTradeLog).symbol === 'string',
      )
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  } catch {
    return [];
  }
}

function persist(logs: LocalTradeLog[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(logs));
    notify();
    return true;
  } catch {
    return false;
  }
}

/**
 * Mirror the server's log_buy_trade/undo_trade_log RPCs against the LOCAL holdings book,
 * so a chat-logged trade actually moves the portfolio the user sees. direction 1 applies
 * the trade; -1 reverses it exactly (the averaging maths inverts cleanly because the log
 * row keeps the original notional). Without this, the chat's "holdings updated"
 * confirmation would be untrue in Solo mode.
 */
function applyTradeToLocalHoldings(log: LocalTradeLog, direction: 1 | -1): boolean {
  const existing = loadLocalHoldings().find((h) => h.symbol === log.symbol);
  const q0 = existing?.quantity ?? 0;
  const a0 = existing?.averageBuyPrice ?? 0;
  const q1 = q0 + log.quantity_delta * direction;
  if (q1 <= 1e-9) {
    // Sold (or reversed) down to nothing - clamp rather than hold a negative position.
    return removeLocalHolding(log.symbol);
  }
  let a1 = a0;
  // A lot saved with no cost has no average to move: folding the new buy into it would call the old
  // shares free and show their whole value as a gain. It stays without a cost.
  if (log.side === 'buy' && !(existing && q0 > 0 && a0 <= 0)) {
    // Buys move the average; sells keep it (realised P&L is the log's own story).
    a1 = (q0 * a0 + log.notional_value * direction) / q1;
    if (!Number.isFinite(a1) || a1 < 0) a1 = log.fill_price;
  }
  return addLocalHolding({
    symbol: log.symbol,
    quantity: q1,
    averageBuyPrice: a1,
    notes: existing?.notes,
    // The lot keeps its fee and the day it was first bought; a typed fee adds to the lot's fees.
    ...(direction === 1 && log.fee ? { brokerageFee: (existing?.brokerageFee ?? 0) + log.fee } : existing?.brokerageFee ? { brokerageFee: existing.brokerageFee } : {}),
    // The same rule as the account (migration 093): the purchase day only moves EARLIER. More shares never make a held lot newer.
    ...(existing?.purchaseDate
      ? { purchaseDate: direction === 1 && log.traded_on && log.traded_on < existing.purchaseDate ? log.traded_on : existing.purchaseDate }
      : direction === 1 && log.traded_on
        ? { purchaseDate: log.traded_on }
        : {}),
  });
}

/**
 * Keep Solo's optional onboarding cash balance coherent with the trade log. When the user never
 * supplied cash, there is no ledger to mutate. When they did, a buy cannot take it negative and
 * both apply/undo persist through the same fail-closed storage path as holdings.
 */
function applyTradeToLocalCash(
  log: LocalTradeLog,
  direction: 1 | -1,
): boolean {
  const summary = loadOnboardingSummary();
  const current = summary?.capital?.cashAvailable;
  if (!summary || typeof current !== 'number') return true;
  const next = Math.round((current + log.cash_delta * direction) * 100) / 100;
  if (!Number.isFinite(next) || next < 0) return false;
  return saveOnboardingSummary({
    ...summary,
    capital: {
      ...summary.capital,
      cashAvailable: next,
    },
  });
}

const NOT_SAVED = 'Lyra could not save this on your device, so it was not logged.';

/**
 * Why applyTradeToLocalCash refused a trade, in words. It refuses for two reasons: the saved cash would
 * go below zero, or this browser would not store the new balance. Only the first is about money, and
 * it only says the buy costs more when the trade and the saved cash are in the same currency: the sum
 * takes the trade's amount straight off the cash, with no exchange rate.
 */
function cashRefusal(log: LocalTradeLog): { reason: string; field?: 'shares' } {
  const capital = loadOnboardingSummary()?.capital;
  const current = capital?.cashAvailable;
  const short = typeof current === 'number' && Math.round((current + log.cash_delta) * 100) / 100 < 0;
  if (!short) return { reason: NOT_SAVED };
  const cashIn = capital?.baseCurrency ?? 'USD';
  if (log.currency !== cashIn) {
    const tradeIn = log.currency && log.currency !== 'unknown' ? log.currency : 'an unknown currency';
    return { reason: `This trade is in ${tradeIn} and your saved cash is in ${cashIn}, so Lyra did not take it from your cash or log it.` };
  }
  return { reason: 'This buy costs more than the cash you have saved in Lyra, so it was not logged.', field: 'shares' };
}

/**
 * Log a trade locally, pricing the fill off the same Yahoo lookup the server uses
 * (`/api/ticker-lookup`, cache-bypassing is the server's concern; for a browser-local
 * research log the 5-minute quote window is honest enough). Returns null when the input
 * cannot make a truthful row - a zero/negative notional or an unknown symbol.
 */
export async function addLocalTradeLog(input: {
  side: string;
  symbol: string;
  notional: number;
  /** The share count and price the reader typed: recorded as typed, in place of the quote's. */
  shares?: number;
  price?: number;
  /** A typed fee and day (YYYY-MM-DD); only with a typed share count and price. */
  fee?: number;
  tradedOn?: string;
  source?: string;
  /** Told why, when the refusal has words of its own. */
  onRefused?: (reason: string, field?: 'symbol' | 'shares') => void;
}): Promise<LocalTradeLog | null> {
  const symbol = String(input.symbol).toUpperCase().trim();
  const typed = input.shares !== undefined || input.price !== undefined ? { shares: input.shares ?? 0, price: input.price ?? 0 } : null;
  // The same ceiling and the same "both or neither" rule as the API.
  if (typed && !isTypedPair(typed.shares, typed.price)) return null;
  const notional = typed ? Math.round(typed.shares * typed.price * 10_000) / 10_000 : Number(input.notional);
  if (!symbol || !Number.isFinite(notional) || notional <= 0) return null;

  const side = input.side === 'sell' ? 'sell' : 'buy';
  // A sale cannot be bigger than the position: the store refuses it, not only a form in front of it.
  // Checked before any network call when the reader typed the shares.
  const heldNow = loadLocalHoldings().find((h) => h.symbol === symbol)?.quantity ?? 0;
  const refuseSale = (quantity: number): boolean => {
    if (side !== 'sell') return false;
    if (heldNow <= 1e-9) {
      input.onRefused?.(`You do not hold ${symbol} here, so there is nothing to sell.`, 'symbol');
      return true;
    }
    if (quantity > heldNow + 1e-9) {
      input.onRefused?.(`You hold ${heldNow} ${symbol}, so you cannot sell ${quantity}.`, 'shares');
      return true;
    }
    return false;
  };
  if (typed && refuseSale(typed.shares)) return null;

  let price = 0;
  let quoted: string | undefined;
  try {
    const res = await requestTickerLookup(symbol);
    const quote = (await res.json()) as { valid?: boolean; retired?: boolean; price?: number | null; sessionDate?: string; currency?: string | null };
    quoted = quote.currency ?? undefined;
    if (quote.sessionDate && !typed) {
      input.onRefused?.('Only an ASX closing price is available. Enter the actual share count and fill price to log this trade.');
      return null;
    }
    if (quote.retired) input.onRefused?.(NOT_COVERED);
    if (quote.valid && typeof quote.price === 'number' && quote.price > 0) price = quote.price;
  } catch {
    /* lookup unavailable - refuse below rather than log a made-up fill */
  }
  // No price means no honest quantity or fill - refuse rather than fabricate. The chat
  // surfaces this as a failed action, which is truer than a row claiming a $0 fill.
  if (price <= 0) return null;
  const fillPrice = typed?.price ?? price;
  const quantity = typed?.shares ?? notional / price;
  if (!typed && refuseSale(quantity)) return null;

  const now = new Date().toISOString();
  const fee = typed && typeof input.fee === 'number' && input.fee > 0 ? Math.round(input.fee * 100) / 100 : 0;
  const tradedOn = typed && input.tradedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.tradedOn) ? input.tradedOn : undefined;
  const log: LocalTradeLog = {
    id: `${LOCAL_TRADE_ID_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    symbol,
    side,
    notional_value: notional,
    quantity_delta: (side === 'buy' ? 1 : -1) * quantity,
    fill_price: fillPrice,
    // A unit that is not a currency code (London's pence) is left unnamed, never read as dollars.
    currency: quoted && !/^[A-Z]{3}$/.test(quoted) ? 'unknown' : currencyForSymbol(symbol, quoted),
    cash_delta: (side === 'buy' ? -1 : 1) * (notional + fee),
    status: 'applied',
    source: input.source ?? null,
    created_at: now,
    undone_at: null,
    ...(fee ? { fee } : {}),
    ...(tradedOn ? { traded_on: tradedOn } : {}),
  };
  const previousLogs = loadLocalTradeLogs();
  const previousHoldings = loadLocalHoldings();
  if (!persist([log, ...previousLogs])) {
    input.onRefused?.(NOT_SAVED);
    return null;
  }
  if (!applyTradeToLocalHoldings(log, 1)) {
    // Keep the two local stores coherent. Rolling back to a smaller payload should succeed even
    // after a quota failure; either way, never report a successful trade with stale holdings.
    persist(previousLogs);
    return null;
  }
  if (!applyTradeToLocalCash(log, 1)) {
    // All three stores are one user-visible transaction. If cash cannot move, restore the
    // holdings and log too so no surface can claim a partially-applied trade.
    saveLocalHoldings(previousHoldings);
    persist(previousLogs);
    // Say why, rather than the form's fallback, which blamed the ticker.
    const why = cashRefusal(log);
    input.onRefused?.(why.reason, why.field);
    return null;
  }
  return log;
}

/**
 * Undo a locally-logged trade. Mirrors the server rule: only the newest APPLIED row for
 * that symbol may be undone, so positions unwind in reverse order.
 */
export function undoLocalTradeLog(id: string): { ok: boolean; error?: string } {
  const logs = loadLocalTradeLogs();
  const target = logs.find((t) => t.id === id);
  if (!target) return { ok: false, error: 'Trade not found on this device.' };
  if (target.status !== 'applied') return { ok: false, error: 'Already undone.' };
  const newestApplied = logs.find((t) => t.symbol === target.symbol && t.status === 'applied');
  if (newestApplied && newestApplied.id !== id) {
    return { ok: false, error: `Undo ${target.symbol} trades in reverse order - newest first.` };
  }
  const nextLogs = logs.map((t) =>
    t.id === id ? { ...t, status: 'undone' as const, undone_at: new Date().toISOString() } : t,
  );
  const previousHoldings = loadLocalHoldings();
  if (!persist(nextLogs)) return { ok: false, error: 'Could not save the undo on this device.' };
  if (!applyTradeToLocalHoldings(target, -1)) {
    persist(logs);
    return { ok: false, error: 'Could not update holdings on this device.' };
  }
  if (!applyTradeToLocalCash(target, -1)) {
    saveLocalHoldings(previousHoldings);
    persist(logs);
    return { ok: false, error: 'Could not update cash on this device.' };
  }
  return { ok: true };
}
