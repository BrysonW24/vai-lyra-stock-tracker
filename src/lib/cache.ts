/**
 * Server-side cache with a Redis backend and a safe in-process fallback.
 *
 * Backend selection (at first use, per server process):
 *   1. Upstash Redis over REST when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`
 *      are set (the Vercel marketplace "Upstash for Redis" integration injects these;
 *      the legacy Vercel KV names `KV_REST_API_URL` + `KV_REST_API_TOKEN` are also accepted).
 *      REST is deliberate: serverless-safe (no TCP connection churn) and zero dependencies.
 *   2. Otherwise an in-process TTL map, so demo mode and keyless deploys work unchanged.
 *
 * Contract: caching is an OPTIMISATION, never a requirement. Every backend error degrades
 * to a miss (compute the value) - a broken Redis must never break a request. Only
 * JSON-serialisable values belong here, and never secrets or per-user private data unless
 * the key is scoped to that user.
 */

interface CacheBackend {
  readonly name: 'upstash' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Liveness probe (network backends only). Throws when the backend is unreachable. */
  ping?(): Promise<void>;
}

/** Namespace every key so a shared Redis can host more than one app safely. */
const PREFIX = 'lyra:';

/**
 * The site with accounts and Solo share one Redis, and what one stores is not true of the other (the
 * board counts sessions saved in a database Solo does not have). A copy with no database keeps its
 * entries under `lyra:demo:`; the site with one keeps the keys it always had.
 */
export function storePrefix(): string {
  const hasDatabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return hasDatabase ? PREFIX : `${PREFIX}demo:`;
}

/**
 * Every Upstash call is bounded. "A broken Redis must never break a request" is only true if a
 * SLOW Redis cannot hold one open: without a deadline, a cache read or a rate-limit increment
 * that hangs would hang the page or the AI route waiting on it until the platform killed the
 * function. Past the deadline the call throws, and every caller already treats a throw as a miss
 * (cache) or falls back to the in-memory limiter (rate limit). Redis sits in the same region as
 * the functions, so a healthy call is single-digit milliseconds - this only bites when it is not.
 */
const UPSTASH_TIMEOUT_MS = 1_500;

// --- Upstash REST backend ------------------------------------------------------------------

/** Why a call to the shared store failed. /api/health is public, so these words are all it may say. */
type StoreFailure = 'timed-out' | 'refused' | 'over-limit' | 'other';

class StoreError extends Error {
  constructor(readonly why: StoreFailure) {
    super(`upstash ${why}`);
  }
}

/** Upstash documents 401 for a bad key, and an error text, with no status, for a used-up plan. The text is read here and goes no further. */
function whyRefused(status: number, said: string): StoreFailure {
  if (status === 429 || /\b(limit|quota)\b.*\bexceeded/i.test(said)) return 'over-limit';
  if (status === 401 || status === 403 || /\b(WRONGPASS|NOAUTH|NOPERM)\b/.test(said)) return 'refused';
  return 'other';
}

function upstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

// --- When the store is away ----------------------------------------------------------------

/**
 * A store that has stopped answering is remembered, so a page with a dozen reads does not wait out the deadline a
 * dozen times. While it is away a call throws at once, exactly as a failed call does, and nothing is sent. So every
 * caller keeps the safe path it already has: the limiter counts in memory, a once-only send is not made, a member
 * read says the store did not answer. One call in each interval still goes through, and an answer ends it.
 *
 * Three failures in a row mean away. Calls sent together that fail together count as one, so a single slow moment on a
 * page with many reads changes nothing. A used-up plan needs only one: the store
 * itself said so, and it will not come back in seconds.
 */
const FAILURES_BEFORE_AWAY = 3;
const TRY_AGAIN_MS = 30_000;
const TRY_AGAIN_USED_UP_MS = 5 * 60_000;

let failures = 0;
let away: { why: StoreFailure; tryAt: number; everyMs: number } | null = null;

function storeAnswered(): void {
  failures = 0;
  if (away) {
    away = null;
    standIn = memoryBackend();
  }
}

/** `seen` is the count when the call was sent: if another failure was counted since, the two overlapped. */
function storeFailed(why: StoreFailure, usedUp: boolean, seen: number): void {
  if (failures === seen) failures += 1;
  if (!usedUp && failures < FAILURES_BEFORE_AWAY && !away) return;
  const everyMs = usedUp ? TRY_AGAIN_USED_UP_MS : TRY_AGAIN_MS;
  away = { why, tryAt: Date.now() + everyMs, everyMs };
}

