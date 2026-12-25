/**
 * Twin repo - the ONLY place the twin touches the database. Reads the signed-in user's own
 * behavioural rows (RLS-enforced, owner-only), maps them onto the pure model's inputs, and returns
 * the deterministic reflection. Keeping all IO here means model.ts / reconcile.ts / reflect.ts stay
 * pure and fully unit-tested. A failed read of the trades or the watchlist gives no profile at all, so
 * the page says it could not load. A failed read of the practice account gives a profile with no average position,
 * and says why. Only the attention read degrades to none.
 */
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getUserConstraints } from '@/lib/ai/user-context';
import { tradingCurrency } from '@/lib/fx';
import { paperRates } from '@/lib/trading/paper-money';
import {
  computeTwinProfile,
  LATE_STAGES,
  type TwinInputs,
  type TwinTradeEvent,
  type TwinWatchEvent,
  type TwinAttentionEvent,
} from '@/lib/twin/model';
import { buildReflection, type TwinPracticeTrade, type TwinReflection } from '@/lib/twin/reflect';
import { affinityWeightsFrom, type AffinityWeights } from '@/lib/twin/ranking';
import { themeForSymbol, themeNameForSlug } from '@/lib/twin/themes';
import type { SignalKind } from '@/lib/signal-intelligence';
import type { LifecycleStage } from '@/lib/small-cap-lifecycle';

const LIFECYCLE_STAGES: LifecycleStage[] = ['concept', 'funded', 'contracted', 'scaling', 'crowded'];
const KNOWN_KINDS: SignalKind[] = [
  'gov-award',
  'capital-event',
  'big-tech-backing',
  'institutional',
  'bottleneck',
  'momentum',
  'lifecycle',
];

/** Defensive JSON coercion - the snapshot columns are freeform jsonb from historical writes. */
function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

function coerceStage(v: unknown): LifecycleStage | null {
  return typeof v === 'string' && (LIFECYCLE_STAGES as string[]).includes(v) ? (v as LifecycleStage) : null;
}

function coerceKinds(v: unknown): SignalKind[] {
  if (!Array.isArray(v)) return [];
  return v.filter((k): k is SignalKind => typeof k === 'string' && (KNOWN_KINDS as string[]).includes(k));
}

function stageFromSnapshot(snap: Record<string, unknown>): LifecycleStage | null {
  return coerceStage(snap.stage) ?? coerceStage(snap.lifecycleStage) ?? coerceStage(snap.lifecycle_stage);
}

function kindsFromSnapshot(snap: Record<string, unknown>): SignalKind[] {
  const raw = snap.kinds ?? snap.signalKinds ?? snap.convergenceKinds;
  return coerceKinds(raw);
}

/**
 * Every trade's size in one currency: the capital's, at the latest daily rate, as the practice account shows it.
 * A trade with no rate gets no size here, never the size at a rate of 1. With no currency saved for the capital the
 * sizes are in US dollars, only so they can be compared with each other: there is no capital to divide them by.
 */
async function withSizes(inputs: TwinInputs, currency: string | null): Promise<TwinInputs> {
  const sized = inputs.trades.filter((t) => t.ownSize);
  if (sized.length === 0) return inputs;
  const rates = await paperRates(sized.map((t) => t.symbol), currency ?? 'USD');
  return {
    ...inputs,
    trades: inputs.trades.map((t) => {
      const rate = t.ownSize ? rates.perUnit(t.symbol) : null;
      return { ...t, notional: t.ownSize && rate !== null ? t.ownSize.amount * rate : null };
    }),
  };
}

/**
 * Load + map the signed-in user's behavioural rows into the pure model's inputs (+ their stated
 * constraints). Shared by the reflection and affinity loaders so the DB read lives in one place.
 * Returns null when there is no signed-in user / Supabase is unconfigured.
 * `practice` false leaves the practice trades and the practice account unread, so neither can shape a word.
 */
