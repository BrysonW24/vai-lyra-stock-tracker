/**
 * The context card: one small summary of a reader, built by code and never by a model, so a message
 * sent in the morning and an answer an hour later describe the same person.
 *
 * It extends `user-context` (profile and capital) with the book, its plans, the goal, what they
 * follow, their open rules and what they were sent lately. It reads today's tables.
 *
 * SERVER ONLY. A composer reads with the service client, which skips row security, so every query
 * here names the reader's id itself.
 *
 * A section that could not be read is `null` and named in `unread`; an empty one is `[]`. The two
 * are never confused: "no holdings" and "holdings unknown" lead to different words.
 */
import { laterDate, readLevel, sessionToday } from '@/lib/level-splits';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fxRate, tradingCurrency } from '@/lib/fx';
import { isRetired } from '@/lib/retired-symbols';
import { readHoldingActions, type HoldingActions } from '@/lib/market/corporate-actions';
import { readAcrossSplits, type SplitDoubt } from '@/lib/ai/split-reading';
import type { AskRate } from '@/lib/ai/total-rate';
import { todayHere } from '@/lib/today-here';

export const CONTEXT_CARD_VERSION = 1;

/** A close older than this does not price a holding. */
const PRICE_MAX_AGE_DAYS = 5;
const MAX_HOLDINGS = 40;
const MAX_WATCH = 40;
const MAX_RECENT = 5;
/** Shorter than the card's own time limit, so a slow split history costs the values, not the card. */
const SPLITS_BUDGET_MS = 2_000;

export type PlanStatus = 'no_plan' | 'inside' | 'at_or_below_stop' | 'at_or_above_target' | 'unpriced';

export interface CardHolding {
  symbol: string;
  quantity: number;
  /** In the reader's currency; null when it could not be priced or converted. */
  value: number | null;
  /** Share of the priced book, and only when the whole book is priced. */
  weightPct: number | null;
  /** The close used, in the share's own currency, and its time. */
  price: number | null;
  priceCurrency: string | null;
  priceAsOf: string | null;
  /** The price is from this account's own rows, as the shared prices have none. */
  ownPrice?: true;
  plan: PlanStatus;
  stop: number | null;
  target: number | null;
  /** Set when a share split touches this holding. A stop or target is then given only if it was written after it. */
  split?: SplitDoubt;
  /** They wrote a stop or target that is not given because of the split. */
  levelsLeftOut?: boolean;
  /** A split is known, and a level left out cannot be shown to be from after it. */
  levelsPredateSplit?: boolean;
}

export interface CardRule {
  symbol: string;
  kind: 'watch_score' | 'watch_price' | 'stop' | 'target' | 'max_weight';
  /** What a share split did to a watch price (level-splits.ts). */
  note?: string;
  /** The watch price is not checked: its value is what was typed, in no known shares. */
  unchecked?: boolean;
  value: number;
}

export interface ContextCard {
  version: number;
  builtAt: string;
  currency: string;
  /** The exchange rates its values were converted with. Only on a card read for Ask, and only when one was used. */
  rates?: AskRate[];
  timeZone: string | null;
  /** From the preference profile, where the reader has one. */
  slots: { morning: string | null; evening: string | null } | null;
  holdings: CardHolding[] | null;
  goal: { target: number; current: number | null; toGo: number | null; progressPct: number | null; monthlyContribution: number | null } | null;
  follows: { watch: string[] | null; subjects: string[]; capTiers: string[] };
  openRules: CardRule[] | null;
  messages: Array<{ type: string; title: string; at: string }> | null;
  ratings: Array<{ rating: 'up' | 'down'; at: string }> | null;
  /** The sections that could not be read this time. */
  unread: string[];
}

export interface ContextCardDeps {
  now: () => number;
  rate: (from: string, to: string) => Promise<number | null>;
  retired: (symbol: string) => Promise<boolean>;
  /** Split history by symbol; a symbol that could not be read is null or absent. */
  splits: (symbols: string[], nowMs: number) => Promise<Record<string, HoldingActions | null>>;
  /** This account's own newest price of a name the shared prices do not have. Only the goal's total asks (goal-own-price.ts). */
  ownPrice?: (symbol: string) => Promise<{ close: number; candle_time: string } | null>;
}

