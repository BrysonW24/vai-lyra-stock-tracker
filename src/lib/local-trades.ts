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
  /**
   * What the trade did to the saved cash, signed, in the cash's own currency: `cash_delta` converted
   * when the two currencies differ. Undo takes back exactly this. Null = the cash was left alone (no
   * saved cash, no saved currency, or no rate), so undo leaves it alone too. Absent on logs from
   * before it was recorded, which moved the cash by `cash_delta` as it was, and undo the same way.
   */
  cash_moved?: number | null;
  /** The saved cash's currency when the trade was logged. */
  cash_currency?: string;
  /** Why the cash was left alone (cash_moved null), as the end of "Your saved cash was not changed, since ...". */
  cash_why?: string;
  /** One unit of the trade's currency in the cash's currency, as used, and the trading day of that rate. */
  fx_rate?: number;
  fx_session?: string;
  /** Who published that rate, as the rate's own reply named it. Absent on trades logged before it was kept. */
  fx_source?: string;
  /**
   * The holding exactly as it was before this trade (null = none held), and as the trade left it.
   * Undo puts back holding_before only while the holding still equals holding_after; a holding the
   * reader changed since keeps their changes and only the trade's shares come off (or go back).
   * Absent on logs from before they were kept.
   */
  holding_before?: LocalHolding | null;
  holding_after?: LocalHolding | null;
  /**
   * Set when the holding was saved before a share split and this trade was made after it: how many of today's
   * shares each saved share was counted as. holding_before is as it was saved, holding_after in today's shares.
   */
  split_factor?: number;
  /**
   * Set when a split came between the purchase and this trade: the day whose shares holding_after is counted in. The
   * trade's own shares and price are in that day's shares too, so one typed in older shares is kept restated.
   */
  counted_on?: string;
}

import { holdingSplit, inNewShares, knownSplits, splitDays, type HoldingSplit, type SplitActions } from '@/lib/holding-splits';
import { requestHoldingActions } from '@/lib/request-holding-actions';
import { NOT_COVERED, requestTickerLookup } from '@/lib/request-quote';
import { FEE_OVER_SALE, feeOverSale, isTypedPair } from '@/lib/trading/trade-intent';
import {
  addLocalHolding,
  loadLocalHoldings,
  removeLocalHolding,
  saveLocalHoldings,
  type LocalHolding,
} from './local-portfolio';
import { tradeCurrency } from './symbols';
import { formatSessionDay, formatSharePrice, formatShares } from './format';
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
 * Mirror the server's log_buy_trade RPC against the LOCAL holdings book, so a chat-logged trade
 * actually moves the portfolio the user sees. Undo is planRestore, below. Without this, the
 * chat's "holdings updated" confirmation would be untrue in Solo mode.
 */
function applyTradeToLocalHoldings(log: LocalTradeLog): boolean {
  const next = holdingAfterTrade(log, loadLocalHoldings().find((h) => h.symbol === log.symbol));
  return next ? addLocalHolding(next) : removeLocalHolding(log.symbol);
}

/** A holding saved before a split, in the shares it is now. What was paid, its fee and its day stay. */
function inTodaysShares(held: LocalHolding, factor: number): LocalHolding {
  const { quantity, averagePrice } = inNewShares(held.quantity, held.averageBuyPrice, { state: 'before', factor, splits: [] });
  return { ...held, quantity, averageBuyPrice: averagePrice };
}

/** The holding a trade leaves (null = none), worked from the holding it found. Pure: nothing is saved. */
function holdingAfterTrade(log: LocalTradeLog, saved: LocalHolding | undefined): LocalHolding | null {
  const existing = saved && log.split_factor ? inTodaysShares(saved, log.split_factor) : saved;
  const q0 = existing?.quantity ?? 0;
  const a0 = existing?.averageBuyPrice ?? 0;
  const q1 = q0 + log.quantity_delta;
  if (q1 <= 1e-9) {
    // Sold down to nothing - clamp rather than hold a negative position.
    return null;
  }
  let a1 = a0;
  // A lot saved with no cost has no average to move: folding the new buy into it would call the old
  // shares free and show their whole value as a gain. It stays without a cost.
  if (log.side === 'buy' && !(existing && q0 > 0 && a0 <= 0)) {
    // Buys move the average; sells keep it (realised P&L is the log's own story).
    a1 = (q0 * a0 + log.notional_value) / q1;
    if (!Number.isFinite(a1) || a1 < 0) a1 = log.fill_price;
  }
  const boughtOn = log.side === 'buy' ? log.traded_on : undefined;
  return {
    symbol: log.symbol,
    quantity: q1,
    averageBuyPrice: a1,
    ...(existing?.notes !== undefined ? { notes: existing.notes } : {}),
    // The lot keeps its fees and the day it was first bought, and a buy's own fee is added to them. A sale's fee came out
    // of the money it brought in, so it is no part of what the shares still held cost (as on an account, migration 149).
    ...(log.fee && log.side === 'buy' ? { brokerageFee: (existing?.brokerageFee ?? 0) + log.fee } : existing?.brokerageFee ? { brokerageFee: existing.brokerageFee } : {}),
    // The same rule as the account (migration 131): the purchase day only moves EARLIER, and only on a buy. More shares
    // never make a held lot newer, and the day of a sale says nothing about when the shares were bought. Shares held
    // with no day keep none: the day of a new buy is not theirs, and would be shown as certain.
    ...(existing?.purchaseDate
      ? { purchaseDate: boughtOn && boughtOn < existing.purchaseDate ? boughtOn : existing.purchaseDate }
      : boughtOn && !(q0 > 0)
        ? { purchaseDate: boughtOn }
        : {}),
    ...(log.counted_on ? { countedOn: log.counted_on } : existing?.countedOn ? { countedOn: existing.countedOn } : {}),
  };
}

