/**
 * Supabase persistence for the paper bot - the "survives restarts + has a track record" layer.
 *
 * This binds the paper bot to the migration-020 tables (paper_accounts / paper_orders / paper_trades
 * / paper_positions) + migration-021 paper_equity_snapshots, all owner-scoped by RLS
 * (auth.uid() = user_id). It uses the SAME cookie-aware, RLS-enforced server client the
 * portfolio/watchlist routes use - never the service role - so a user can only ever touch their own
 * rows. When Supabase is not configured, or no user is signed in, callers fall back to the in-memory
 * store (demo mode): nothing here throws into the request path.
 *
 * Verification boundary: the pure mapping (averaging, rollup) is unit-tested; the live round-trip
 * requires a configured Supabase project + an authenticated session (the demo/sim has neither).
 */
import { createHmac } from 'node:crypto';
import { configuredSecret } from './intent-signing';
import { DEMO_OWNER } from './notifications-store';
import { siteHasAccounts } from './site-accounts';
import { markPrice } from '@/lib/mark-price';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getDashboardData } from '@/lib/data';
import { amountsIn, commissionFor, DEFAULT_PAPER_STARTING_CASH } from '@/lib/edge/costs';
import { exchangeOf } from '@/lib/market-calendar';
import { priceDayOf } from '@/lib/price-as-of';
import { tradingCurrency } from '@/lib/fx';
import { ideaForSave, noteIndexAtSale, noteLyrasReading, type PaperIdea } from './paper-idea';
import { beforeCurrencyCost, currencyCostOn, isOverCash, paperRates, paysCurrencyCost, practiceRoom, ratesFrom, type BeforeCurrencyCost, type PaperRates } from './paper-money';
import { getPaperAccountSummary as getInMemorySummary, emptyPaperAccountSummary, computeTradeAnalytics, withPriceSessions, type PaperAccountSummary } from './paper-account-store';
import { buyBecame, exchangeDay, heldInLaterShares, soldBuyBecame, type SavedBuy, type SplitsOf } from './trade-splits';
import { readTradeSplits } from './trade-splits-read';
import type { OrderIntent } from './types';
import type { PaperFill } from './paper-bot';

type ServerClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

const round2 = (n: number) => Math.round(n * 100) / 100;
const PAPER_ACCOUNT_NAME = 'Lyra Paper';

// Each approved order is saved once by this server process: a second send, even while the first is still
// being saved, waits for that answer and adds nothing. Keyed by account and order. Not by the intent's
// idempotencyKey, which is the same for every buy of a name on one day: a second buy that day was
// taken for a retry, saved nowhere and still called filled.
const fillSaves = new Map<string, Promise<KeptFill | FillNotKept>>();

/**
 * What became of a write to the signed-in reader's practice account.
 *  - saved: all of it is kept
 *  - not_saved: none of it is kept, so it can be tried again
 *  - unsure: it may be kept in whole or in part, so the reader has to look before trying again
 * `false` where one is returned means there was no account to write to: nobody is signed in, or the
 * site has no accounts.
 */
export type SaveOutcome = 'saved' | 'not_saved' | 'unsure';

/**
 * Why a buy was refused before anything was written:
 *  - no_currency: they have no account yet, and have not said which currency they use
 *  - over_cash: it costs more than the account's cash, fee and currency cost included
 *  - no_rate: Lyra has no rate for the share's currency, so it cannot tell what it costs the account
 */
export type FillRefused = 'no_currency' | 'over_cash' | 'no_rate';

/** A buy the account kept, with the currency cost it was charged. */
export interface KeptFill {
  fill: PaperFill;
}
export type FillNotKept = Exclude<SaveOutcome, 'saved'> | 'already_filled' | FillRefused;

/** An answer from the database refused the write. With no code, the write may have landed and only the answer was lost. */
const afterError = (error: { code?: string }): Exclude<SaveOutcome, 'saved'> => (error.code ? 'not_saved' : 'unsure');

// ---- Pure mapping (unit-tested, no I/O) -----------------------------------

export interface DbPosition {
  symbol: string;
  quantity: number;
  average_price: number;
}

/** Weighted-average a buy into an existing position (pure). Sells reduce quantity. */
export function averageIn(
  existing: { quantity: number; average_price: number } | null,
  add: { side: string; quantity: number; fillPrice: number },
): { quantity: number; average_price: number } {
  if (add.side !== 'buy') {
    const remaining = (existing?.quantity ?? 0) - add.quantity;
    return { quantity: Math.max(0, remaining), average_price: existing?.average_price ?? add.fillPrice };
  }
  if (!existing || existing.quantity <= 0) return { quantity: add.quantity, average_price: round2(add.fillPrice) };
  const totalQty = existing.quantity + add.quantity;
  const avg = (existing.average_price * existing.quantity + add.fillPrice * add.quantity) / totalQty;
  return { quantity: totalQty, average_price: round2(avg) };
}

/**
 * Realised P/L for each open buy row when a symbol is closed in full: its own price move less its
 * entry fees, less its share of the exit fee (by quantity), less its own currency cost on the way out.
 * The rows sum to the whole round trip.
 */