async function loadTwinContext({ practice }: { practice: boolean }): Promise<{
  inputs: TwinInputs;
  /** The currency `inputs.capital` is in. Null when none is saved, and then there is no capital either. */
  currency: string | null;
  constraints: Awaited<ReturnType<typeof getUserConstraints>>;
} | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return null;

    const unasked = { data: null, error: null };
    const [tradesRes, watchRes, acctRes, attnRes, constraints] = await Promise.all([
      practice
        ? supabase
            .from('paper_trades')
            .select('symbol, entry_time, exit_time, entry_price, quantity, realised_pnl, signal_snapshot')
            .eq('user_id', user.id)
            .order('entry_time', { ascending: false })
            .limit(500)
        : unasked,
      supabase
        .from('watchlist_items')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(500),
      // The oldest one, as the practice page does. Asked for as a single row, two accounts would come back as an error.
      practice
        ? supabase
            .from('paper_accounts')
            .select('starting_cash, currency')
            .eq('user_id', user.id)
            .order('created_at', { ascending: true })
            .limit(1)
        : unasked,
      // Opt-in attention capture. The table may not exist / be empty; a failed read degrades to [].
      supabase
        .from('interaction_events')
        .select('event_type, entity_type, entity_id, meta, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1000),
      getUserConstraints(),
    ]);

    // Supabase answers a failed read with { error } and does not throw, so a failed read of the trades
    // or the watchlist arrived here as no rows: an empty history. The page then told a reader with
    // history that Lyra is still learning how they trade. A history that could not be read is no profile.
    if (tradesRes.error || watchRes.error) return null;

    const trades: TwinTradeEvent[] = (tradesRes.data ?? []).map((row) => {
      const snap = asRecord((row as { signal_snapshot?: unknown }).signal_snapshot);
      const symbol = String((row as { symbol?: unknown }).symbol ?? '');
      const entryPrice = Number((row as { entry_price?: unknown }).entry_price ?? NaN);
      const quantity = Number((row as { quantity?: unknown }).quantity ?? NaN);
      const amount = entryPrice * quantity;
      const realised = (row as { realised_pnl?: unknown }).realised_pnl;
      return {
        symbol,
        theme: (typeof snap.theme === 'string' ? snap.theme : null) ?? themeForSymbol(symbol),
        signalKinds: kindsFromSnapshot(snap),
        stage: stageFromSnapshot(snap),
        openedAt: (row as { entry_time?: string | null }).entry_time ?? null,
        closedAt: (row as { exit_time?: string | null }).exit_time ?? null,
        ownSize: Number.isFinite(amount) ? { amount, currency: tradingCurrency(symbol) } : null,
        realisedPnl: typeof realised === 'number' ? realised : null,
      };
    });

    const watches: TwinWatchEvent[] = (watchRes.data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const symbol = String(r.symbol ?? '');
      return {
        symbol,
        theme: themeForSymbol(symbol),
        // stage-at-add (migration 034); absent on legacy rows -> null, handled by the model.
        stage: coerceStage(r.lifecycle_stage_at_add) ?? coerceStage(r.lifecycle_stage),
        addedAt: (r.created_at as string | null) ?? null,
      };
    });

    const attention: TwinAttentionEvent[] = (attnRes.data ?? [])
      // Only entity-bearing events feed affinity. Cadence events (session_open / filter_apply) carry
      // no ticker/theme, so they must not inflate the interaction count or affinities.
      .filter((row) => (row as Record<string, unknown>).entity_id)
      .map((row) => {
      const r = row as Record<string, unknown>;
      const meta = asRecord(r.meta);
      const eventType = String(r.event_type ?? '');
      const entityId = r.entity_id ? String(r.entity_id) : null;
      // theme_open carries a theme slug; every other attention event carries a symbol.
      const isTheme = eventType === 'theme_open' || r.entity_type === 'theme';
      return {
        symbol: isTheme ? null : entityId,
        theme: isTheme ? themeNameForSlug(entityId) : themeForSymbol(entityId),
        signalKinds: kindsFromSnapshot(meta),
        stage: stageFromSnapshot(meta),
        at: (r.created_at as string | null) ?? null,
      };
    });

    // An amount and its currency come from the same place. Cash with no currency saved is not taken for US dollars.
    // The cash saved in setup stands in only when there is no practice account. One that could not be read is not
    // a missing one: its cash is unknown, and dividing by the setup figure gives a percentage of the wrong money.
    const account = (acctRes.data as Array<{ starting_cash: number | null; currency: string | null }> | null)?.[0];
    const capitalFrom = acctRes.error ? 'unread' : account ? 'practice_account' : constraints?.unread ? 'setup_unread' : 'setup';
    const cash = {
      unread: { amount: null, code: null },
      setup_unread: { amount: null, code: null },
      practice_account: { amount: account?.starting_cash ?? null, code: account?.currency },
      setup: { amount: constraints?.cashAvailable ?? null, code: constraints?.baseCurrency },
    }[capitalFrom];
    const code = String(cash.code ?? '').trim().toUpperCase();
    const currency = /^[A-Z]{3}$/.test(code) ? code : null;

    const inputs: TwinInputs = { trades, watches, attention, capital: currency ? cash.amount : null, capitalFrom };
    return { inputs, currency, constraints };
  } catch {
    return null;
  }
}

/**
 * The practice trades behind the comparison, largest first. A trade with no rate keeps its own currency and comes
 * after the ones that can be compared, since its size cannot be set beside theirs.
 */
function practiceTradesOf({ trades, capital }: TwinInputs, currency: string): TwinPracticeTrade[] {
  return [...trades]
    .sort((a, b) => (b.notional ?? -1) - (a.notional ?? -1))
    .map((trade) => {
      const converted = trade.notional ?? null;
      return {
        symbol: trade.symbol,
        day: trade.openedAt?.slice(0, 10) ?? null,
        size: converted ?? trade.ownSize?.amount ?? null,
        currency: converted === null ? (trade.ownSize?.currency ?? null) : currency,
        sizePct: converted !== null && capital ? (converted / capital) * 100 : null,
        late: Boolean(trade.stage && LATE_STAGES.includes(trade.stage)),
      };
    });
}

/**
 * The signed-in user's trading-twin reflection, or null when unsigned / unconfigured (the caller
 * renders the demo/empty state) or when their trades or watchlist could not be read.
 */
export async function loadTwinReflection(nowMs: number = Date.now()): Promise<TwinReflection | null> {
  const ctx = await loadTwinContext({ practice: true });
  if (!ctx) return null;
  const inputs = await withSizes(ctx.inputs, ctx.currency);
  return { ...buildReflection(computeTwinProfile(inputs, nowMs), ctx.constraints), practiceTrades: practiceTradesOf(inputs, ctx.currency ?? 'USD') };
}

/**
 * The same reflection for anything a model is given: it never reads a pretend trade or the practice account, as the
 * privacy page says. Use this one, and not loadTwinReflection, on any path that ends at a model.
 */
export async function loadTwinForModel(nowMs: number = Date.now()): Promise<TwinReflection | null> {
  const ctx = await loadTwinContext({ practice: false });
  return ctx && buildReflection(computeTwinProfile(ctx.inputs, nowMs), ctx.constraints);
}

/** The user's affinity weights (symbols + themes) for the deterministic ranking tiebreak, or null. */
export async function loadTwinAffinity(nowMs: number = Date.now()): Promise<AffinityWeights | null> {
  const ctx = await loadTwinContext({ practice: true });
  if (!ctx) return null;
  return affinityWeightsFrom(computeTwinProfile(ctx.inputs, nowMs));
}