const cents = (value: number) => Math.round(value * 100) / 100;

/** The cash a log moves: the converted amount it saved, or, on a log from before that, its raw cash_delta. */
function cashMovedBy(log: LocalTradeLog): number | null {
  return log.cash_moved === undefined ? log.cash_delta : log.cash_moved;
}

/**
 * Keep Solo's optional onboarding cash balance coherent with the trade log. When the user never
 * supplied cash, there is no ledger to mutate. When they did, a buy cannot take it negative and
 * both apply/undo persist through the same fail-closed storage path as holdings. The cash moves by
 * the amount the log saved, in the cash's own currency, never by a fresh conversion.
 */
function applyTradeToLocalCash(
  log: LocalTradeLog,
  direction: 1 | -1,
): boolean {
  const moved = cashMovedBy(log);
  if (moved === null) return true;
  const summary = loadOnboardingSummary();
  const current = summary?.capital?.cashAvailable;
  if (!summary || typeof current !== 'number') return true;
  const next = cents(current + moved * direction);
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
/** A failed save whose own undoing also failed: say so, rather than claim nothing changed. */
const OUT_OF_STEP = 'Lyra could not save this on your device, and could not put back what it had changed, so your figures may be out of step.';
const TOO_BIG = 'This buy costs more than the cash you have saved in Lyra, so it was not logged.';

/** Whether the saved cash is now too small for this trade's amount (it changed after the check). */
function cashShort(log: LocalTradeLog): boolean {
  const moved = cashMovedBy(log);
  const current = loadOnboardingSummary()?.capital?.cashAvailable;
  return moved !== null && typeof current === 'number' && cents(current + moved) < 0;
}

/** How long the rate read may take before the trade is logged with the cash left alone. */
export const RATE_TIMEOUT_MS = 5_000;

/**
 * The USD/AUD close the holdings are converted at (`/api/portfolio/fx`), as one unit of `from` in `to`,
 * unrounded. Null for any other pair, a failed read, or one slower than RATE_TIMEOUT_MS - a hung request
 * must never leave the form saying "Logging..." for good.
 */
async function readRate(from: string, to: string): Promise<{ rate: number; session: string; source?: string } | null> {
  if ([from, to].sort().join('/') !== 'AUD/USD') return null;
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve(null);
    }, RATE_TIMEOUT_MS);
  });
  const read = (async () => {
    try {
      const reply = await fetch('/api/portfolio/fx', controller ? { signal: controller.signal } : undefined);
      if (!reply.ok) return null;
      const json = (await reply.json()) as { audPerUsd?: number | null; rateSession?: string | null; source?: string | null };
      const audPerUsd = json.audPerUsd;
      if (typeof audPerUsd !== 'number' || !Number.isFinite(audPerUsd) || audPerUsd <= 0 || !json.rateSession) return null;
      // Kept only when the reply names one in plain words: a source is never filled in here.
      const source = typeof json.source === 'string' && /^[A-Za-z][A-Za-z .&'-]{1,59}$/.test(json.source) ? json.source : undefined;
      return { rate: from === 'USD' ? audPerUsd : 1 / audPerUsd, session: json.rateSession, ...(source ? { source } : {}) };
    } catch {
      return null;
    }
  })();
  try {
    return await Promise.race([read, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/** The share's splits, or null when they could not be read in time: a logged sale then goes by the saved count, as typed. */
export async function readSplits(symbol: string): Promise<SplitActions | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), RATE_TIMEOUT_MS);
  });
  try {
    return knownSplits((await Promise.race([requestHoldingActions(symbol), late]))?.[symbol]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Today on this device, as YYYY-MM-DD in its own zone: the day a typed trade date is measured against. */
function deviceToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A rate as words: at most four decimals, as the holdings show it. The sum itself uses the unrounded rate. */
export function rateWords(rate: number): string {
  return String(Number(rate.toFixed(4)));
}

/** The currency a device trade is in: see tradeCurrency in ./symbols, shared with /api/ai/chat. */
export { tradeCurrency };

interface CashPlan {
  /** What goes on the log: the cash it moves, in the cash's currency, and how that was reached. */
  fields: Pick<LocalTradeLog, 'cash_moved' | 'cash_currency' | 'fx_rate' | 'fx_session' | 'fx_source'>;
  /** Said once the trade is logged: what was taken from or added to the cash, and at which rate, or that it was left alone. */
  note?: string;
  /** Said instead of logging, when the buy is larger than the saved cash. */
  refusal?: string;
  /** Why the cash is left alone, as a phrase ("none is saved in Lyra"): kept on the log and said before logging. */
  why?: string;
}

/** What a trade does to cash. A fee is paid either way: on top of a buy, and out of what a sale brings in (as migration 149). */
const cashOf = (side: 'buy' | 'sell', notional: number, fee: number) => (side === 'buy' ? -(notional + fee) : notional - fee);

/**
 * What a trade does to the saved cash. The same currency moves it by cash_delta. Another currency is
 * converted at the rate the holdings use, and the rate and its day go on the log. With no saved cash
 * there is nothing to move. With no saved currency, a trade currency Lyra cannot name (pence) or no
 * rate, the trade is still logged and the cash is left alone, and the reader is told. No currency is
 * ever assumed.
 */
async function planCash(cashDelta: number, tradeIn: string | undefined, tradedOn?: string): Promise<CashPlan> {
  const capital = loadOnboardingSummary()?.capital;
  const current = capital?.cashAvailable;
  if (typeof current !== 'number') return { fields: { cash_moved: null }, why: 'none is saved in Lyra' };
  const cashIn = capital?.baseCurrency;
  if (!cashIn || !/^[A-Z]{3}$/.test(cashIn)) {
    return { fields: { cash_moved: null }, note: 'Your saved cash has no currency, so Lyra did not change it.', why: 'it has no currency' };
  }
  if (!tradeIn || !/^[A-Z]{3}$/.test(tradeIn)) {
    return {
      fields: { cash_moved: null, cash_currency: cashIn },
      note: 'Lyra could not tell which currency this trade is in, so your cash was not changed.',
      why: 'Lyra could not tell which currency this trade is in',
    };
  }
  let fields: CashPlan['fields'];
  let words = TOO_BIG;
  if (tradeIn === cashIn) {
    fields = { cash_moved: cents(cashDelta), cash_currency: cashIn };
  } else {
    const fx = await readRate(tradeIn, cashIn);
    if (!fx) {
      return {
        fields: { cash_moved: null, cash_currency: cashIn },
        note: `Lyra could not convert ${tradeIn} to ${cashIn}, so your cash was not changed.`,
        why: `Lyra could not read a ${tradeIn} to ${cashIn} rate`,
      };
    }
    const moved = cents(cashDelta * fx.rate);
    fields = { cash_moved: moved, cash_currency: cashIn, fx_rate: fx.rate, fx_session: fx.session, ...(fx.source ? { fx_source: fx.source } : {}) };
    const rate = `${rateWords(fx.rate)} ${cashIn} per ${tradeIn}`;
    words = `This buy comes to ${formatSharePrice(Math.abs(moved), cashIn)} at ${rate}, more than the cash you have saved in Lyra, so it was not logged.`;
    const amount = formatSharePrice(Math.abs(moved), cashIn);
    const day = formatSessionDay(fx.session);
    // A back-dated trade still takes the latest rate Lyra has: say so, rather than imply it is that day's.
    // A trade dated today is not back-dated, even when the latest rate is yesterday's close.
    const which = tradedOn && tradedOn < deviceToday() && tradedOn !== fx.session
      ? `the latest rate Lyra has (${day}), not the rate on ${formatSessionDay(tradedOn)}`
      : `the rate of ${day}`;
    const note = `${moved < 0 ? `Took ${amount} from` : `Added ${amount} to`} your cash at ${rate}, ${which}.`;
    if (moved < 0 && cents(current + moved) < 0) return { fields, refusal: words };
    return { fields, note };
  }
  const moved = fields.cash_moved as number;
  if (moved < 0 && cents(current + moved) < 0) return { fields, refusal: words };
  return { fields };
}

/** What logging a trade would do to the saved cash, worked out before the reader confirms. */
export type CashPreview =
  /** The cash moves: `amount` (always positive) off a buy or onto a sale, in the cash's currency. */
  | { kind: 'moves'; amount: number; cashIn: string; tradeIn: string; rate?: number; session?: string }
  /** The cash is left alone, and why, as a phrase. */
  | { kind: 'left'; why: string }
  /** A buy bigger than the saved cash: the store will not log it. */
  | { kind: 'too-big'; amount: number; cashIn: string }
  /** A sale whose fee is more than it brings in: the store will not log it, in these words. */
  | { kind: 'refused'; words: string };

/**
 * The same plan addLocalTradeLog makes, for a trade the reader has typed but not logged, so the form
 * can say what comes off the saved cash, at which rate and from which day, before they confirm. The
 * trade's currency is its listing's (a quote naming another currency can still change it when logged).
 */
export async function previewTradeCash(input: { side: 'buy' | 'sell'; symbol: string; shares: number; price: number; fee?: number; tradedOn?: string }): Promise<CashPreview> {
  if (input.side === 'sell' && feeOverSale(input.shares, input.price, input.fee)) return { kind: 'refused', words: FEE_OVER_SALE };
  const symbol = input.symbol.trim().toUpperCase();
  const tradeIn = tradeCurrency(symbol);
  const fee = typeof input.fee === 'number' && input.fee > 0 ? Math.round(input.fee * 100) / 100 : 0;
  const notional = Math.round(input.shares * input.price * 10_000) / 10_000;
  const cashDelta = cashOf(input.side, notional, fee);
  const plan = await planCash(cashDelta, tradeIn, input.tradedOn);
  const cashIn = plan.fields.cash_currency ?? '';
  if (plan.refusal) return { kind: 'too-big', amount: Math.abs(plan.fields.cash_moved ?? cashDelta), cashIn };
  if (plan.fields.cash_moved === null || plan.fields.cash_moved === undefined) return { kind: 'left', why: plan.why ?? 'Lyra did not move it' };
  return {
    kind: 'moves',
    amount: Math.abs(plan.fields.cash_moved),
    cashIn,
    tradeIn,
    ...(plan.fields.fx_rate ? { rate: plan.fields.fx_rate, session: plan.fields.fx_session } : {}),
  };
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
  /** Told what else happened to a trade that was logged, such as the cash being left alone. */
  onNotice?: (words: string) => void;
}): Promise<LocalTradeLog | null> {
  const symbol = String(input.symbol).toUpperCase().trim();
  const typed = input.shares !== undefined || input.price !== undefined ? { shares: input.shares ?? 0, price: input.price ?? 0 } : null;
  // The same ceiling and the same "both or neither" rule as the API.
  if (typed && !isTypedPair(typed.shares, typed.price)) return null;
  const notional = typed ? Math.round(typed.shares * typed.price * 10_000) / 10_000 : Number(input.notional);
  if (!symbol || !Number.isFinite(notional) || notional <= 0) return null;

  const side = input.side === 'sell' ? 'sell' : 'buy';
  if (side === 'sell' && typed && feeOverSale(typed.shares, typed.price, input.fee)) {
    input.onRefused?.(FEE_OVER_SALE);
    return null;
  }
  const tradedOn = typed && input.tradedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.tradedOn) ? input.tradedOn : undefined;
  // A sale cannot be bigger than the position: the store refuses it, not only a form in front of it.
  const splits = snapshotHolding(symbol) ? await readSplits(symbol) : null;
  const tradedBefore = splits && tradedOn && typed ? holdingSplit({ purchaseDate: tradedOn, averagePrice: typed.price }, splits, deviceToday()) : null;
  /**
   * How the holding and this trade are counted together. Each is in the shares of its own day, so where a split came
   * between them both are brought into today's: the holding by `factor`, the trade by `tradeFactor`. A trade with no day
   * is taken as today's, unless its price is nearer the one from before the split.
   */
  const countOf = (held: LocalHolding | null, quote?: number): { split: HoldingSplit | null; factor?: number; tradeFactor?: number; countedOn?: string } => {
    const split = splits && held ? holdingSplit({ purchaseDate: held.purchaseDate, averagePrice: held.averageBuyPrice, countedOn: held.countedOn }, splits, deviceToday()) : null;
    if (!held || split?.state === 'unknown' || tradedBefore?.state === 'unknown') return { split };
    const oldPrice = split && !tradedOn && typed && quote ? Math.abs(Math.log(typed.price / quote)) > Math.abs(Math.log(split.factor)) / 2 : false;
    const factor = split?.state === 'before' ? split.factor : 1;
    const tradeFactor = tradedBefore?.state === 'before' ? tradedBefore.factor : 1;
    // Both from before the same splits: they are in the same shares already, and stay as saved.
    if (oldPrice || (factor !== 1 && Math.abs(Math.log(factor / tradeFactor)) < 1e-9)) return { split };
    // Dated before a split but typed in today's shares: the holding is in them too, though its purchase day may now move back.
    if (!split && !tradedBefore) return { split };
    return { split, countedOn: deviceToday(), ...(factor !== 1 ? { factor } : {}), ...(tradeFactor !== 1 ? { tradeFactor } : {}) };
  };
  /** The trade's own shares in today's, rounded as a holding is. */
  const tradeToday = (shares: number, tradeFactor: number) => inNewShares(shares, 0, { state: 'before', factor: tradeFactor, splits: [] }).quantity;
  const tradeNote = (shares: number, tradeFactor: number) => `${symbol} split ${splitDays(tradedBefore!)}, after this trade, so its ${sharesWere(shares)} counted as ${formatShares(tradeToday(shares, tradeFactor))}.`;
  const refuseSale = (shares: number, held: LocalHolding | null, { split, factor, tradeFactor }: ReturnType<typeof countOf>): boolean => {
    if (side !== 'sell') return false;
    const quantity = tradeFactor ? tradeToday(shares, tradeFactor) : shares;
    const heldNow = held ? (factor ? inTodaysShares(held, factor) : held).quantity : 0;
    if (heldNow <= 1e-9) {
      input.onRefused?.(`You do not hold ${symbol} here, so there is nothing to sell.`, 'symbol');
      return true;
    }
    if (quantity > heldNow + 1e-9) {
      input.onRefused?.(
        split?.state === 'unknown'
          ? `${symbol} split ${splitDays(split)}, and Lyra can't tell if your ${heldNow} saved shares are from before that, so check them on Portfolio, then log this sale.`
          : `${tradeFactor ? `${tradeNote(shares, tradeFactor)} ` : ''}You hold ${heldNow} ${symbol}, so you cannot sell ${quantity}.`,
        'shares',
      );
      return true;
    }
    return false;
  };
  // Settled before the price is read, unless the price has to say which side of a split the sale is on.
  const found = snapshotHolding(symbol);
  const early = countOf(found);
  if (typed && !early.factor && refuseSale(typed.shares, found, early)) return null;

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
  const shares = typed?.shares ?? notional / price;
  const priced = snapshotHolding(symbol);
  if (refuseSale(shares, priced, countOf(priced, price))) return null;

  const fee = typed && typeof input.fee === 'number' && input.fee > 0 ? Math.round(input.fee * 100) / 100 : 0;
  // A unit that is not a currency code (London's pence) is left unnamed, never read as dollars.
  const currency = tradeCurrency(symbol, quoted);
  const cashDelta = cashOf(side, notional, fee);
  const plan = await planCash(cashDelta, currency, tradedOn);
  if (plan.refusal) {
    input.onRefused?.(plan.refusal, 'shares');
    return null;
  }
  // Another trade may have moved the holding while the price and the rate were read, so the count and the check are
  // made again on the holding this trade changes. Nothing is waited for from here to the save.
  const before = snapshotHolding(symbol);
  const count = countOf(before, price);
  if (refuseSale(shares, before, count)) return null;
  const { split, factor, tradeFactor, countedOn } = count;
  const quantity = tradeFactor ? tradeToday(shares, tradeFactor) : shares;
  const fillPrice = (typed?.price ?? price) / (tradeFactor ?? 1);
  const now = new Date().toISOString();
  const log: LocalTradeLog = {
    id: `${LOCAL_TRADE_ID_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    symbol,
    side,
    notional_value: notional,
    quantity_delta: (side === 'buy' ? 1 : -1) * quantity,
    fill_price: fillPrice,
    currency,
    cash_delta: cashDelta,
    ...plan.fields,
    ...(plan.fields.cash_moved === null && plan.why ? { cash_why: plan.why } : {}),
    status: 'applied',
    source: input.source ?? null,
    created_at: now,
    undone_at: null,
    ...(fee ? { fee } : {}),
    ...(tradedOn ? { traded_on: tradedOn } : {}),
    ...(factor ? { split_factor: factor } : {}),
    ...(countedOn ? { counted_on: countedOn } : {}),
  };
  // The copies undo checks against: the holding as found, and as this trade leaves it.
  log.holding_before = before;
  log.holding_after = holdingAfterTrade(log, before ?? undefined);
  const previousLogs = loadLocalTradeLogs();
  const previousHoldings = loadLocalHoldings();
  if (!persist([log, ...previousLogs])) {
    input.onRefused?.(NOT_SAVED);
    return null;
  }
  if (!applyTradeToLocalHoldings(log)) {
    // Keep the two local stores coherent, and say why rather than the form's fallback, which blamed
    // the ticker. A put-back that fails too is said, never hidden.
    // The put-back runs first and on its own line: inside `onRefused?.(...)` it would be skipped when no one listens.
    const putBack = persist(previousLogs);
    input.onRefused?.(putBack ? NOT_SAVED : OUT_OF_STEP);
    return null;
  }
  if (!applyTradeToLocalCash(log, 1)) {
    // All three stores are one user-visible transaction. If cash cannot move, restore the
    // holdings and log too so no surface can claim a partially-applied trade.
    const putBack = saveLocalHoldings(previousHoldings) && persist(previousLogs);
    if (!putBack) input.onRefused?.(OUT_OF_STEP);
    else if (cashShort(log)) input.onRefused?.(TOO_BIG, 'shares');
    else input.onRefused?.(NOT_SAVED);
    return null;
  }
  const notes = plan.note ? [plan.note] : [];
  if (split && factor && before) notes.push(`${symbol} split ${splitDays(split)}, after you bought, so your ${sharesWere(before.quantity, 'saved ')} counted as ${formatShares(inTodaysShares(before, factor).quantity)}.`);
  if (tradeFactor) notes.push(tradeNote(shares, tradeFactor));
  if (before && tradedBefore?.state === 'unknown') {
    notes.push(`${symbol} split ${splitDays(tradedBefore)}, after this trade, and its price does not say if its ${sharesWere(shares)} typed before or after that, so Lyra counted ${formatShares(shares)}.`, `Check your ${symbol} shares on Portfolio.`);
  }
  if (factor || tradeFactor) notes.push(`You hold ${formatShares(log.holding_after?.quantity ?? 0)} now.`);
  if (notes.length) input.onNotice?.(notes.join(' '));
  return log;
}

/** "1 share was", "4 saved shares were". */
const sharesWere = (shares: number, which = '') => `${formatShares(shares)} ${which}${shares === 1 ? 'share was' : 'shares were'}`;

/** The holding as it stands now, copied, or null when none is held. */
function snapshotHolding(symbol: string): LocalHolding | null {
  const held = loadLocalHoldings().find((h) => h.symbol === symbol);
  return held ? { ...held } : null;
}

/** A stored copy undo can trust: an object for this log's symbol, a quantity above 0 and an average of 0 or more. */
function isHoldingCopy(value: unknown, symbol: string): value is LocalHolding {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const copy = value as Record<string, unknown>;
  return (
    copy.symbol === symbol &&
    typeof copy.quantity === 'number' &&
    Number.isFinite(copy.quantity) &&
    copy.quantity > 0 &&
    typeof copy.averageBuyPrice === 'number' &&
    Number.isFinite(copy.averageBuyPrice) &&
    copy.averageBuyPrice >= 0
  );
}

/** The log's two copies, or null when either is missing or cannot be trusted. */
function storedCopies(log: LocalTradeLog): { before: LocalHolding | null; after: LocalHolding | null } | null {
  const { holding_before: before, holding_after: after } = log;
  if (before === undefined || after === undefined) return null;
  if (before !== null && !isHoldingCopy(before, log.symbol)) return null;
  if (after !== null && !isHoldingCopy(after, log.symbol)) return null;
  return { before, after };
}

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * The same holding in every figure, as storage keeps it (a fee of 0 and no fee are the same). Notes do
 * not count: a holding whose notes alone changed is unchanged, and undo keeps the reader's notes.
 */
export function sameHolding(a: LocalHolding | null, b: LocalHolding | null): boolean {
  if (!a || !b) return !a && !b;
  return (
    a.symbol === b.symbol &&
    near(a.quantity, b.quantity) &&
    near(a.averageBuyPrice, b.averageBuyPrice) &&
    near(a.brokerageFee ?? 0, b.brokerageFee ?? 0) &&
    (a.purchaseDate ?? '') === (b.purchaseDate ?? '')
  );
}

/** What undo will do to the holding, decided before anything is saved: a refusal (its sentences) changes nothing. */
type RestorePlan =
  | { refuse: string[] }
  | { apply: () => boolean; notes: string[]; removedSince?: boolean };

const keep = (notes: string[]): RestorePlan => ({ apply: () => true, notes });

const NOTHING_CHANGED = 'Nothing was changed.';

/** A buy cannot come off a holding with fewer shares than it bought: both counts are said. */
const fewerShares = (symbol: string, held: number, bought: number): RestorePlan => ({
  refuse: [`You hold ${formatShares(held)} ${symbol} and this trade bought ${formatShares(bought)}.`, "Lyra can't undo it.", NOTHING_CHANGED],
});

/** The holding with only the trade's own shares taken off, or removed when exactly none are left. */
function takeShares(log: LocalTradeLog, now: LocalHolding, why: string[]): RestorePlan {
  const shares = Math.abs(log.quantity_delta);
  const left = now.quantity - shares;
  if (left < -1e-9) {
    return fewerShares(log.symbol, now.quantity, shares);
  }
  if (left <= 1e-9) {
    return { apply: () => removeLocalHolding(log.symbol), notes: [...why, `That left no ${log.symbol} shares, so Lyra removed ${log.symbol}.`] };
  }
  return { apply: () => addLocalHolding({ ...now, quantity: left }), notes: why };
}

/**
 * Undo a trade's effect on the holding. While the holding's figures are still exactly as the trade
 * left them, the copy from before the trade goes back (quantity, average cost, fee and purchase day),
 * with the reader's current notes. Once the reader has changed a figure (edited, imported over, added
 * to), only the trade's own shares come off a buy or go back for a sell, and the reader's figures stay.
 * A buy undone with fewer shares left than it bought, or a sell whose holding was removed since, is
 * refused with nothing changed. A holding removed after a buy is not brought back. A log with no copy
 * it can trust works back what it can and says what to check.
 */
function planRestore(log: LocalTradeLog): RestorePlan {
  const now = loadLocalHoldings().find((h) => h.symbol === log.symbol) ?? null;
  const copies = storedCopies(log);
  if (!copies) {
    const why = log.holding_before === undefined
      ? 'This trade was logged before Lyra kept a copy of the holding'
      : `Lyra could not read its copy of ${log.symbol} from before this trade`;
    return workedBack(log, now, why);
  }
  if (sameHolding(now, copies.after)) {
    const before = copies.before;
    if (!before) return { apply: () => removeLocalHolding(log.symbol), notes: [] };
    const notes = now ? now.notes : before.notes;
    const { notes: _old, ...figures } = before;
    return { apply: () => addLocalHolding({ ...figures, ...(notes !== undefined ? { notes } : {}) }), notes: [] };
  }
  if (log.side === 'buy') {
    if (!now) return { ...keep([`You removed ${log.symbol} after this trade, so Lyra did not bring it back.`]), removedSince: true };
    return takeShares(log, now, [`You changed ${log.symbol} after this trade, so Lyra only took the trade's shares off.`, 'Check its average cost.']);
  }
  if (!now) return { refuse: [`You removed ${log.symbol} after this sale, so Lyra can't put the shares back.`, NOTHING_CHANGED] };
  return {
    apply: () => addLocalHolding({ ...now, quantity: now.quantity + Math.abs(log.quantity_delta) }),
    notes: [`You changed ${log.symbol} after this trade, so Lyra only added the trade's shares back.`, 'Check its average cost.'],
  };
}

