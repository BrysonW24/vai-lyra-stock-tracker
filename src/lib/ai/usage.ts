/**
 * Live telemetry for every AI call the app makes: which feature, which provider and model, what
 * happened, how long it took and how many tokens it used. Never the prompt, never the answer, never
 * who asked.
 *
 * The database is near its free limit, so there is no per-call table. Each call adds to a DAILY
 * rollup in the shared store (Upstash), in the shape the worker lane writes too
 * (workers/stock_scanner/ai_usage.py), so /ai-ops reads both sides the same way:
 *
 *   <prefix>ai-usage:<YYYY-MM-DD Sydney>:<component>:<provider>:<model>   HASH, HINCRBY
 *       calls ok failed rate_limited timeout latency_ms tokens_in tokens_out
 *       lat_1s lat_3s lat_10s lat_30s lat_over      (one bucket per call: p50 / p95 estimates)
 *       fell_next fell_figures guard_cut            (what happened to the answer after the call)
 *   <prefix>ai-usage:index:<YYYY-MM-DD>              SET of <component>|<provider>|<model>
 *
 * Both expire 30 days after their last write. The model goes last because some ids contain ':'.
 * A reader's own key is filed under the model `own-key`, so an unusual model id cannot point at one
 * reader. Without the shared store nothing is kept: a count in one server's memory would mislead.
 *
 * Telemetry never fails or holds up an answer on its own account: every error is swallowed, and
 * the write is bounded by the store's own short deadline.
 */
import { sharedStoreConfigured, storePrefix, upstashPipeline } from '@/lib/cache';

export const USAGE_TTL_SECONDS = 2_592_000;
/** Who answered, as the rollup files it: the reader's own key is never named. */
export const OWN_KEY_MODEL = 'own-key';
const LATENCY_BUCKETS: ReadonlyArray<readonly [number, string]> = [[1_000, 'lat_1s'], [3_000, 'lat_3s'], [10_000, 'lat_10s'], [30_000, 'lat_30s']];
const BUCKET_LABELS: Record<string, string> = { lat_1s: '1s', lat_3s: '3s', lat_10s: '10s', lat_30s: '30s', lat_over: '30s+' };
export const CHAIN_OUTCOMES = ['fell_next', 'fell_figures', 'guard_cut'] as const;
export type ChainOutcome = (typeof CHAIN_OUTCOMES)[number];

const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
export const sydneyDay = (nowMs: number) => SYDNEY_DAY.format(new Date(nowMs));
const daysBefore = (date: string, back: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - back)).toISOString().slice(0, 10);
};

export const usageKey = (day: string, component: string, provider: string, model: string) => `${storePrefix()}ai-usage:${day}:${component}:${provider}:${model}`;
export const usageIndexKey = (day: string) => `${storePrefix()}ai-usage:index:${day}`;

export function latencyBucket(ms: number): string {
  return LATENCY_BUCKETS.find(([limit]) => ms <= limit)?.[1] ?? 'lat_over';
}

export interface CallRecord {
  component: string;
  provider: string;
  model: string;
  ok: boolean;
  /** Why the call failed, as classifyAiFailure names it (only the rate limit and timeout are counted apart). */
  reason?: string;
  latencyMs: number;
  tokensIn?: number | null;
  tokensOut?: number | null;
}

/** What one call adds to its hash. Zero fields are left out: Upstash meters every command. */
export function callFields(call: CallRecord): Record<string, number> {
  const fields: Record<string, number> = {
    calls: 1,
    [call.ok ? 'ok' : 'failed']: 1,
    latency_ms: Math.max(0, Math.round(call.latencyMs)),
    tokens_in: Math.max(0, Math.round(call.tokensIn ?? 0)),
    tokens_out: Math.max(0, Math.round(call.tokensOut ?? 0)),
    [latencyBucket(call.latencyMs)]: 1,
  };
  if (call.reason === 'provider_rate_limited' || call.reason === 'rate_limit') fields.rate_limited = 1;
  if (call.reason === 'timeout') fields.timeout = 1;
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value > 0));
}

/** The reason a failed call is filed under: a timeout is told apart from other unavailability. */
export function failureLabel(error: unknown, classified: string): string {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error ?? '');
  return name === 'TimeoutError' || name === 'AbortError' || /timed? ?out/i.test(message) ? 'timeout' : classified;
}

/** A name that is safe as one key segment: no spaces, no index separator, bounded. */
const segment = (value: string) => (value || 'unknown').replace(/[\s|]+/g, '_').slice(0, 120);

function commandsFor(day: string, component: string, provider: string, model: string, fields: Record<string, number>): (string | number)[][] {
  const [c, p, m] = [segment(component), segment(provider), segment(model)];
  const key = usageKey(day, c, p, m);
  const index = usageIndexKey(day);
  return [
    ...Object.entries(fields).map(([field, value]): (string | number)[] => ['HINCRBY', key, field, value]),
    ['EXPIRE', key, USAGE_TTL_SECONDS],
    ['SADD', index, `${c}|${p}|${m}`],
    ['EXPIRE', index, USAGE_TTL_SECONDS],
  ];
}

/**
 * Callers do not wait for this (`void recordAiCall(...)`), so nothing in it may reject: building the
 * commands is inside the try as well, or a failure there would surface as an unhandled rejection.
 */