/** Throws while the store is away, except for the one call whose turn it is to try it. */
function throwIfAway(): void {
  if (!away) return;
  const now = Date.now();
  if (now < away.tryAt) throw new StoreError(away.why);
  // This call is the try. The others go on being answered at once until it is done.
  away.tryAt = now + away.everyMs;
}

/** The plan's requests are spent. Full storage is not this: it stops writes and still answers reads. */
const usedUpPlan = (said: string): boolean => /\brequests? limit exceeded/i.test(said);

/** The store turned the call away whatever it asked. Any other error is about one command, so the store is there. */
const turnedAway = (status: number, why: StoreFailure): boolean => why === 'refused' || status === 429 || status >= 500;

/** One request to the store. Every call but the health check goes through here. */
async function send(cfg: { url: string; token: string }, path: '' | '/pipeline', body: unknown): Promise<unknown> {
  throwIfAway();
  const seen = failures;
  let res: Response;
  let said = '';
  let json: unknown;
  try {
    res = await fetch(cfg.url + path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
    });
    if (res.ok) json = await res.json();
    else said = await res.text();
  } catch (error) {
    storeFailed(error instanceof Error && error.name === 'TimeoutError' ? 'timed-out' : 'other', false, seen);
    throw error;
  }
  if (res.ok) {
    const answers = Array.isArray(json) ? (json as { error?: string }[]) : [json as { error?: string } | null];
    said = answers.find((item) => item?.error)?.error ?? '';
  }
  if (res.ok && !said) {
    storeAnswered();
    return json;
  }
  const why = whyRefused(res.status, said);
  if (usedUpPlan(said) || turnedAway(res.status, why)) storeFailed(why, usedUpPlan(said), seen);
  else storeAnswered();
  // A pipeline answers command by command, so its caller reads the ones that worked.
  if (res.ok && Array.isArray(json) && why === 'other') return json;
  throw new StoreError(why);
}

function upstashBackend(cfg: { url: string; token: string }): CacheBackend {
  const command = async (cmd: (string | number)[]): Promise<unknown> => ((await send(cfg, '', cmd)) as { result?: unknown } | null)?.result;
  return {
    name: 'upstash',
    async get(key) {
      const result = await command(['GET', storePrefix() + key]);
      return typeof result === 'string' ? result : null;
    },
    async set(key, value, ttlSeconds) {
      await command(['SET', storePrefix() + key, value, 'EX', Math.max(1, Math.floor(ttlSeconds))]);
    },
    async ping() {
      // Short deadline: health checks must stay fast even when Redis is unreachable.
      // It always asks the store itself, so health never repeats what was remembered.
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(['PING']),
        cache: 'no-store',
        signal: AbortSignal.timeout(800),
      });
      if (!res.ok) throw new StoreError(whyRefused(res.status, await res.text()));
      const json = (await res.json()) as { error?: string };
      if (json.error) throw new StoreError(whyRefused(res.status, json.error));
      // It answered, so the next call may try it now. Only that call's own answer ends being away.
      if (away) away.tryAt = Date.now();
    },
  };
}

/**
 * Low-level Upstash REST command for callers that need more than get/set (e.g. INCR/EXPIRE for a
 * shared rate limiter). Returns null when Upstash is NOT configured (caller falls back). Throws on a
 * transport error so the caller can decide how to degrade.
 */
export async function upstashCommand(cmd: (string | number)[]): Promise<unknown | null> {
  const cfg = upstashConfig();
  if (!cfg) return null;
  const json = (await send(cfg, '', cmd)) as { result?: unknown } | null;
  return json?.result ?? null;
}

/**
 * Several Upstash commands in one round trip (the REST `/pipeline` endpoint). Returns each command's
 * result in order, or null when Upstash is NOT configured. Throws on a transport error, like
 * upstashCommand. Upstash still meters each command in the pipeline as one command.
 */
export async function upstashPipeline(commands: (string | number)[][]): Promise<unknown[] | null> {
  const cfg = upstashConfig();
  if (!cfg) return null;
  if (commands.length === 0) return [];
  const json = (await send(cfg, '/pipeline', commands)) as Array<{ result?: unknown; error?: string }>;
  return json.map((item) => (item.error ? null : (item.result ?? null)));
}

// --- In-process fallback backend -----------------------------------------------------------

const MEMORY_MAX_ENTRIES = 500;