export function realisedForClose(
  rows: Array<{ entry_price: number; quantity: number; fees: number | null; exitCurrencyCost?: number }>,
  exitPrice: number,
  exitFee: number,
): number[] {
  const totalQty = rows.reduce((sum, r) => sum + Number(r.quantity), 0);
  return rows.map((r) => {
    const qty = Number(r.quantity);
    const share = totalQty > 0 ? (exitFee * qty) / totalQty : 0;
    return round2((exitPrice - Number(r.entry_price)) * qty - Number(r.fees ?? 0) - share - (r.exitCurrencyCost ?? 0));
  });
}

/** The columns of paper_trades that say which day a buy's price is from, and what it was. */
const BUY_COLUMNS = 'entry_time, entry_price, price_day:signal_snapshot->>priceDay';

/** Buys counted in the shares of a later day: what was paid is the same, for more shares at a lower price. */
const inLaterShares = <Row extends { quantity: number; entry_price?: number | null }>(rows: Row[], factors: number[]) =>
  rows.map((row, i) => ({ ...row, quantity: Number(row.quantity) * factors[i]!, entry_price: Number(row.entry_price) / factors[i]! }));

/** Every factor, or null when one of them is not known. */
const allKnown = (factors: Array<number | null>): number[] | null => (factors.every((factor) => factor !== null) ? (factors as number[]) : null);

interface ClosedRow extends SavedBuy {
  fees: number | null;
  exit_time: string | null;
  exit_price?: number | null;
  realised_pnl: number | null;
  risk_snapshot?: unknown;
}

/**
 * Sales with every row's profit on it. A sale made while the share's splits could not be read was saved with none,
 * and is worked out here now that they can be, the way the sale itself would have been. Nothing is written back.
 * `unknown` holds the shares of those that still cannot be: a missing profit is never counted as nought.
 */
export function withResults<Row extends ClosedRow>(closed: Row[], accountCurrency: string, splitsOf: SplitsOf): { rows: Row[]; unknown: string[] } {
  const sales = new Map<string, Row[]>();
  for (const row of closed) {
    const key = `${row.symbol}|${row.exit_time}`;
    sales.set(key, [...(sales.get(key) ?? []), row]);
  }
  const rows: Row[] = [];
  const unknown = new Set<string>();
  for (const sale of sales.values()) {
    if (sale.every((row) => (row.realised_pnl ?? null) !== null)) {
      rows.push(...sale);
      continue;
    }
    const price = Number(sale[0]!.exit_price ?? 0);
    const factors = allKnown(sale.map((row) => soldBuyBecame(row, row.exit_time!, splitsOf)));
    if (!factors || !(price > 0) || !sale.every((row) => Number(row.entry_price) > 0)) {
      unknown.add(sale[0]!.symbol);
      continue;
    }
    const counted = inLaterShares(sale, factors).map((row) => ({ ...row, exitCurrencyCost: paysCurrencyCost(row) ? currencyCostOn(price * row.quantity, row.symbol, accountCurrency) ?? 0 : 0 }));
    const made = realisedForClose(counted, price, commissionFor(round2(price * counted.reduce((sum, row) => sum + row.quantity, 0))));
    rows.push(...sale.map((row, i) => ({ ...row, realised_pnl: row.realised_pnl ?? made[i]! })));
  }
  return { rows, unknown: [...unknown] };
}

/**
 * One closed trade per full close. Each buy is its own row in paper_trades and a close stamps every
 * open row with the same exit_time, so rows sharing a symbol and exit_time are one round trip.
 */
export function closedRoundTrips(rows: Array<{ symbol: string; exit_time: string | null; realised_pnl: number | null }>): number[] {
  const trips = new Map<string, number>();
  for (const r of rows) {
    if (!r.exit_time) continue;
    const key = `${r.symbol}|${r.exit_time}`;
    trips.set(key, (trips.get(key) ?? 0) + Number(r.realised_pnl ?? 0));
  }
  return [...trips.values()].map(round2);
}

/**
 * Roll persisted rows up into the shared PaperAccountSummary shape (pure). Prices stay in each share's
 * own currency; values and profits are in the account's currency at the rates given. A share with no rate is listed and
 * kept out of every total.
 */