/**
 * Undo with no copy to trust: the quantity always, the average a buy moved, the fee it added. What
 * cannot be worked back (the cost of shares a sell closed out, a purchase day a back-dated buy moved,
 * or shares held before a buy that now comes off whole) is said, so the reader checks it.
 */
function workedBack(log: LocalTradeLog, existing: LocalHolding | null, why: string): RestorePlan {
  const check = `${why}, so check ${log.symbol}'s average cost and purchase day.`;
  if (log.side === 'buy') {
    if (!existing) return { ...keep([`You removed ${log.symbol} after this trade, so Lyra did not bring it back.`]), removedSince: true };
    const shares = Math.abs(log.quantity_delta);
    const q1 = existing.quantity - shares;
    if (q1 < -1e-9) {
      return fewerShares(log.symbol, existing.quantity, shares);
    }
    if (q1 <= 1e-9) {
      return { apply: () => removeLocalHolding(log.symbol), notes: [`${why}, so Lyra removed ${log.symbol}: if you held it before this trade, add those shares back on Portfolio.`] };
    }
    const a0 = existing.averageBuyPrice;
    let a1 = a0;
    if (a0 > 0) {
      a1 = (existing.quantity * a0 - log.notional_value) / q1;
      if (!Number.isFinite(a1) || a1 < 0) a1 = 0;
    }
    const fee = existing.brokerageFee !== undefined && log.fee ? Math.max(0, cents(existing.brokerageFee - log.fee)) : existing.brokerageFee;
    const { brokerageFee: _fee, ...rest } = existing;
    return { apply: () => addLocalHolding({ ...rest, quantity: q1, averageBuyPrice: a1, ...(fee ? { brokerageFee: fee } : {}) }), notes: [check] };
  }
  const q1 = (existing?.quantity ?? 0) - log.quantity_delta;
  // A sell keeps the average, so a lot still held keeps it. A lot the sell closed is gone with its
  // cost: the shares come back with no cost saved, and the reader is asked to check it.
  if (existing) return { apply: () => addLocalHolding({ ...existing, quantity: q1 }), notes: [check] };
  return { apply: () => addLocalHolding({ symbol: log.symbol, quantity: q1, averageBuyPrice: 0 }), notes: [check] };
}