function memoryBackend(): CacheBackend {
  const store = new Map<string, { value: string; expiresAt: number }>();
  return {
    name: 'memory',
    async get(key) {
      const hit = store.get(key);
      if (!hit) return null;
      if (Date.now() >= hit.expiresAt) {
        store.delete(key);
        return null;
      }
      return hit.value;
    },
    async set(key, value, ttlSeconds) {
      // Simple insertion-order eviction keeps the map bounded; entries also self-expire on read.
      if (store.size >= MEMORY_MAX_ENTRIES && !store.has(key)) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.delete(key); // refresh insertion order on overwrite
      store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
  };
}

/**
 * What this server keeps for itself while the store is away, so a page does not fetch the same prices again for every
 * reader. Only cacheGet reads it, only while the store is away, and it is emptied the moment the store answers.
 */
let standIn = memoryBackend();

// --- Public API -----------------------------------------------------------------------------

let backend: CacheBackend | null = null;

function getBackend(): CacheBackend {
  if (!backend) {
    const cfg = upstashConfig();
    backend = cfg ? upstashBackend(cfg) : memoryBackend();
  }
  return backend;
}

/**
 * Whether the shared store (Upstash) is configured on this deployment, read from env on every call.
 * For the few things that are only correct when every instance counts in ONE place - the free AI
 * pool's daily ceiling is the first - as opposed to the cache, which is happy to fall back to memory.
 */
export function sharedStoreConfigured(): boolean {
  return upstashConfig() !== null;
}

/** Which backend is SELECTED from env (no liveness implied) - see cacheBackendStatus(). */
export function cacheBackendName(): 'upstash' | 'memory' {
  return getBackend().name;
}

/**
 * Verified backend status for /api/health. Because every cache operation swallows errors
 * (cache is an optimisation, never a requirement), this probe is the ONE place a broken
 * Redis can surface: a dead/revoked Upstash reports 'upstash-unreachable-' and why, instead of
 * silently missing forever. Never throws; bounded at ~800ms; health's ok stays unconditional.
 */
export async function cacheBackendStatus(): Promise<'upstash' | `upstash-unreachable-${StoreFailure}` | 'memory'> {
  const b = getBackend();
  if (b.name !== 'upstash') return 'memory';
  try {
    await b.ping?.();
    return 'upstash';
  } catch (error) {
    if (error instanceof StoreError) return `upstash-unreachable-${error.why}`;
    return error instanceof Error && error.name === 'TimeoutError' ? 'upstash-unreachable-timed-out' : 'upstash-unreachable-other';
  }
}

/** Test seam: reset backend selection (e.g. after changing env in a test) and what is remembered of a store that was away. */
export function resetCacheForTests(): void {
  backend = null;
  failures = 0;
  away = null;
  standIn = memoryBackend();
}

/** Read a cached JSON value. Any backend error reads as a miss, never a failure; while the store is away, this server's own copy answers. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    return await cacheGetOrThrow<T>(key);
  } catch {
    if (!away) return null;
    const own = await standIn.get(storePrefix() + key);
    return own === null ? null : (JSON.parse(own) as T);
  }
}

/** The same read for the few callers that must tell "nothing kept" (null) from "could not be read" (a throw). */
export async function cacheGetOrThrow<T>(key: string): Promise<T | null> {
  const hit = await getBackend().get(key);
  return hit !== null ? (JSON.parse(hit) as T) : null;
}

/** Store a JSON value best-effort. AWAIT this (it never throws): on serverless, un-awaited
 *  work can be frozen mid-flight when the response is sent, silently dropping the write.
 *  The Upstash REST SET is single-digit ms; the memory backend is synchronous in practice.
 *  True when the value was stored, for a caller whose next write depends on this one. */
export async function cacheSet<T>(key: string, value: T, ttlSeconds: number): Promise<boolean> {
  try {
    await getBackend().set(key, JSON.stringify(value), ttlSeconds);
    return true;
  } catch {
    // Best-effort write; the caller already has the value. It is not in the shared store, so this stays false.
    if (away) {
      const own = JSON.stringify(value);
      if (typeof own === 'string') await standIn.set(storePrefix() + key, own, ttlSeconds);
    }
    return false;
  }
}

/**
 * Read-through cache. On hit, returns the cached value; on miss (or any backend error),
 * computes `fn()` and stores the result best-effort. `ttlSeconds` bounds staleness - pick it
 * per call site from how fresh the data must be, not from what feels fast. When some results
 * must not be cached (e.g. transient failures), use cacheGet/cacheSet directly instead.
 */
export async function cached<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;
  const value = await fn();
  // Awaited deliberately: fire-and-forget writes get dropped on serverless freeze.
  await cacheSet(key, value, ttlSeconds);
  return value;
}