export function rollupPersisted(input: {
  positions: DbPosition[];
  feesBySymbol: Record<string, number>;
  priceOf: (symbol: string) => number;
  startingCash: number;
  equityCurve: number[];
  /** When the last point of it was saved. */
  equityTo?: string;
  fillCount: number;
  /** The account's currency, for the rates given. */
  currency: string;
  /** One figure per closed trade, already in the account's currency. */
  closedRealisedPnls?: number[];
  rates?: PaperRates;
  /** For each share held, the buys still open, with the note each was kept with. */
  openRows?: Array<{ symbol: string; quantity: number; risk_snapshot?: unknown }>;
  /** Closed trades in the total with shares bought before practice trades paid the currency cost. A trade left out for want of a rate is not one. */
  closedBeforeCurrencyCost?: number;
  /** Shares already sold that no rate could be found for. */
  closedNotCounted?: string[];
  /** Shares held that have a price and whose splits since the buy could not be read. `priceOf` gives none for them. */
  heldSplitsUnread?: ReadonlySet<string>;
  /** Shares sold whose result is not known, as their splits could not be read. */
  closedSplitsUnread?: string[];
}): PaperAccountSummary {
  const rates = input.rates ?? ratesFrom([], input.currency);
  const notCounted = new Set([...(input.closedNotCounted ?? []), ...(input.closedSplitsUnread ?? [])]);
  let totalInvested = 0;
  let marketValue = 0;
  let totalPnl = 0;
  const positions = input.positions
    .filter((p) => p.quantity > 0)
    .map((p) => {
      const currentPrice = input.priceOf(p.symbol) || p.average_price;
      const rate = rates.perUnit(p.symbol);
      const cost = p.average_price * p.quantity * (rate ?? 1);
      const mv = currentPrice * p.quantity * (rate ?? 1);
      const fees = input.feesBySymbol[p.symbol] ?? 0;
      const unrealisedPnl = round2(mv - cost - fees * (rate ?? 1));
      const buys = (input.openRows ?? []).filter((row) => row.symbol === p.symbol);
      const before = beforeCurrencyCost(p.symbol, buys, input.currency);
      const paying = buys.filter(paysCurrencyCost).reduce((sum, row) => sum + Number(row.quantity), 0);
      const saleCurrencyCost = currencyCostOn(currentPrice * paying, p.symbol, input.currency);
      if (rate === null) notCounted.add(p.symbol);
      else {
        totalInvested += cost;
        marketValue += mv;
        totalPnl += unrealisedPnl;
      }
      return {
        symbol: p.symbol,
        quantity: p.quantity,
        avgEntryPrice: round2(p.average_price),
        totalFees: round2(fees),
        openedAt: '',
        currentPrice: round2(currentPrice),
        marketValue: round2(mv),
        unrealisedPnl,
        unrealisedPnlPct: cost > 0 ? round2((unrealisedPnl / cost) * 100) : 0,
        // No scan price: the mark is the entry price, so the P/L is fees only and not a measurement.
        ...(input.priceOf(p.symbol) ? {} : { priceMissing: true }),
        ...(input.heldSplitsUnread?.has(p.symbol) ? { splitsUnread: true } : {}),
        currency: tradingCurrency(p.symbol),
        ...(rate === null ? { notCounted: true } : {}),
        ...(before ? { beforeCurrencyCost: before } : {}),
        ...(saleCurrencyCost ? { saleCurrencyCost } : {}),
      };
    });
  const unrealisedPnl = round2(totalPnl);
  const analytics = computeTradeAnalytics(input.closedRealisedPnls ?? []);
  const equity = round2(input.startingCash + analytics.realisedPnl + unrealisedPnl);
  return {
    positions: positions.sort((a, b) => b.marketValue - a.marketValue),
    totalInvested: round2(totalInvested),
    marketValue: round2(marketValue),
    unrealisedPnl,
    unrealisedPnlPct: totalInvested > 0 ? round2((unrealisedPnl / totalInvested) * 100) : 0,
    openPositions: positions.length,
    fillCount: input.fillCount,
    startingEquity: input.startingCash,
    equity,
    equityCurve: input.equityCurve.length >= 1 ? input.equityCurve : [input.startingCash, equity],
    ...(input.equityTo ? { equityTo: input.equityTo } : {}),
    realisedPnl: analytics.realisedPnl,
    closedTrades: analytics.closedTrades,
    wins: analytics.wins,
    losses: analytics.losses,
    winRate: analytics.winRate,
    avgWin: analytics.avgWin,
    avgLoss: analytics.avgLoss,
    expectancy: analytics.expectancy,
    dataSource: 'persisted',
    currency: input.currency,
    ...(rates.used.length ? { rates: rates.used } : {}),
    ...(input.closedBeforeCurrencyCost ? { closedBeforeCurrencyCost: input.closedBeforeCurrencyCost } : {}),
    ...(notCounted.size ? { notCounted: [...notCounted].sort() } : {}),
    ...(input.closedSplitsUnread?.length ? { splitsUnread: [...input.closedSplitsUnread].sort() } : {}),
  };
}

// ---- Auth resolution ------------------------------------------------------

/**
 * Only a clear answer means nobody is signed in: no error, no session, or the sign-in service refusing the
 * session. Too many requests, a lost connection or a reply that is not the service's own is no answer.
 */
export function nobodySignedIn(error: { name?: string; status?: number } | null): boolean {
  if (!error || error.name === 'AuthSessionMissingError') return true;
  const status = error.status ?? 0;
  return error.name === 'AuthApiError' && status >= 400 && status < 500 && status !== 429;
}

/** The signed-in reader, or why there is none. A sign-in that could not be checked is not "nobody is signed in". */
async function resolveWriter(): Promise<{ supabase: ServerClient; userId: string } | false | 'not_saved'> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const { data, error } = await supabase.auth.getUser();
  if (data.user) return { supabase, userId: data.user.id };
  return nobodySignedIn(error) ? false : 'not_saved';
}

/** A read that takes longer than this is answered as one that could not be made. */
export const READ_LIMIT_MS = 8_000;

