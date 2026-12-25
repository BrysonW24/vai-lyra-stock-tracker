/**
 * The call record (board rows 287 and 288): each trim, exit or wait call the home screen showed, kept
 * with the price and what the engine saw, so how it turned out can be measured later.
 *
 * Owner only. Direct calls exist only for `directCallsAllowed`; nothing here words a call, shows one
 * to anyone else, or changes what a card says. The nightly worker fills the outcomes
 * (workers/stock_scanner/call_outcomes.py). SERVER ONLY.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CallRow } from '@/lib/calls/summary';
import type { PortfolioAction, PortfolioActionKind } from '@/lib/portfolio-actions';
import { onePerName } from '@/lib/portfolio-totals';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { tradeCurrency } from '@/lib/symbols';
import type { PortfolioHolding } from '@/types/scanner';

export type Call = 'exit' | 'trim' | 'wait';

const CALL_OF: Partial<Record<PortfolioActionKind, Call>> = {
  exit_invalidated: 'exit',
  cut_loss: 'exit',
  reduce_risk: 'trim',
  take_profit: 'trim',
  // Not `trim_concentration`: a holding past the size limit is said as a fact to everyone, so there is no call to measure.
};

export interface CallMade {
  symbol: string;
  call: Call;
  kind: PortfolioActionKind;
  price: number;
  currency: string | null;
  context: Record<string, unknown>;
}

/** A price that can be measured from: read, and not in doubt over a share split. */
const usable = (h: PortfolioHolding) => Number.isFinite(h.currentPrice) && h.currentPrice > 0 && !h.splitCheck && !h.splitUnclear && !h.retired;

function made(h: PortfolioHolding, call: Call, kind: PortfolioActionKind): CallMade {
  const finite = (value: number) => (Number.isFinite(value) ? value : null);
  return {
    symbol: h.symbol,
    call,
    kind,
    price: h.currentPrice,
    // No currency stored when Lyra cannot tell: it is never recorded as dollars.
    currency: tradeCurrency(h.symbol, h.currency) === 'unknown' ? null : tradeCurrency(h.symbol, h.currency),
    context: {
      movePct: finite(h.unrealisedPnlPercent),
      weightPct: finite(h.portfolioWeight),
      riskState: h.riskState,
      score: h.scanned === false ? null : h.signalScore,
      scoreDelta: h.scanned === false ? null : h.scoreDelta,
      priceAsOf: h.priceAsOf ?? null,
      // The exchange day the price is from: on a daily read the stamp above is when Lyra read it.
      priceDay: h.priceBarDay ?? h.priceSessionDate ?? null,
    },
  };
}

/**
 * The calls in the DIRECT cards just built. "Wait" is recorded only when Lyra said it: the whole book
 * needing nothing, one per holding.
 */
export function callsFrom(actions: PortfolioAction[], holdings: PortfolioHolding[]): CallMade[] {
  const bySymbol = new Map(onePerName(holdings).filter(usable).map((holding) => [holding.symbol, holding]));
  if (actions.some((action) => action.id === 'all-clear')) return [...bySymbol.values()].map((holding) => made(holding, 'wait', 'all_clear'));

  return actions.flatMap((action) => {
    const call = CALL_OF[action.kind];
    const holding = action.symbol ? bySymbol.get(action.symbol) : undefined;
    // "Extended" with no move to read is a fact on the card, not a call.
    if (!call || !holding || (action.kind === 'take_profit' && !Number.isFinite(holding.unrealisedPnlPercent))) return [];
    return [made(holding, call, action.kind)];
  });
}

const sydneyDay = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(now);

/** Keep the day's calls; a repeat of one already kept is left as first recorded. Never throws. */
export async function recordCalls(client: SupabaseClient | null, userId: string, calls: CallMade[], now: Date = new Date()): Promise<number> {
  if (!client || !calls.length) return 0;
  const rows = calls.map((entry) => ({ ...entry, user_id: userId, called_on: sydneyDay(now), called_at: now.toISOString() }));
  try {
    const { error } = await client.from('call_records').upsert(rows, { onConflict: 'user_id,symbol,call,called_on', ignoreDuplicates: true });
    // The code only: a message could carry a held name into the logs.
    if (error) console.warn(JSON.stringify({ event: 'lyra.call_record_failed', code: error.code ?? 'unknown' }));
    return error ? 0 : rows.length;
  } catch {
    console.warn(JSON.stringify({ event: 'lyra.call_record_failed', code: 'threw' }));
    return 0;
  }
}

const PAGE = 1000;

/** The owner's calls, newest first, read in pages (the API stops at 1,000 rows). Null when the read failed. */
export async function loadCalls(client: SupabaseClient | null, userId: string): Promise<CallRow[] | null> {
  if (!client) return null;
  const rows: CallRow[] = [];
  while (rows.length < 10 * PAGE) {
    const { data, error } = await client
      .from('call_records')
      .select('id,symbol,call,called_on,price,price_day:context->>priceDay,currency,return_5d,return_20d,return_60d')
      .eq('user_id', userId)
      .order('called_at', { ascending: false })
      .order('id')
      .range(rows.length, rows.length + PAGE - 1);
    if (error) return null;
    rows.push(...(data as CallRow[]));
    if (data.length < PAGE) break;
  }
  return rows;
}

/** `loadCalls` for the owner page: the record is one panel there, so no fault in it may take the page down. */
export async function ownerCalls(userId: string): Promise<CallRow[] | null> {
  try {
    return await loadCalls(createSupabaseServiceClient(), userId);
  } catch {
    return null;
  }
}
