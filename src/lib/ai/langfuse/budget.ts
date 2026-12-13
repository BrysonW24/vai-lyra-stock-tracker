/**
 * The Langfuse unit budget. The Hobby plan gives 50,000 units a month (every trace, observation and
 * score is one), and the app and the nightly workers share it. One counter in Redis holds the month,
 * so every Vercel instance and every GitHub runner sees the same number:
 *
 *   under 40,000 used   send everything
 *   40,000 to 47,999    send failures only (a non-ok outcome, a failed guard, a score under 0.5)
 *   48,000 and over     send nothing until the month turns
 *
 * Units are reserved with one atomic INCRBY before anything is sent, and given back when the guard
 * says no, so a refused trace is never counted. The month is the UTC calendar month (Langfuse counts
 * usage in UTC). Beside it, a rollup per Sydney day (the operator's day) counts what was sent,
 * dropped and failed, for an owner page.
 *
 * workers/stock_scanner/langfuse_trace.py writes the same keys the same way. Redis down or not
 * configured: the count falls back to this process alone, and tracing carries on (Hobby has no
 * overage bill; a lost count costs nothing but accuracy). Nothing here ever throws to a caller.
 */
import { sharedStoreConfigured, upstashCommand } from '@/lib/cache';

export const PLAN_UNITS = 50_000;
export const SOFT_UNITS = 40_000;
export const HARD_UNITS = 48_000;

export type BudgetMode = 'all' | 'failures_only' | 'stopped';

export const DAY_FIELDS = [
  'units',
  'generations',
  'scores',
  'dropped_budget',
  'dropped_optout',
  'dropped_cap',
  'send_failed',
] as const;
export type DayField = (typeof DAY_FIELDS)[number];

const PREFIX = 'lyra:langfuse:';
const MONTH_TTL_SECONDS = 40 * 86_400;
const DAY_TTL_SECONDS = 35 * 86_400;

export const monthKey = (now: Date): string => `${PREFIX}units:${now.toISOString().slice(0, 7)}`;

const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Sydney',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** The operator's calendar day, YYYY-MM-DD in Sydney. */
export const sydneyDay = (now: Date): string => SYDNEY_DAY.format(now);
export const dayKey = (date: string): string => `${PREFIX}day:${date}`;

export function budgetMode(used: number): BudgetMode {
  if (used >= HARD_UNITS) return 'stopped';
  if (used >= SOFT_UNITS) return 'failures_only';
  return 'all';
}

/** The few Redis commands the guard needs. Implementations throw when the store cannot answer. */
export interface UnitStore {
  incrBy(key: string, by: number): Promise<number>;
  hincrBy(key: string, field: string, by: number): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  get(key: string): Promise<number>;
  hmget(key: string, fields: readonly string[]): Promise<number[]>;
}

export class MemoryUnitStore implements UnitStore {
  private readonly counters = new Map<string, number>();
  private readonly hashes = new Map<string, Map<string, number>>();

  async incrBy(key: string, by: number): Promise<number> {
    const next = (this.counters.get(key) ?? 0) + by;
    this.counters.set(key, next);
    return next;
  }
  async hincrBy(key: string, field: string, by: number): Promise<void> {
    const hash = this.hashes.get(key) ?? new Map<string, number>();
    hash.set(field, (hash.get(field) ?? 0) + by);
    this.hashes.set(key, hash);
  }
  async expire(): Promise<void> {}
  async get(key: string): Promise<number> {
    return this.counters.get(key) ?? 0;
  }
  async hmget(key: string, fields: readonly string[]): Promise<number[]> {
    return fields.map((field) => this.hashes.get(key)?.get(field) ?? 0);
  }
}