/** The answer, or `late` once the limit has passed. For reads only: a write that is late may still land. */
async function inTime<T>(read: Promise<T>, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((done) => {
    timer = setTimeout(() => done(late), READ_LIMIT_MS);
  });
  try {
    return await Promise.race([read, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whose alerts a request reads and writes: the reader's own when signed in, none for a visitor, and the
 * session's on a site with no accounts. `unread` when the sign-in could not be checked: do nothing then.
 */
export async function alertOwner(caller: { authenticated: boolean; identity: string }): Promise<{ owner: string | null } | 'unread'> {
  if (caller.authenticated) return { owner: caller.identity };
  if (!siteHasAccounts()) return { owner: DEMO_OWNER };
  const reader = await inTime(resolveWriter().catch(() => 'not_saved' as const), 'not_saved');
  return reader ? 'unread' : { owner: null };
}

export const SIGN_IN_UNREAD = 'Nothing was done because Lyra could not check your sign-in, so try again.';

/**
 * The one id a person's first account can have, so two requests at once cannot each open one. Signed with
 * the server's secret, so nobody else can work it out. An account already open is found by its owner, never
 * by this id, so a changed secret loses nothing. Null with no secret set, as on a copy someone hosts
 * themselves: the database then picks a random id, and there two first requests at once could each open one.
 */
function firstAccountId(userId: string): string | null {
  const secret = configuredSecret();
  if (!secret) return null;
  const hex = createHmac('sha256', secret).update(`lyra-paper-account:${userId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function readAccount(supabase: ServerClient, userId: string) {
  return supabase
    .from('paper_accounts')
    .select('id, starting_cash, currency')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
}

interface PaperAccount {
  id: string;
  starting_cash: number;
  /** The currency its cash, totals and line are in. Set when it is opened and never changed after. */
  currency: string;
}

/** The reader's account, opened on first use. `no_currency`: they have none, and saved cash without saying which currency it is in. */
async function getOrCreateAccount(supabase: ServerClient, userId: string): Promise<PaperAccount | 'no_currency' | null> {
  const { data: existing, error: readErr } = await readAccount(supabase, userId);
  // An unread account is not a missing one. Making another would put the next trade where nobody looks.
  if (readErr) return null;
  if (existing) return existing as PaperAccount;
  const firstId = firstAccountId(userId);
  if (!firstId) console.warn(JSON.stringify({ event: 'lyra.paper_account_no_server_secret' }));
  // Start a NEW account from the user's real available cash, not a $100k fantasy - a beginner
  // should build a track record at the size they can actually deploy. With no cash on file it is a
  // small amount of US dollars, whatever currency they use: the same number in yen would buy nothing.
  const [{ data: profile, error: cashErr }, { data: money, error: currencyErr }] = await Promise.all([
    supabase.from('operator_profiles').select('cash_available').eq('user_id', userId).maybeSingle(),
    supabase.from('profiles').select('base_currency').eq('id', userId).maybeSingle(),
  ]);
  // Unread cash is not "no cash on file": an account opened now would keep the wrong size for good.
  if (cashErr || currencyErr) return null;
  const realCash = Number(profile?.cash_available);
  const hasCash = Number.isFinite(realCash) && realCash > 0;
  // Saved cash is in their own currency. With none saved Lyra asks, and never takes it for US dollars.
  const cashCurrency = hasCash ? String(money?.base_currency ?? '').trim().toUpperCase() : 'USD';
  if (!/^[A-Z]{3}$/.test(cashCurrency)) return 'no_currency';
  // An account keeps the size it opens with. One smaller than the smallest pretend trade could never buy anything, so
  // that one opens as an account with no cash on file does.
  const usesOwn = hasCash && Math.round(realCash) >= amountsIn(cashCurrency)[0];
  const startingCash = usesOwn ? Math.round(realCash) : DEFAULT_PAPER_STARTING_CASH;
  const currency = usesOwn ? cashCurrency : 'USD';
  const account = { user_id: userId, name: PAPER_ACCOUNT_NAME, starting_cash: startingCash, current_cash: startingCash, currency };
  const open = (row: Record<string, unknown>) => supabase.from('paper_accounts').insert([row]).select('id, starting_cash, currency').single();
  let { data: created, error } = await open(firstId ? { id: firstId, ...account } : account);
  if (error?.code === '23505') {
    // Another request opened it between the read and the write, so use that one.
    ({ data: created, error } = await readAccount(supabase, userId));
    // The id is taken and not by this person: the database picks another.
    if (!error && !created) ({ data: created, error } = await open(account));
  }
  if (error || !created) return null;
  return created as PaperAccount;
}

// ---- Public API (auth-aware; safe to call from any request) ----------------

/** Add a point to the equity curve. The curve is a drawing of the account, so a missed point does not undo a trade. */
async function snapshotEquity(supabase: ServerClient, userId: string, account: PaperAccount): Promise<void> {
  try {
    const summary = await readPersistedSummary(supabase, userId, account);
    // A total with a share left out of it is not a point on the account's line, nor is one with a share whose splits were not read.
    if (!summary || summary.notCounted || summary.positions.some((position) => position.splitsUnread)) return;
    await supabase.from('paper_equity_snapshots').insert([
      { user_id: userId, paper_account_id: account.id, equity: summary.equity, unrealised_pnl: summary.unrealisedPnl },
    ]);
  } catch {
    // The trade is already kept.
  }
}

/**
 * Save a simulated fill for a signed-in reader, once for each order. Answers false when there is no
 * account to save to, and `already_filled` for an order that was saved before. A kept fill comes back with
 * its currency cost, worked out here because only the account knows its own currency. Never throws.
 */
export async function persistFillIfAuthed(fill: PaperFill, intent: OrderIntent, idea?: PaperIdea): Promise<false | KeptFill | FillNotKept> {
  const writer = await resolveWriter().catch(() => 'not_saved' as const);
  if (!writer || writer === 'not_saved') return writer;
  const key = `${writer.userId}:${intent.id}`;
  const first = fillSaves.get(key);
  if (first) {
    const outcome = await first;
    return typeof outcome === 'object' ? 'already_filled' : outcome;
  }
  const save = saveFill(writer, fill, intent, idea);
  fillSaves.set(key, save);
  const outcome = await save;
  // Nothing was kept, so the same order can be tried again. An unsure one is not: it could buy twice.
  if (typeof outcome === 'string' && outcome !== 'unsure') fillSaves.delete(key);
  return outcome;
}

/** Whether the signed-in reader's order was saved. A save of it still being made here is waited for. Never throws. */
export async function orderSaved(orderId: string): Promise<boolean | 'unread'> {
  try {
    const writer = await resolveWriter();
    // With no account to look in, a pretend trade may still be in this server's memory, so "not bought" is not known.
    if (!writer || writer === 'not_saved') return 'unread';
    await fillSaves.get(`${writer.userId}:${orderId}`);
    const { data, error } = await writer.supabase.from('paper_trades').select('id').eq('user_id', writer.userId).eq('source_order_id', orderId).limit(1);
    return error || !data ? 'unread' : data.length > 0;
  } catch {
    return 'unread';
  }
}

/**
 * A buy must fit the cash the account has now, not when it was proposed. Null: it does. An order that was
 * saved before is let through, because its own cost is what used the cash, and the save adds nothing for it.
 */
async function refusedForCash(supabase: ServerClient, userId: string, account: PaperAccount, fill: PaperFill, orderId: string): Promise<'not_saved' | FillRefused | null> {
  const summary = await readPersistedSummary(supabase, userId, account);
  if (!summary) return 'not_saved';
  const room = await practiceRoom(summary, fill.symbol);
  if (!room) return 'no_rate';
  if (!isOverCash(room, fill)) return null;
  // Until migration 134 there is no order id to look for: that read fails, and the buy is refused.
  const { data: before } = await supabase.from('paper_trades').select('id').eq('user_id', userId).eq('source_order_id', orderId).limit(1);
  return before?.length ? null : 'over_cash';
}

/** The trade, then the averaged position, then the order line and a point on the equity curve. */
async function saveFill({ supabase, userId }: { supabase: ServerClient; userId: string }, simulated: PaperFill, intent: OrderIntent, idea?: PaperIdea): Promise<KeptFill | FillNotKept> {
  let started = false;
  try {
    const account = await getOrCreateAccount(supabase, userId);
    if (!account) return 'not_saved';
    if (account === 'no_currency') return account;
    const fill: PaperFill = { ...simulated, currencyCost: currencyCostOn(simulated.notional, simulated.symbol, account.currency) };
    // One column holds every cost of the buy. The currency part is also noted beside it, which is how a trade
    // that pays it is told from one made before practice trades did.
    const fees = round2(fill.simulatedFee + (fill.currencyCost ?? 0));
    let exchange: { rate: number; from: string; to: string; day: string } | undefined;
    if (fill.side === 'buy') {
      const refused = await refusedForCash(supabase, userId, account, fill, intent.id);
      if (refused) return refused;
      // The rate this buy was worked out at, kept with the trade from 26 Dec 2026 so a later gain can be split into
      // share price and currency. Only where money was changed. A trade from before has none, and nothing is back-filled.
      const rate = account.currency ? (await paperRates([fill.symbol], account.currency)).used[0] : undefined;
      if (rate) exchange = { rate: rate.rate, from: rate.from, to: rate.to, day: rate.session };
    }
    const risk = { ...intent.riskSnapshot, currency_cost: fill.currencyCost, ...(exchange ? { exchange_rate: exchange } : {}) };

    // A buy is saved in one step: all of it or none, and the same order never twice (migration 134).
    if (fill.side === 'buy') {
      started = true;
      const { data, error } = await supabase.rpc('save_paper_fill', {
        p_account_id: account.id,
        p_order_id: intent.id,
        p_symbol: fill.symbol,
        p_quantity: fill.quantity,
        p_fill_price: fill.fillPrice,
        p_fee: fees,
        p_slippage: fill.simulatedSlippage,
        p_reason_code: intent.reasonCode,
        p_signal: intent.signalSnapshot ?? null,
        p_risk: risk,
        p_thesis: intent.aiExplanation ? { ai_explanation: intent.aiExplanation } : null,
        ...(idea ? { p_idea: ideaForSave(idea) } : {}),
      });
      if (!error) {
        const kept = (data as Array<{ saved_trade_id: string; already_saved: boolean }> | null)?.[0];
        if (!kept) return 'unsure';
        // Another server, or this one before a restart, saved it. Telling it as a new fill would name a new price.
        if (kept.already_saved) return 'already_filled';
        await snapshotEquity(supabase, userId, account);
        if (idea) await noteLyrasReading({ tradeId: kept.saved_trade_id, userId, fill, signal: intent.signalSnapshot });
        return { fill };
      }
      // Until 134 is applied the function is not there, nothing was written, and the steps below save it.
      if (error.code !== 'PGRST202' && error.code !== '42883') return afterError(error);
      // The older steps have nowhere to keep an idea. Saving the trade without it would lose the reader's reason in silence.
      if (idea) return 'not_saved';
      started = false;
    }

    // Read before anything is written. An unread position is not an empty one: averaging a buy into
    // nothing would replace the shares already held.
    const { data: existing, error: readErr } = await supabase
      .from('paper_positions')
      .select('quantity, average_price')
      .eq('paper_account_id', account.id)
      .eq('symbol', fill.symbol)
      .maybeSingle();
    if (readErr) return 'not_saved';
    const existingPos = existing as { quantity: number; average_price: number } | null;
    const next = averageIn(existingPos, fill);
    // Only preserve opened_at when updating a still-OPEN position; reset it on re-entry after a close-out.
    const isReentry = !existingPos || Number(existingPos.quantity) <= 0;
    const now = new Date().toISOString();

    // The trade row is the canonical fill record; if it fails, nothing else is written.
    started = true;
    const { data: trade, error: tradeErr } = await supabase
      .from('paper_trades')
      .insert([
        {
          user_id: userId,
          paper_account_id: account.id,
          symbol: fill.symbol,
          entry_time: now,
          entry_price: fill.fillPrice,
          quantity: fill.quantity,
          fees,
          slippage: fill.simulatedSlippage,
          signal_snapshot: intent.signalSnapshot ?? null,
          risk_snapshot: risk,
          thesis_snapshot: intent.aiExplanation ? { ai_explanation: intent.aiExplanation } : null,
        },
      ])
      .select('id')
      .single();
    if (tradeErr || !trade) return tradeErr ? afterError(tradeErr) : 'unsure';

    const { error: posErr } = await supabase.from('paper_positions').upsert(
      [
        {
          user_id: userId,
          paper_account_id: account.id,
          symbol: fill.symbol,
          quantity: next.quantity,
          average_price: next.average_price,
          opened_at: isReentry ? now : undefined,
          updated_at: now,
        },
      ],
      { onConflict: 'paper_account_id,symbol' },
    );
    if (posErr) {
      // A trade with no position is half a fill. If the position was refused, take back the one row
      // just written, so nothing is kept. If that cannot be done, or cannot be known, say so.
      if (afterError(posErr) === 'unsure') return 'unsure';
      const { error: undoErr } = await supabase.from('paper_trades').delete().eq('id', (trade as { id: string }).id);
      return undoErr ? 'unsure' : 'not_saved';
    }

    // The account is now right. The order line and the curve are a record beside it.
    const { error: orderErr } = await supabase.from('paper_orders').insert([
      {
        user_id: userId,
        paper_account_id: account.id,
        symbol: fill.symbol,
        side: fill.side,
        order_type: 'market',
        quantity: fill.quantity,
        status: 'filled',
        reason_code: intent.reasonCode,
        filled_at: now,
      },
    ]);
    // The code only: a message could carry a name into the logs.
    if (orderErr) console.warn(JSON.stringify({ event: 'lyra.paper_order_line_failed', code: orderErr.code ?? 'unknown' }));
    await snapshotEquity(supabase, userId, account);
    return { fill };
  } catch {
    return started ? 'unsure' : 'not_saved';
  }
}

interface SoldRow {
  quantity: number;
  exit_price: number | null;
  realised_pnl: number | null;
  exit_time: string | null;
  risk_snapshot?: unknown;
}

/** The newest sales of a name that add up to `quantity` shares, at the price and profit that were saved. */
async function newestSales(supabase: ServerClient, accountId: string, symbol: string, quantity: number): Promise<{ quantity: number; proceeds: number; realisedPnl: number | null; rows: SoldRow[] } | 'unread'> {
  const sold = { quantity: 0, proceeds: 0, realisedPnl: 0 as number | null, rows: [] as SoldRow[] };
  if (!(quantity > 1e-9)) return sold;
  const { data, error } = await supabase
    .from('paper_trades')
    .select('quantity, exit_price, realised_pnl, exit_time, risk_snapshot')
    .eq('paper_account_id', accountId)
    .eq('symbol', symbol);
  if (error) return 'unread';
  const closed = ((data ?? []) as SoldRow[])
    .filter((row) => row.exit_time)
    .sort((a, b) => Date.parse(b.exit_time ?? '') - Date.parse(a.exit_time ?? ''));
  for (const row of closed) {
    if (sold.quantity >= quantity - 1e-9) break;
    sold.quantity += Number(row.quantity);
    sold.proceeds += Number(row.quantity) * Number(row.exit_price);
    // Saved with no profit when the share's splits could not be read: then the whole is not known either.
    sold.realisedPnl = sold.realisedPnl === null || row.realised_pnl === null ? null : sold.realisedPnl + Number(row.realised_pnl ?? 0);
    sold.rows.push(row);
  }
  return sold;
}

/**
 * Save a full close for a signed-in reader: mark the open trade rows closed with their realised P/L,
 * delete the position, then the sell line and a point on the equity curve. Answers false when there is
 * no account to save to. Never throws. A saved close carries its realised P/L, from the reader's own rows.
 * Shares bought before practice trades paid the currency cost do not pay it on the way out either.
 *
 * Splits since each buy are counted, up to the day the sale's price is from: 10 shares at US$100 are 100 at US$10
 * after a 10-for-1. When they could not be read the sale is still saved, with no profit on it, and `realisedPnl` is
 * null: a made-up loss is never kept. The price paid and the number of shares stay as they were saved.
 */
export async function persistCloseIfAuthed(symbol: string, exitPrice: number, exitFee: number, priceDay: string | null): Promise<false | Exclude<SaveOutcome, 'saved'> | { realisedPnl: number | null; exitPrice: number; currencyCost: number | null; beforeCurrencyCost?: BeforeCurrencyCost }> {
  let started = false;
  try {
    const writer = await resolveWriter();
    if (!writer || writer === 'not_saved') return writer;
    const { supabase, userId } = writer;
    const account = await getOrCreateAccount(supabase, userId);
    if (!account || account === 'no_currency') return 'not_saved';
    const sym = symbol.toUpperCase();
    const now = new Date().toISOString();

    const { data: openTrades, error } = await supabase
      .from('paper_trades')
      .select(`id, symbol, quantity, fees, risk_snapshot, ${BUY_COLUMNS}`)
      .eq('paper_account_id', account.id)
      .eq('symbol', sym)
      .is('exit_time', null);
    if (error) return 'not_saved';

    const open = (openTrades ?? []) as unknown as Array<SavedBuy & { id: string; fees: number | null; risk_snapshot?: unknown }>;
    const openQty = open.reduce((sum, t) => sum + Number(t.quantity), 0);
    const { data: held, error: heldErr } = await supabase.from('paper_positions').select('quantity').eq('paper_account_id', account.id).eq('symbol', sym).maybeSingle();
    if (heldErr) return 'not_saved';
    // More shares held than there are open trades: an earlier close kept some of the sale and stopped. This
    // finishes it, and those shares keep the price and profit they were saved with.
    const earlier = await newestSales(supabase, account.id, sym, Number(held?.quantity ?? 0) - openQty);
    if (earlier === 'unread') return 'not_saved';
    const totalQty = openQty + earlier.quantity;
    const saleCost = (row: { quantity: number; risk_snapshot?: unknown }, price: number) => (paysCurrencyCost(row) ? currencyCostOn(price * Number(row.quantity), sym, account.currency) : 0);
    // The splits are only read when one could be there: a day has passed between the buy's price and the sale's.
    const became = (row: SavedBuy, splitsOf: SplitsOf) => (priceDay ? buyBecame(row, priceDay, splitsOf) : soldBuyBecame(row, now, splitsOf));
    const splitsOf = await readTradeSplits(open.some((row) => became(row, () => null) === null) ? [sym] : []);
    const factors = allKnown(open.map((row) => became(row, splitsOf)));
    const counted = factors && inLaterShares(open, factors);
    const charged = counted?.map((row) => ({ ...row, exitCurrencyCost: saleCost(row, exitPrice) ?? 0 })) ?? null;
    const realisedRows = charged && realisedForClose(charged, exitPrice, totalQty > 0 ? (exitFee * openQty) / totalQty : exitFee);
    const soldQty = (counted ?? open).reduce((sum, row) => sum + Number(row.quantity), 0) + earlier.quantity;
    for (const [i, t] of open.entries()) {
      const { error: rowErr } = await supabase
        .from('paper_trades')
        .update({ exit_time: now, exit_price: exitPrice, realised_pnl: realisedRows ? realisedRows[i] : null, exit_reason: 'manual_close' })
        .eq('id', t.id);
      // The first row refused means nothing has changed. After that, part of the close is kept.
      if (rowErr) return started ? 'unsure' : afterError(rowErr);
      started = true;
    }

    const { error: posErr } = await supabase.from('paper_positions').delete().eq('paper_account_id', account.id).eq('symbol', sym);
    if (posErr) return started ? 'unsure' : afterError(posErr);
    started = true;

    const { error: orderErr } = await supabase.from('paper_orders').insert([
      { user_id: userId, paper_account_id: account.id, symbol: sym, side: 'sell', order_type: 'market', quantity: soldQty, status: 'filled', reason_code: 'manual_close', filled_at: now },
    ]);
    if (orderErr) console.warn(JSON.stringify({ event: 'lyra.paper_order_line_failed', code: orderErr.code ?? 'unknown' }));
    await snapshotEquity(supabase, userId, account);
    // Last, because it can wait on an outside price and the sale is already kept.
    await noteIndexAtSale({ tradeIds: open.map((trade) => trade.id), userId, symbol: sym, priceDay });
    const before = beforeCurrencyCost(sym, [...open, ...earlier.rows], account.currency);
    return {
      // Worked out on the value sold, so it is not known either when the number of shares is not.
      currencyCost: charged && round2(charged.reduce((sum, row) => sum + row.exitCurrencyCost, 0) + earlier.rows.reduce((sum, row) => sum + (saleCost(row, Number(row.exit_price)) ?? 0), 0)),
      ...(before ? { beforeCurrencyCost: before } : {}),
      realisedPnl: realisedRows && earlier.realisedPnl !== null ? round2(realisedRows.reduce((sum, pnl) => sum + pnl, earlier.realisedPnl)) : null,
      // One price for the whole close: the average, when part of it was sold earlier at another one.
      exitPrice: earlier.quantity ? Math.round(((earlier.proceeds + (soldQty - earlier.quantity) * exitPrice) / soldQty) * 10_000) / 10_000 : exitPrice,
    };
  } catch {
    return started ? 'unsure' : 'not_saved';
  }
}

export async function readPersistedSummary(
  supabase: ServerClient,
  userId: string,
  account: PaperAccount,
): Promise<PaperAccountSummary | null> {
  const data = await getDashboardData();
  const signalOf = (symbol: string) => data.signals.find((s) => s.symbol === symbol);

  const [posRes, tradeRes, snapRes] = await Promise.all([
    supabase.from('paper_positions').select('symbol, quantity, average_price').eq('paper_account_id', account.id),
    supabase.from('paper_trades').select(`symbol, quantity, fees, exit_time, exit_price, realised_pnl, risk_snapshot, ${BUY_COLUMNS}`).eq('paper_account_id', account.id),
    supabase
      .from('paper_equity_snapshots')
      .select('equity, captured_at')
      .eq('paper_account_id', account.id)
      // The newest ones: an account with more points than this would otherwise end its line on an old one.
      .order('captured_at', { ascending: false })
      .limit(120),
  ]);
  // If the core reads errored (RLS/network), null says it could not be read: never an empty account
  // that looks like data loss.
  if (posRes.error || tradeRes.error) return null;
  const posRows = posRes.data;
  const tradeRows = (tradeRes.data ?? []) as unknown as ClosedRow[];
  // Read newest first, drawn oldest first.
  const snapRows = [...((snapRes.data ?? []) as Array<{ equity: number; captured_at: string }>)].reverse();

  // Fees on still-OPEN entries reduce unrealised P/L; closed entries' fees are already in realised_pnl.
  const feesBySymbol: Record<string, number> = {};
  for (const t of tradeRows) {
    if (!t.exit_time) feesBySymbol[t.symbol] = round2((feesBySymbol[t.symbol] ?? 0) + (t.fees ?? 0));
  }

  const currency = account.currency.toUpperCase();
  const openRows = tradeRows.filter((t) => !t.exit_time);
  // The day a share's mark is from. Null with no mark: it is then valued at what was paid, and no split is asked about.
  const markDay = (symbol: string) => {
    const signal = signalOf(symbol);
    return signal && markPrice(signal) ? priceDayOf(signal) ?? exchangeDay(new Date(), exchangeOf(symbol)) : null;
  };
  const became = (row: SavedBuy, splitsOf: SplitsOf) => {
    const day = markDay(row.symbol);
    return day ? buyBecame(row, day, splitsOf) : 1;
  };
  const askSplits = [
    ...openRows.filter((row) => became(row, () => null) === null),
    ...tradeRows.filter((row) => row.exit_time && (row.realised_pnl ?? null) === null),
  ].map((row) => row.symbol);
  const [rates, splitsOf] = await Promise.all([
    paperRates([...((posRows ?? []) as DbPosition[]), ...tradeRows].map((row) => row.symbol), currency),
    readTradeSplits(askSplits),
  ]);
  const heldSplitsUnread = new Set<string>();
  const positions = ((posRows ?? []) as DbPosition[]).map((p) => {
    const saved = { symbol: p.symbol, quantity: Number(p.quantity), average_price: Number(p.average_price) };
    const buys = openRows.filter((row) => row.symbol === p.symbol);
    const held = heldInLaterShares(saved, buys, buys.map((row) => became(row, splitsOf)));
    if (!held) heldSplitsUnread.add(p.symbol);
    return held ?? saved;
  });
  const { rows: closed, unknown: closedSplitsUnread } = withResults(tradeRows.filter((t) => t.exit_time), currency, splitsOf);
  const inOwnCurrency = closed.flatMap((t) => {
    const rate = rates.perUnit(t.symbol);
    return rate === null ? [] : [{ ...t, realised_pnl: Number(t.realised_pnl ?? 0) * rate }];
  });

  return withPriceSessions(rollupPersisted({
    positions,
    feesBySymbol,
    // A price from after a split that could not be read is not set against what was paid before it.
    priceOf: (symbol) => (heldSplitsUnread.has(symbol) ? 0 : markPrice(signalOf(symbol))),
    heldSplitsUnread,
    closedSplitsUnread,
    startingCash: Number(account.starting_cash) || DEFAULT_PAPER_STARTING_CASH,
    equityCurve: snapRows.map((s) => Number(s.equity)),
    equityTo: snapRows.at(-1)?.captured_at,
    fillCount: tradeRows.length,
    closedRealisedPnls: closedRoundTrips(inOwnCurrency),
    openRows: openRows.map((row) => ({ ...row, quantity: Number(row.quantity) * (became(row, splitsOf) ?? 1) })),
    closedBeforeCurrencyCost: new Set(inOwnCurrency.filter((t) => beforeCurrencyCost(t.symbol, [t], currency)).map((t) => `${t.symbol}|${t.exit_time}`)).size,
    closedNotCounted: closed.filter((t) => rates.perUnit(t.symbol) === null).map((t) => t.symbol),
    rates,
    currency,
  }), data);
}

/**
 * The practice account to show: the reader's own when they are signed in, an empty one marked signedOut
 * when nobody is, and null when it could not be read. The session store is only for a site with no
 * accounts at all.
 */
export async function getPaperAccountSummaryAuthAware(): Promise<PaperAccountSummary | null> {
  return inTime(readSummary(), null);
}

async function readSummary(): Promise<PaperAccountSummary | null> {
  const hasAccounts = siteHasAccounts();
  try {
    const writer = await resolveWriter();
    if (writer === 'not_saved') return null;
    if (writer) {
      const account = await getOrCreateAccount(writer.supabase, writer.userId);
      if (account === 'no_currency') return { ...emptyPaperAccountSummary(), needsCurrency: true };
      return account ? await readPersistedSummary(writer.supabase, writer.userId, account) : null;
    }
  } catch {
    return hasAccounts ? null : getInMemorySummary();
  }
  // It says nobody is signed in, so the page can say a fill made now is not saved. The pretend money is US dollars, as it is for anyone with no cash saved.
  return hasAccounts ? { ...emptyPaperAccountSummary(), currency: 'USD', signedOut: true } : getInMemorySummary();
}