/**
 * Why undo must leave the cash alone, if it must: the trade moved cash saved in one currency and the
 * saved cash is now in another (or none), so giving the amount back would put it in the wrong money.
 */
function cashCurrencyChanged(log: LocalTradeLog): string | null {
  if (cashMovedBy(log) === null || !log.cash_currency) return null;
  const capital = loadOnboardingSummary()?.capital;
  if (typeof capital?.cashAvailable !== 'number') return null;
  const now = capital.baseCurrency && /^[A-Z]{3}$/.test(capital.baseCurrency) ? capital.baseCurrency : null;
  if (now === log.cash_currency) return null;
  return now
    ? `Your saved cash is now in ${now}, not ${log.cash_currency} as when this was logged, so Lyra did not change it.`
    : `Your saved cash no longer has a currency, so Lyra did not give back the ${log.cash_currency} this trade took.`;
}

/**
 * Undo a locally-logged trade. Mirrors the server rule: only the newest APPLIED row for
 * that symbol may be undone, so positions unwind in reverse order.
 */
/**
 * What an undo would do to the holding, for the confirm sheet to say before anything changes:
 * `whole` while the holding is exactly as the trade left it (it goes back as it was), `shares` once
 * the reader has changed it (only the trade's own shares move), `unknown` when Lyra cannot tell.
 */