const toCount = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** The shared Upstash store over the app's existing REST client (src/lib/cache.ts, 1.5s deadline). */
export const upstashUnitStore: UnitStore = {
  async incrBy(key, by) {
    const result = await upstashCommand(['INCRBY', key, by]);
    if (result === null) throw new Error('shared store not configured');
    return toCount(result);
  },
  async hincrBy(key, field, by) {
    await upstashCommand(['HINCRBY', key, field, by]);
  },
  async expire(key, seconds) {
    await upstashCommand(['EXPIRE', key, seconds]);
  },
  async get(key) {
    return toCount(await upstashCommand(['GET', key]));
  },
  async hmget(key, fields) {
    const result = await upstashCommand(['HMGET', key, ...fields]);
    return Array.isArray(result) ? fields.map((_, i) => toCount(result[i])) : fields.map(() => 0);
  },
};

const processStore = new MemoryUnitStore();

/** Upstash when it is configured, this process's own count otherwise. */
export function defaultUnitStore(): UnitStore {
  return sharedStoreConfigured() ? upstashUnitStore : processStore;
}

export interface Reservation {
  send: boolean;
  mode: BudgetMode;
  /** Units used this month before this reservation. */
  used: number;
}

/**
 * Reserve `units` against the month. `failure` says whether this is something the guard still sends
 * in failures-only mode. On a store error the reservation is made against `fallback` instead.
 */
export async function reserveUnits(
  store: UnitStore,
  fallback: UnitStore,
  units: number,
  failure: boolean,
  now: Date,
): Promise<Reservation> {
  const key = monthKey(now);
  let active = store;
  let after: number;
  try {
    after = await store.incrBy(key, units);
  } catch {
    active = fallback;
    after = await fallback.incrBy(key, units);
  }
  if (after === units) await active.expire(key, MONTH_TTL_SECONDS).catch(() => undefined);
  const used = after - units;
  const mode = budgetMode(used);
  const send = mode === 'all' || (mode === 'failures_only' && failure);
  if (!send) await active.incrBy(key, -units).catch(() => undefined);
  return { send, mode, used };
}

/** Add to today's rollup. Never throws. */
export async function recordDay(store: UnitStore, now: Date, counts: Partial<Record<DayField, number>>): Promise<void> {
  const key = dayKey(sydneyDay(now));
  try {
    for (const field of DAY_FIELDS) {
      const by = counts[field];
      if (by) await store.hincrBy(key, field, by);
    }
    await store.expire(key, DAY_TTL_SECONDS);
  } catch {
    // A rollup that could not be written never stops a trace.
  }
}

export type UsageDay = { date: string } & Record<DayField, number>;

export interface LangfuseUsage {
  month: string;
  unitsThisMonth: number;
  mode: BudgetMode;
  limits: { plan: number; soft: number; hard: number };
  /** Newest first, Sydney days. */
  days: UsageDay[];
  store: 'shared' | 'process';
}

const daysBefore = (date: string, back: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - back)).toISOString().slice(0, 10);
};

/** The month's units and the last `days` Sydney days, for an owner page. Errors read as zero. */
export async function readUsage(store: UnitStore, now: Date, days = 30): Promise<LangfuseUsage> {
  const today = sydneyDay(now);
  const dates = Array.from({ length: Math.max(1, Math.min(days, 35)) }, (_, i) => daysBefore(today, i));
  const [units, rows] = await Promise.all([
    store.get(monthKey(now)).catch(() => 0),
    Promise.all(
      dates.map(async (date) => {
        const values = await store.hmget(dayKey(date), DAY_FIELDS).catch(() => DAY_FIELDS.map(() => 0));
        const row = { date } as UsageDay;
        DAY_FIELDS.forEach((field, i) => {
          row[field] = values[i] ?? 0;
        });
        return row;
      }),
    ),
  ]);
  return {
    month: now.toISOString().slice(0, 7),
    unitsThisMonth: units,
    mode: budgetMode(units),
    limits: { plan: PLAN_UNITS, soft: SOFT_UNITS, hard: HARD_UNITS },
    days: rows,
    store: store === upstashUnitStore ? 'shared' : 'process',
  };
}