async function splitsWithin(symbols: string[], nowMs: number): Promise<Record<string, HoldingActions | null>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Record<string, never>>((resolve) => {
    timer = setTimeout(() => resolve({}), SPLITS_BUDGET_MS);
  });
  return Promise.race([readHoldingActions(symbols, nowMs).catch(() => ({})), late]).finally(() => clearTimeout(timer));
}

export const defaultDeps: ContextCardDeps = {
  now: Date.now,
  rate: async (from, to) => (await fxRate(from, to))?.rate ?? null,
  retired: isRetired,
  splits: splitsWithin,
};

type Row = Record<string, unknown>;

const num = (value: unknown): number | null => {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
};
const positive = (value: unknown): number | null => {
  const parsed = num(value);
  return parsed !== null && parsed > 0 ? parsed : null;
};
const round2 = (value: number) => Math.round(value * 100) / 100;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);

/** Rows, or null when the read failed. */
async function rows(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[] | null> {
  try {
    const { data, error } = await query;
    if (error) return null;
    if (Array.isArray(data)) return data as Row[];
    return data ? [data as Row] : [];
  } catch {
    return null;
  }
}

export async function buildContextCard(client: SupabaseClient, userId: string, deps: ContextCardDeps = defaultDeps): Promise<ContextCard> {
  const nowMs = deps.now();
  const own = (table: string, columns: string) => client.from(table).select(columns).eq('user_id', userId);

  const [profile, operator, goalRow, alerts, prefs, positions, watch, events, feedback] = await Promise.all([
    rows(client.from('profiles').select('base_currency').eq('id', userId).limit(1)),
    rows(own('operator_profiles', 'cash_available, monthly_contribution, max_position_size_pct').limit(1)),
    // Its own read: the column arrives with a later migration and must not take the others with it.
    rows(own('operator_profiles', 'goal_target_amount').limit(1)),
    rows(own('user_alert_preferences', 'timezone').limit(1)),
    rows(own('preference_profiles', 'profile').limit(1)),
    rows(own('portfolio_positions', 'symbol, quantity, average_buy_price, purchase_date, stop_loss_price, take_profit_price, created_at').eq('is_active', true).limit(500)),
    rows(own('watchlist_items', '*').eq('is_active', true).limit(MAX_WATCH)),
    rows(own('notification_events', 'type, title, created_at').order('created_at', { ascending: false }).limit(MAX_RECENT)),
    rows(own('content_feedback', 'rating, created_at').order('created_at', { ascending: false }).limit(MAX_RECENT)),
  ]);

  const unread: string[] = [];
  if (positions === null) unread.push('holdings');
  if (watch === null) unread.push('watch');
  if (operator === null) unread.push('capital');
  if (events === null) unread.push('messages');
  if (feedback === null) unread.push('ratings');

  // Empty when the reader saved none: nothing is converted, and the card says the currency is not set.
  const currency = text(profile?.[0]?.base_currency).toUpperCase();
  const cash = num(operator?.[0]?.cash_available);
  const maxWeight = positive(operator?.[0]?.max_position_size_pct);

  // Several lots of one name are one holding. The plan is the tightest the reader wrote.
  type Lot = { quantity: number; averagePrice: number; purchaseDate: string | null; stop: number | null; target: number | null; added: string };
  const lots = new Map<string, Lot[]>();
  for (const row of positions ?? []) {
    const symbol = text(row.symbol).toUpperCase();
    const quantity = positive(row.quantity);
    if (!symbol || quantity === null) continue;
    lots.set(symbol, [
      ...(lots.get(symbol) ?? []),
      {
        quantity,
        averagePrice: num(row.average_buy_price) ?? 0,
        purchaseDate: text(row.purchase_date).slice(0, 10) || null,
        stop: positive(row.stop_loss_price),
        target: positive(row.take_profit_price),
        // A level has no date of its own. It cannot be older than the row that holds it.
        added: text(row.created_at).slice(0, 10),
      },
    ]);
  }
  const tightest = (values: Array<number | null>, pick: (...n: number[]) => number): number | null => {
    const set = values.filter((value): value is number => value !== null);
    return set.length ? pick(...set) : null;
  };

  // A retired symbol may now be another company: its splits are never asked for.
  const listed: string[] = [];
  const levelled = (watch ?? []).filter((row) => row.alert_enabled !== false && positive(row.target_price) !== null).map((row) => text(row.symbol).toUpperCase());
  for (const symbol of new Set([...lots.keys(), ...levelled.filter(Boolean)])) if (!(await deps.retired(symbol))) listed.push(symbol);
  const actions = listed.length ? await deps.splits(listed, nowMs).catch(() => ({}) as Record<string, HoldingActions | null>) : {};
  const today = todayHere(new Date(nowMs), text(alerts?.[0]?.timezone) || null);

  const rates = new Map<string, Promise<number | null>>();
  const toReader = (from: string): Promise<number | null> => {
    if (!currency) return Promise.resolve(null);
    if (from === currency) return Promise.resolve(1);
    if (!rates.has(from)) rates.set(from, deps.rate(from, currency).catch(() => null));
    return rates.get(from)!;
  };

  const holdings: CardHolding[] = await Promise.all(
    [...lots.entries()].slice(0, MAX_HOLDINGS).map(async ([symbol, held]): Promise<CardHolding> => {
      const isListed = listed.includes(symbol);
      const shared = !isListed
        ? null
        : (await rows(client.from('stock_indicators').select('close, candle_time').eq('symbol', symbol).order('candle_time', { ascending: false }).limit(1)))?.[0];
      const recent = (at: string | null) => at !== null && nowMs - Date.parse(at) <= PRICE_MAX_AGE_DAYS * 86_400_000;
      const sharedPrice = recent(text(shared?.candle_time) || null) && positive(shared?.close) !== null;
      const own = isListed && !sharedPrice && deps.ownPrice ? await deps.ownPrice(symbol).catch(() => null) : null;
      const latest = own ?? shared;
      const asOf = text(latest?.candle_time) || null;
      const fresh = asOf !== null && recent(asOf);
      let price = fresh ? positive(latest?.close) : null;

      const read = held.map((typed) =>
        isListed ? readAcrossSplits(typed, actions[symbol], today, price) : { ...typed, split: undefined, lastSplit: undefined },
      );
      const quantity = read.reduce((sum, entry) => sum + entry.quantity, 0);
      // A close from before a split it has been counted for is an old-share price.
      const oldClose = read.some((entry) => entry.lastSplit !== undefined && asOf !== null && asOf.slice(0, 10) < entry.lastSplit);
      const split: SplitDoubt | undefined = oldClose || read.some((entry) => entry.split === 'unchecked')
        ? 'unchecked'
        : read.some((entry) => entry.split === 'unclear')
          ? 'unclear'
          : read.some((entry) => entry.split === 'converted')
            ? 'converted'
            : undefined;
      if (split === 'unchecked' || split === 'unclear') price = null;

      const priceCurrency = tradingCurrency(symbol);
      const rate = price !== null && priceCurrency ? await toReader(priceCurrency) : null;
      // A level written before a split is in old shares. Only one written after it is checked.
      const lastSplit = split ? actions[symbol]?.splits.filter((event) => event.date <= today).map((event) => event.date).sort().at(-1) : undefined;
      const usable = split ? held.filter((lot) => lastSplit !== undefined && lot.added > lastSplit) : held;
      // Several lots of one name are one holding. The plan is the tightest the reader wrote.
      const stop = tightest(usable.map((lot) => lot.stop), Math.max);
      const target = tightest(usable.map((lot) => lot.target), Math.min);
      const leftOut = held.some((lot) => !usable.includes(lot) && (lot.stop !== null || lot.target !== null));
      // A close from after the split prices a level from after it, whatever side the record is on.
      const against = !split ? price : lastSplit !== undefined && fresh && asOf.slice(0, 10) >= lastSplit ? positive(latest?.close) : null;
      let plan: PlanStatus = 'unpriced';
      if (!split && stop === null && target === null) plan = 'no_plan';
      else if (against !== null && stop !== null && against <= stop) plan = 'at_or_below_stop';
      else if (against !== null && target !== null && against >= target) plan = 'at_or_above_target';
      // "Inside" speaks for every level they wrote, so not while one is left out.
      else if (against !== null && !leftOut && (stop !== null || target !== null)) plan = 'inside';
      return {
        symbol,
        quantity,
        value: price !== null && rate !== null ? round2(price * rate * quantity) : null,
        weightPct: null,
        price,
        priceCurrency,
        priceAsOf: price !== null ? asOf : null,
        ...(own && price !== null ? { ownPrice: true as const } : {}),
        plan,
        stop,
        target,
        ...(split ? { split } : {}),
        ...(leftOut ? { levelsLeftOut: true } : {}),
        ...(leftOut && lastSplit !== undefined ? { levelsPredateSplit: true } : {}),
      };
    }),
  );

  const wholeBook = positions !== null && lots.size <= MAX_HOLDINGS && holdings.every((holding) => holding.value !== null);
  const bookValue = wholeBook ? holdings.reduce((sum, holding) => sum + (holding.value as number), 0) : null;
  if (bookValue !== null && bookValue > 0) {
    for (const holding of holdings) holding.weightPct = round2(((holding.value as number) / bookValue) * 100);
  }

  const target = positive(goalRow?.[0]?.goal_target_amount);
  const current = bookValue !== null && cash !== null ? round2(bookValue + cash) : null;
  const goal = target === null
    ? null
    : {
        target,
        current,
        toGo: current === null ? null : round2(Math.max(0, target - current)),
        progressPct: current === null ? null : round2((current / target) * 100),
        monthlyContribution: num(operator?.[0]?.monthly_contribution),
      };

  const openRules: CardRule[] = [];
  for (const holding of holdings) {
    if (holding.stop !== null) openRules.push({ symbol: holding.symbol, kind: 'stop', value: holding.stop });
    if (holding.target !== null) openRules.push({ symbol: holding.symbol, kind: 'target', value: holding.target });
    if (maxWeight !== null && holding.weightPct !== null && holding.weightPct > maxWeight) {
      openRules.push({ symbol: holding.symbol, kind: 'max_weight', value: maxWeight });
    }
  }
  for (const row of watch ?? []) {
    if (row.alert_enabled === false) continue;
    const symbol = text(row.symbol).toUpperCase();
    const price = positive(row.target_price);
    const score = positive(row.target_signal_score);
    if (price !== null) {
      const setAt = text(row.target_price_set_at) || laterDate(text(row.created_at), text(row.updated_at));
      const reading = readLevel(symbol, price, setAt, actions[symbol] ?? null, sessionToday(symbol, nowMs));
      openRules.push({
        symbol,
        kind: 'watch_price',
        value: reading.level ?? price,
        ...(reading.note ? { note: reading.note } : {}),
        ...(reading.level === null ? { unchecked: true } : {}),
      });
    }
    if (score !== null) openRules.push({ symbol, kind: 'watch_score', value: score });
  }

  const preference = (prefs?.[0]?.profile ?? null) as { subjects?: unknown; capTiers?: unknown; schedule?: Row } | null;
  const schedule = preference?.schedule;

  return {
    version: CONTEXT_CARD_VERSION,
    builtAt: new Date(nowMs).toISOString(),
    currency,
    timeZone: text(schedule?.timezone) || text(alerts?.[0]?.timezone) || null,
    slots: schedule ? { morning: text(schedule.morning) || null, evening: text(schedule.evening) || null } : null,
    holdings: positions === null ? null : holdings,
    goal,
    follows: {
      watch: watch === null ? null : [...new Set(watch.map((row) => text(row.symbol).toUpperCase()).filter(Boolean))],
      subjects: strings(preference?.subjects),
      capTiers: strings(preference?.capTiers),
    },
    openRules: positions === null || watch === null ? null : openRules,
    messages: events === null ? null : events.map((row) => ({ type: text(row.type), title: text(row.title), at: text(row.created_at) })),
    ratings: feedback === null
      ? null
      : feedback.flatMap((row) => (row.rating === 'up' || row.rating === 'down' ? [{ rating: row.rating, at: text(row.created_at) }] : [])),
    unread,
  };
}
