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
import { markPrice } from '@/lib/mark-price';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getDashboardData } from '@/lib/data';
import { DEFAULT_PAPER_STARTING_CASH } from '@/lib/edge/costs';
import { getPaperAccountSummary as getInMemorySummary, emptyPaperAccountSummary, computeTradeAnalytics, type PaperAccountSummary } from './paper-account-store';
import type { OrderIntent } from './types';
import type { PaperFill } from './paper-bot';

type ServerClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

const round2 = (n: number) => Math.round(n * 100) / 100;
const PAPER_ACCOUNT_NAME = 'Lyra Paper';

// Idempotency: a fill is identified by its intent's idempotency key. If executeBotRun is retried
// (network hiccup, double tap), we must not double-insert the order/trade/position. Process-scoped;
// a DB unique constraint is the durable backstop when this graduates past the demo path.
const persistedFillKeys = new Set<string>();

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
 * entry fees, less its share of the exit fee (by quantity). The rows sum to the whole round trip.
 */
export function realisedForClose(
  rows: Array<{ entry_price: number; quantity: number; fees: number | null }>,
  exitPrice: number,
  exitFee: number,
): number[] {
  const totalQty = rows.reduce((sum, r) => sum + Number(r.quantity), 0);
  return rows.map((r) => {
    const qty = Number(r.quantity);
    const share = totalQty > 0 ? (exitFee * qty) / totalQty : 0;
    return round2((exitPrice - Number(r.entry_price)) * qty - Number(r.fees ?? 0) - share);
  });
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

/** Roll persisted rows up into the shared PaperAccountSummary shape (pure). */
export function rollupPersisted(input: {
  positions: DbPosition[];
  feesBySymbol: Record<string, number>;
  priceOf: (symbol: string) => number;
  startingCash: number;
  equityCurve: number[];
  fillCount: number;
  closedRealisedPnls?: number[];
}): PaperAccountSummary {
  let totalInvested = 0;
  let marketValue = 0;
  let totalPnl = 0;
  const positions = input.positions
    .filter((p) => p.quantity > 0)
    .map((p) => {
      const currentPrice = input.priceOf(p.symbol) || p.average_price;
      const cost = p.average_price * p.quantity;
      const mv = currentPrice * p.quantity;
      const fees = input.feesBySymbol[p.symbol] ?? 0;
      totalInvested += cost;
      marketValue += mv;
      const unrealisedPnl = round2(mv - cost - fees);
      totalPnl += unrealisedPnl;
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
    realisedPnl: analytics.realisedPnl,
    closedTrades: analytics.closedTrades,
    winRate: analytics.winRate,
    avgWin: analytics.avgWin,
    avgLoss: analytics.avgLoss,
    expectancy: analytics.expectancy,
    dataSource: 'persisted',
  };
}

// ---- Auth resolution ------------------------------------------------------

/** The signed-in user + RLS client, or null when Supabase is unconfigured / no session (demo mode). */
async function resolveAuthed(): Promise<{ supabase: ServerClient; userId: string } | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { supabase, userId: data.user.id };
}

async function getOrCreateAccount(supabase: ServerClient, userId: string): Promise<{ id: string; starting_cash: number } | null> {
  const { data: existing } = await supabase
    .from('paper_accounts')
    .select('id, starting_cash')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (existing) return existing as { id: string; starting_cash: number };
  // Start a NEW account from the user's real available cash, not a $100k fantasy - a beginner
  // should build a track record at the size they can actually deploy. Fall back to a realistic
  // small-account default when no cash is on file yet.
  const { data: profile } = await supabase
    .from('operator_profiles')
    .select('cash_available')
    .eq('user_id', userId)
    .maybeSingle();
  const realCash = Number(profile?.cash_available);
  const startingCash = Number.isFinite(realCash) && realCash > 0 ? Math.round(realCash) : DEFAULT_PAPER_STARTING_CASH;
  const { data: created, error } = await supabase
    .from('paper_accounts')
    .insert([{ user_id: userId, name: PAPER_ACCOUNT_NAME, starting_cash: startingCash, current_cash: startingCash, currency: 'USD' }])
    .select('id, starting_cash')
    .single();
  if (error || !created) return null;
  return created as { id: string; starting_cash: number };
}

// ---- Public API (auth-aware; safe to call from any request) ----------------

/**
 * Persist a simulated fill if the caller is an authenticated Supabase user. Records the order +
 * trade, updates the averaged position, and snapshots equity. No-op (returns false) in demo mode.
 * Best-effort: never throws into the caller.
 */
export async function persistFillIfAuthed(fill: PaperFill, intent: OrderIntent): Promise<boolean> {
  try {
    const auth = await resolveAuthed();
    if (!auth) return false;
    const { supabase, userId } = auth;
    // Idempotent: if this exact fill was already persisted this session, do nothing and report success.
    const idemKey = intent.idempotencyKey || intent.id;
    if (idemKey && persistedFillKeys.has(idemKey)) return true;
    const account = await getOrCreateAccount(supabase, userId);
    if (!account) return false;
    const now = new Date().toISOString();

    await supabase.from('paper_orders').insert([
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

    // The trade row is the canonical fill record; if it fails, do not write a position/snapshot
    // that would misrepresent the account.
    const { error: tradeErr } = await supabase.from('paper_trades').insert([
      {
        user_id: userId,
        paper_account_id: account.id,
        symbol: fill.symbol,
        entry_time: now,
        entry_price: fill.fillPrice,
        quantity: fill.quantity,
        fees: fill.simulatedFee,
        slippage: fill.simulatedSlippage,
        signal_snapshot: intent.signalSnapshot ?? null,
        risk_snapshot: intent.riskSnapshot ?? null,
        thesis_snapshot: intent.aiExplanation ? { ai_explanation: intent.aiExplanation } : null,
      },
    ]);
    if (tradeErr) return false;

    const { data: existing } = await supabase
      .from('paper_positions')
      .select('quantity, average_price')
      .eq('paper_account_id', account.id)
      .eq('symbol', fill.symbol)
      .maybeSingle();
    const existingPos = existing as { quantity: number; average_price: number } | null;
    const next = averageIn(existingPos, fill);
    // Only preserve opened_at when updating a still-OPEN position; reset it on re-entry after a close-out.
    const isReentry = !existingPos || Number(existingPos.quantity) <= 0;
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
    if (posErr) return false; // a failed position write must not produce a misleading equity snapshot

    // Snapshot equity from the freshly-marked summary so the durable curve is accurate.
    const summary = await readPersistedSummary(supabase, userId, account);
    if (summary) {
      await supabase.from('paper_equity_snapshots').insert([
        { user_id: userId, paper_account_id: account.id, equity: summary.equity, unrealised_pnl: summary.unrealisedPnl },
      ]);
    }
    if (idemKey) persistedFillKeys.add(idemKey); // mark persisted only after the writes succeeded
    return true;
  } catch {
    return false; // persistence is best-effort; the in-memory record already succeeded
  }
}

/**
 * Persist a full close for a symbol if authed: mark the open trade rows closed (with realised P/L),
 * record the sell order, delete the position, snapshot equity. No-op in demo mode; best-effort.
 */
export async function persistCloseIfAuthed(symbol: string, exitPrice: number, exitFee: number): Promise<boolean> {
  try {
    const auth = await resolveAuthed();
    if (!auth) return false;
    const { supabase, userId } = auth;
    const account = await getOrCreateAccount(supabase, userId);
    if (!account) return false;
    const sym = symbol.toUpperCase();
    const now = new Date().toISOString();

    const { data: openTrades, error } = await supabase
      .from('paper_trades')
      .select('id, entry_price, quantity, fees')
      .eq('paper_account_id', account.id)
      .eq('symbol', sym)
      .is('exit_time', null);
    if (error) return false;

    const open = (openTrades ?? []) as Array<{ id: string; entry_price: number; quantity: number; fees: number | null }>;
    const totalQty = open.reduce((sum, t) => sum + Number(t.quantity), 0);
    const realisedRows = realisedForClose(open, exitPrice, exitFee);
    for (const [i, t] of open.entries()) {
      await supabase
        .from('paper_trades')
        .update({ exit_time: now, exit_price: exitPrice, realised_pnl: realisedRows[i], exit_reason: 'manual_close' })
        .eq('id', t.id);
    }

    await supabase.from('paper_orders').insert([
      { user_id: userId, paper_account_id: account.id, symbol: sym, side: 'sell', order_type: 'market', quantity: totalQty, status: 'filled', reason_code: 'manual_close', filled_at: now },
    ]);
    await supabase.from('paper_positions').delete().eq('paper_account_id', account.id).eq('symbol', sym);

    const summary = await readPersistedSummary(supabase, userId, account);
    if (summary) {
      await supabase.from('paper_equity_snapshots').insert([
        { user_id: userId, paper_account_id: account.id, equity: summary.equity, unrealised_pnl: summary.unrealisedPnl },
      ]);
    }
    return true;
  } catch {
    return false;
  }
}

export async function readPersistedSummary(
  supabase: ServerClient,
  userId: string,
  account: { id: string; starting_cash: number },
): Promise<PaperAccountSummary | null> {
  const data = await getDashboardData();
  const priceOf = (symbol: string) => markPrice(data.signals.find((s) => s.symbol === symbol));

  const [posRes, tradeRes, snapRes] = await Promise.all([
    supabase.from('paper_positions').select('symbol, quantity, average_price').eq('paper_account_id', account.id),
    supabase.from('paper_trades').select('symbol, fees, exit_time, realised_pnl').eq('paper_account_id', account.id),
    supabase
      .from('paper_equity_snapshots')
      .select('equity, captured_at')
      .eq('paper_account_id', account.id)
      .order('captured_at', { ascending: true })
      .limit(120),
  ]);
  // If the core reads errored (RLS/network), return null so the caller falls back to in-memory
  // rather than rendering an empty account that looks like data loss.
  if (posRes.error || tradeRes.error) return null;
  const posRows = posRes.data;
  const tradeRows = (tradeRes.data ?? []) as Array<{ symbol: string; fees: number | null; exit_time: string | null; realised_pnl: number | null }>;
  const snapRows = snapRes.data;

  // Fees on still-OPEN entries reduce unrealised P/L; closed entries' fees are already in realised_pnl.
  const feesBySymbol: Record<string, number> = {};
  for (const t of tradeRows) {
    if (!t.exit_time) feesBySymbol[t.symbol] = round2((feesBySymbol[t.symbol] ?? 0) + (t.fees ?? 0));
  }

  return rollupPersisted({
    positions: ((posRows ?? []) as DbPosition[]).map((p) => ({ symbol: p.symbol, quantity: Number(p.quantity), average_price: Number(p.average_price) })),
    feesBySymbol,
    priceOf,
    startingCash: Number(account.starting_cash) || DEFAULT_PAPER_STARTING_CASH,
    equityCurve: ((snapRows ?? []) as Array<{ equity: number }>).map((s) => Number(s.equity)),
    fillCount: tradeRows.length,
    closedRealisedPnls: closedRoundTrips(tradeRows),
  });
}

/**
 * Auth-aware account summary: persisted (durable, per-user) for a signed-in user, else the in-memory
 * session summary (demo). This is what the /api/trading/paper-account endpoint + the CLI should read.
 */
export async function getPaperAccountSummaryAuthAware(): Promise<PaperAccountSummary> {
  const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL);
  try {
    const auth = await resolveAuthed();
    if (auth) {
      const account = await getOrCreateAccount(auth.supabase, auth.userId);
      if (account) {
        const summary = await readPersistedSummary(auth.supabase, auth.userId, account);
        if (summary) return summary;
      }
    } else if (supabaseConfigured) {
      // Configured deploy, no session: the shared in-memory store holds other operators' fills,
      // so return an empty account rather than leak them. Only demo mode reads the in-memory store.
      // It says nobody is signed in, so the page can say a fill made now is not saved.
      return { ...emptyPaperAccountSummary(), signedOut: true };
    }
  } catch {
    // In a configured deploy an auth/read failure must not fall back to the shared store.
    if (supabaseConfigured) return emptyPaperAccountSummary();
  }
  return getInMemorySummary();
}