async function write(build: () => (string | number)[][]): Promise<void> {
  try {
    if (!sharedStoreConfigured()) return;
    await upstashPipeline(build());
  } catch {
    // Telemetry is never a reason for an answer to fail.
  }
}

/** Adds one model call to today's rollup. Never throws. */
export async function recordAiCall(call: CallRecord, nowMs: number = Date.now()): Promise<void> {
  await write(() => commandsFor(sydneyDay(nowMs), call.component, call.provider, call.model, callFields(call)));
}

/**
 * Counts what happened to an answer after its call: a later model answered after one failed
 * (`fell_next`), no model's answer could be shown so the reader got the figures or an honest state
 * (`fell_figures`), or the check cut the answer (`guard_cut`). Never throws.
 */
export async function countAiOutcome(component: string, provider: string, model: string, outcome: ChainOutcome, nowMs: number = Date.now()): Promise<void> {
  await write(() => commandsFor(sydneyDay(nowMs), component, provider, model, { [outcome]: 1 }));
}

export interface UsageLine {
  component: string;
  provider: string;
  model: string;
  calls: number;
  ok: number;
  failed: number;
  rateLimited: number;
  timeouts: number;
  fellNext: number;
  fellFigures: number;
  guardCut: number;
  tokensIn: number;
  tokensOut: number;
  meanMs: number | null;
  /** The latency bucket the median and the 95th percentile call fell in, e.g. "3s" (at most 3 seconds). */
  p50: string | null;
  p95: string | null;
}

export interface UsageReport {
  /** False when the shared store is not configured: nothing is kept, so there is nothing to read. */
  configured: boolean;
  days: number;
  lines: UsageLine[];
  /** A read failed: the lines may be partial. */
  partial: boolean;
}

/** The bucket that holds the p-th percentile call, from the bucket counts. */
export function bucketPercentile(counts: Record<string, number>, p: number): string | null {
  const order = ['lat_1s', 'lat_3s', 'lat_10s', 'lat_30s', 'lat_over'];
  const total = order.reduce((sum, field) => sum + (counts[field] ?? 0), 0);
  if (!total) return null;
  const rank = Math.ceil((p / 100) * total);
  let seen = 0;
  for (const field of order) {
    seen += counts[field] ?? 0;
    if (seen >= rank) return BUCKET_LABELS[field]!;
  }
  return BUCKET_LABELS.lat_over!;
}

const n = (fields: Record<string, number>, name: string) => fields[name] ?? 0;

/** Sums the day hashes into one line per component, provider and model, busiest first. */
export function summariseUsage(entries: ReadonlyArray<{ member: string; fields: Record<string, number> }>): UsageLine[] {
  const merged = new Map<string, Record<string, number>>();
  for (const { member, fields } of entries) {
    const total = merged.get(member) ?? {};
    for (const [field, value] of Object.entries(fields)) total[field] = (total[field] ?? 0) + value;
    merged.set(member, total);
  }
  return [...merged.entries()]
    .map(([member, f]) => {
      const [component = 'unknown', provider = 'unknown', model = 'unknown'] = member.split('|');
      const calls = n(f, 'calls');
      return {
        component, provider, model, calls,
        ok: n(f, 'ok'), failed: n(f, 'failed'), rateLimited: n(f, 'rate_limited'), timeouts: n(f, 'timeout'),
        fellNext: n(f, 'fell_next'), fellFigures: n(f, 'fell_figures'), guardCut: n(f, 'guard_cut'),
        tokensIn: n(f, 'tokens_in'), tokensOut: n(f, 'tokens_out'),
        meanMs: calls ? Math.round(n(f, 'latency_ms') / calls) : null,
        p50: bucketPercentile(f, 50), p95: bucketPercentile(f, 95),
      };
    })
    .sort((a, b) => b.calls - a.calls || a.component.localeCompare(b.component) || a.model.localeCompare(b.model));
}

const toCounts = (hash: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (Array.isArray(hash)) for (let i = 0; i + 1 < hash.length; i += 2) out[String(hash[i])] = Number(hash[i + 1]) || 0;
  else if (hash && typeof hash === 'object') for (const [k, v] of Object.entries(hash)) out[k] = Number(v) || 0;
  return out;
};

/** The last `days` Sydney days of the rollup, app and workers together. Never throws. */
export async function loadAiUsage(days = 7, nowMs: number = Date.now()): Promise<UsageReport> {
  if (!sharedStoreConfigured()) return { configured: false, days, lines: [], partial: false };
  const today = sydneyDay(nowMs);
  const dates = Array.from({ length: days }, (_, back) => daysBefore(today, back));
  try {
    const indexes = (await upstashPipeline(dates.map((date) => ['SMEMBERS', usageIndexKey(date)]))) ?? [];
    const wanted = dates.flatMap((date, i) => (Array.isArray(indexes[i]) ? (indexes[i] as unknown[]) : []).map((member) => ({ date, member: String(member) })));
    const hashes = (await upstashPipeline(wanted.map(({ date, member }) => {
      const [c = '', p = '', m = ''] = member.split('|');
      return ['HGETALL', usageKey(date, c, p, m)];
    }))) ?? [];
    return { configured: true, days, lines: summariseUsage(wanted.map(({ member }, i) => ({ member, fields: toCounts(hashes[i]) }))), partial: false };
  } catch {
    return { configured: true, days, lines: [], partial: true };
  }
}