export function undoReach(log: LocalTradeLog): 'whole' | 'shares' | 'unknown' {
  const copies = storedCopies(log);
  if (!copies) return 'unknown';
  const now = loadLocalHoldings().find((h) => h.symbol === log.symbol) ?? null;
  if (sameHolding(now, copies.after)) return 'whole';
  return now ? 'shares' : 'unknown';
}

/** The sentences an undo would be refused with, worked out by the same plan the undo runs, or null. */
export function undoRefusal(log: LocalTradeLog): string[] | null {
  const plan = planRestore(log);
  return 'refuse' in plan ? plan.refuse.filter((line) => line !== NOTHING_CHANGED) : null;
}

export function undoLocalTradeLog(id: string): { ok: boolean; error?: string; note?: string } {
  const logs = loadLocalTradeLogs();
  const target = logs.find((t) => t.id === id);
  if (!target) return { ok: false, error: 'Trade not found on this device.' };
  if (target.status !== 'applied') return { ok: false, error: 'Already undone.' };
  const newestApplied = logs.find((t) => t.symbol === target.symbol && t.status === 'applied');
  if (newestApplied && newestApplied.id !== id) {
    return { ok: false, error: `Undo ${target.symbol} trades in reverse order - newest first.` };
  }
  // Decided before anything is saved: an undo that cannot be done cleanly changes nothing, cash included.
  const plan = planRestore(target);
  if ('refuse' in plan) return { ok: false, error: plan.refuse.join(' ') };
  const nextLogs = logs.map((t) =>
    t.id === id ? { ...t, status: 'undone' as const, undone_at: new Date().toISOString() } : t,
  );
  const previousHoldings = loadLocalHoldings();
  const outOfStep = 'and could not put back what it had changed, so your figures may be out of step.';
  if (!persist(nextLogs)) return { ok: false, error: 'Could not save the undo on this device.' };
  if (!plan.apply()) {
    return { ok: false, error: persist(logs) ? 'Could not update holdings on this device.' : `Could not update holdings on this device, ${outOfStep}` };
  }
  const notes: string[] = [];
  const cashSaved = typeof loadOnboardingSummary()?.capital?.cashAvailable === 'number';
  let cashBack = false;
  const leftAlone = cashCurrencyChanged(target);
  if (leftAlone) notes.push(leftAlone);
  else if (target.cash_moved === null && cashSaved) {
    notes.push('Lyra did not change your cash when this was logged, so it left it alone again.');
  } else if (!applyTradeToLocalCash(target, -1)) {
    const putBack = saveLocalHoldings(previousHoldings) && persist(logs);
    return { ok: false, error: putBack ? 'Could not update cash on this device.' : `Could not update cash on this device, ${outOfStep}` };
  } else {
    cashBack = cashSaved && Boolean(cashMovedBy(target));
  }
  notes.push(...plan.notes);
  // A buy whose holding was removed since gives nothing back to the holding, so say what did come back.
  if (plan.removedSince && cashBack) notes.push('The cash it took is back in your saved cash.');
  return notes.length ? { ok: true, note: notes.join(' ') } : { ok: true };
}
