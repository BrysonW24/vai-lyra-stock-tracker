/**
 * The free pool - Lyra's AI for everyone, on open-weight models that cost nothing to run.
 *
 * The founder asked on 2026-11-06 for chat (and every other AI answer) to be free. No free server
 * can run a model fast enough to chat, so the pool borrows the free hosted tiers of providers that
 * serve open-source models: Cloudflare Workers AI and Groq, with OpenRouter's free models as a
 * spare. Each is small - a daily allowance shared by everyone who uses Lyra - so they are a CHAIN:
 * the first that can answer does, a provider that says "not now" (429) is left alone for as long
 * as it asked, and when none can answer the caller gets a typed "exhausted" and shows the engine's
 * own figures without prose. Nothing here can bill: the keys are free-tier keys with no card.
 *
 * Three rules:
 *   * THE PROVIDERS ARE LYRA'S CHOICE, NEVER THE CALLER'S. The chain comes from the server's env
 *     (LYRA_FREE_POOL) and the keys from the server's env. A request body cannot name a pool
 *     provider, a pool model or a key.
 *   * ONE PERSON CANNOT DRAIN IT. The pool is open without sign-in (the free product has no
 *     accounts), so every caller is capped per minute and per day by identity - a user id, or an
 *     IP address (an IPv6 caller is counted by /64, the block one connection is given) - and the
 *     pool as a whole has a daily ceiling. All three counters live in Redis, and on a host that runs
 *     many instances the pool stays OFF without it: a ceiling counted per instance is no ceiling.
 *   * IT ANSWERS WHEN ASKED, NEVER ON A PAGE VIEW. A route may only hand a request to the pool when
 *     a person asked for that answer - chat, or a tap on "explain this". The narration the dashboard
 *     used to fetch on load would spend the day's allowance on people who never read it.
 *   * IT IS QUICK OR IT STEPS ASIDE. One attempt per provider with a short timeout and one overall
 *     deadline; the chain is the retry. A reader waits seconds for prose, never minutes.
 *   * THE GUARDS DO NOT KNOW WHO ANSWERED. Whatever a pool model writes goes through the same
 *     grounding, advice and prediction checks as any other model's answer.
 *
 * What is sent to a provider: the question, the conversation, and the dashboard context that
 * grounds the answer (which includes the caller's holdings). Cloudflare states it does not train
 * on or retain it; Groq does not train on it and keeps logs for up to 30 days unless zero
 * retention is switched on for the organisation. The privacy page says so.
 */
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { countPool } from '@/lib/ai/pool-tally';
import { complete, CircuitOpenError, ProviderHttpError, type AiCompleteResult } from '@/lib/ai/gateway';
import { classifyAiFailure, type AiFailureReason } from '@/lib/ai/failures';
import { sharedStoreConfigured, upstashCommand } from '@/lib/cache';
import { rateLimitShared, windowFull } from '@/lib/ratelimit';
import { countAiOutcome, failureLabel, recordAiCall } from '@/lib/ai/usage';
import { currentTraceLabels } from '@/lib/ai/langfuse/labels';

export type PoolProvider = 'cloudflare' | 'groq' | 'openrouter';

export interface PoolTarget {
  provider: PoolProvider;
  model: string;
}

/** Which env var holds each provider's free-tier key. Names only - values never leave the server. */
const KEY_ENV: Record<PoolProvider, string> = {
  cloudflare: 'CLOUDFLARE_AI_TOKEN',
  groq: 'GROQ_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

/**
 * The order the pool is tried in when LYRA_FREE_POOL is not set. Cloudflare first: its limit is a
 * daily allowance at 300 requests a minute, where Groq's free plan allows 8,000 tokens a minute
 * per model - about two chat answers.
 */
export const DEFAULT_POOL = MODEL_POOL.freePool.join(',');

/** A reasoning model thinks inside its output budget even when the thinking is hidden. */
export const REASONING_HEADROOM_TOKENS = 700;
const DEFAULT_COOLDOWN_SEC = 600; // a 429 with no Retry-After: leave the target alone for ten minutes
const MAX_COOLDOWN_SEC = 3_600;
const AUTH_COOLDOWN_SEC = 3_600; // a rejected key does not fix itself within the hour
const EMPTY_COOLDOWN_SEC = 300; // answered nothing to a question the next model could answer

/** One slow provider may not cost a reader more than this; the next target gets what is left. */
export const ATTEMPT_TIMEOUT_MS = 20_000;
/**
 * The whole pool answers within this long or the reader gets the figures instead. It is a wall, not
 * a start-by time: each target is given the smaller of its own timeout and what is left.
 */
export const POOL_DEADLINE_MS = 35_000;
/** Too little time left to be worth starting another provider. */
const MIN_ATTEMPT_MS = 3_000;

const PER_MINUTE = 6;
const PER_DAY = 40;
const GLOBAL_PER_DAY = 2_000;
const DAY_MS = 86_400_000;

function intEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

/** `provider:model, provider:model` in order. An entry with an unknown provider or no model is skipped. */
export function parsePool(spec: string | undefined | null): PoolTarget[] {
  const targets: PoolTarget[] = [];
  for (const entry of (spec ?? '').split(',')) {
    const trimmed = entry.trim();
    const cut = trimmed.indexOf(':');
    if (cut < 1) continue;
    const provider = trimmed.slice(0, cut).trim().toLowerCase();
    const model = trimmed.slice(cut + 1).trim();
    if (!model || !(provider in KEY_ENV)) continue;
    targets.push({ provider: provider as PoolProvider, model });
  }
  return targets;
}

function keyFor(target: PoolTarget): string {
  const key = process.env[KEY_ENV[target.provider]]?.trim() ?? '';
  // Cloudflare's address is built from the account id; a token without it cannot be used.
  if (target.provider === 'cloudflare' && !process.env.CLOUDFLARE_ACCOUNT_ID?.trim()) return '';
  return key;
}

/** The pool as configured, limited to the targets this deployment holds a key for. */
export function poolTargets(): PoolTarget[] {
  return parsePool(process.env.LYRA_FREE_POOL?.trim() || DEFAULT_POOL).filter((target) => keyFor(target) !== '');
}

/**
 * Whether the caps can be counted in one place. A single long-lived process (local dev, a Docker
 * self-host) counts correctly in memory. A serverless host runs many instances, each with its own
 * memory, so there the shared store is a requirement, not an optimisation.
 */
function capsAreCountable(): boolean {
  return sharedStoreConfigured() || !process.env.VERCEL;
}

export function freePoolAvailable(): boolean {
  return capsAreCountable() && poolTargets().length > 0;
}

// --- cooling: a target that said "not now" is left alone for as long as it asked ---------------

/**
 * When a target that could not answer may be able to again, from what the provider itself said.
 * `soon`: within ten minutes. `day`: its day's allowance is gone until 00:00 UTC. `later`: not before
 * 00:00 UTC, or a key or model that will not work again by waiting. `unsure`: it did not say, or it is
 * more than minutes and still today, so neither "a few minutes" nor "tomorrow" is true.
 */
type TargetWait = 'soon' | 'day' | 'later' | 'unsure';
/** What a reader can be told when nobody answered. */
export type PoolWait = 'soon' | 'day' | 'unsure';
const SOON_SEC = 600;

const TARGET_WAITS: ReadonlySet<string> = new Set<TargetWait>(['soon', 'day', 'later', 'unsure']);

function waitAfter(error: ProviderHttpError, nowMs: number): TargetWait {
  if (error.status === 429) {
    if (error.refusal) return error.refusal;
    if (error.retryAfterSec === null) return 'unsure';
    if (error.retryAfterSec <= SOON_SEC) return 'soon';
    return error.retryAfterSec >= secondsLeftInDay(nowMs) ? 'later' : 'unsure';
  }
  if (error.status >= 500) return 'soon';
  return error.status === 401 || error.status === 403 || error.status === 404 ? 'later' : 'unsure';
}

/**
 * One wait for the whole pool. One target back within minutes is enough to say so. The day is only called
 * used up when a provider said it is and no other one can answer before it is back; anything less certain
 * is `unsure`.
 */
function poolWait(waits: TargetWait[]): PoolWait {
  if (waits.includes('soon')) return 'soon';
  return waits.includes('day') && !waits.includes('unsure') ? 'day' : 'unsure';
}

/** Seconds to 00:00 UTC, when Cloudflare's daily allowance starts again. */
const secondsLeftInDay = (nowMs: number): number => Math.ceil((DAY_MS - (nowMs % DAY_MS)) / 1000);

const memoryCooling = new Map<string, { until: number; wait: TargetWait }>();

function coolingKey(target: PoolTarget): string {
  return `pool:cool:${target.provider}:${target.model}`;
}

async function redis(command: (string | number)[]): Promise<unknown | null | undefined> {
  // undefined = Redis did not answer; the caller falls back to this instance's memory.
  try {
    return await upstashCommand(command);
  } catch {
    return undefined;
  }
}

/** Why this target is being left alone, or null when it may be asked. */
async function coolingFor(target: PoolTarget, nowMs: number): Promise<TargetWait | null> {
  const key = coolingKey(target);
  const held = memoryCooling.get(key);
  if (held !== undefined) {
    if (held.until > nowMs) return held.wait;
    memoryCooling.delete(key);
  }
  const stored = await redis(['GET', key]);
  if (stored === null || stored === undefined) return null;
  // A value from before the reason was kept ("1") still means: leave it alone.
  return TARGET_WAITS.has(String(stored)) ? (String(stored) as TargetWait) : 'unsure';
}

async function cool(target: PoolTarget, seconds: number, nowMs: number, wait: TargetWait): Promise<void> {
  const ttl = Math.max(5, Math.min(MAX_COOLDOWN_SEC, Math.ceil(seconds)));
  const key = coolingKey(target);
  memoryCooling.set(key, { until: nowMs + ttl * 1000, wait });
  await redis(['SET', key, wait, 'EX', ttl]);
}

/** Test hook - cooling state is process-global by design. */
export function resetFreePoolForTests(): void {
  memoryCooling.clear();
}

// --- caps: per caller and for the pool as a whole ------------------------------------------------

export type FreeCapVerdict = { ok: true } | { ok: false; reason: 'free_limit' | 'free_pool_exhausted'; retryAfterSec: number };

const everyoneToday = () => ({ scope: 'ai-free-global-day', capacity: intEnv('LYRA_FREE_GLOBAL_PER_DAY', GLOBAL_PER_DAY), windowMs: DAY_MS });

/** True once the day's free answers, shared by everyone, are known to be spent. They come back at 00:00 UTC. Asking spends none. */
export async function freeDaySpent(nowMs: number = Date.now()): Promise<boolean> {
  return (await windowFull('everyone', everyoneToday(), nowMs)) === true;
}

/**
 * Count one free answer against the caller and against the pool. The windows are fixed UTC
 * windows, so the day's counters reset at 00:00 UTC - the same moment the providers' own daily
 * allowances do. The caller's own counters are charged BEFORE the pool's: checked the other way
 * round, someone already over their share would keep spending the ceiling everyone shares.
 */
export async function chargeFreeCaps(identity: string, nowMs: number = Date.now()): Promise<FreeCapVerdict> {
  const minute = await rateLimitShared(identity, { scope: 'ai-free-minute', capacity: intEnv('LYRA_FREE_PER_MINUTE', PER_MINUTE), windowMs: 60_000 }, nowMs);
  if (!minute.allowed) return { ok: false, reason: 'free_limit', retryAfterSec: minute.retryAfterSec };
  const day = await rateLimitShared(identity, { scope: 'ai-free-day', capacity: intEnv('LYRA_FREE_PER_DAY', PER_DAY), windowMs: DAY_MS }, nowMs);
  if (!day.allowed) return { ok: false, reason: 'free_limit', retryAfterSec: day.retryAfterSec };
  const everyone = await rateLimitShared('everyone', everyoneToday(), nowMs);
  if (!everyone.allowed) {
    await countPool('over_daily_ceiling', nowMs);
    return { ok: false, reason: 'free_pool_exhausted', retryAfterSec: everyone.retryAfterSec };
  }
  return { ok: true };
}

// --- the call --------------------------------------------------------------------------------------

export interface PoolAttempt {
  /** `provider:model` - Lyra's own configuration, safe to log. */
  target: string;
  reason: string;
}

export type PoolOutcome =
  /** `target` is the `provider:model` that answered - Lyra's own configuration, safe to log. */
  | { ok: true; result: AiCompleteResult; tried: PoolAttempt[]; target: string }
  /** `wait`: when somebody may be able to answer again, from what each provider said. Absent when none was tried. */
  | { ok: false; reason: AiFailureReason; tried: PoolAttempt[]; wait?: PoolWait };

export interface PoolRequest {
  system: string;
  prompt: string;
  maxTokens: number;
  temperature?: number;
  /**
   * Start AFTER this `provider:model`: only the targets later in the chain are tried. Used to ask the
   * next pool model once when the first one's answer failed its check. A name that is not in the
   * chain (the configuration changed) leaves nothing after it, so nothing is tried.
   */
  after?: string;
}

/** The chain from the target after `after`, or the whole chain when no `after` is given. */
function targetsAfter(targets: PoolTarget[], after: string | undefined): PoolTarget[] {
  if (after === undefined) return targets;
  const at = targets.findIndex((target) => `${target.provider}:${target.model}` === after);
  return at < 0 ? [] : targets.slice(at + 1);
}

/** Whether a pool model with a key comes after `target` - so a retry would ask someone new. */
export function poolHasTargetAfter(target: string): boolean {
  return targetsAfter(poolTargets(), target).length > 0;
}

export function isReasoningModel(target: PoolTarget): boolean {
  const id = target.model.toLowerCase();
  return id.includes('gpt-oss') || id.startsWith('qwen/') || id.includes('qwen3');
}

/**
 * Ask the pool. The first target that is not cooling and returns text answers; every other outcome
 * moves to the next. With no target left, `free_pool_exhausted` - unless the pool was never
 * configured, which is `no_key`.
 */
export async function completeFromPool(
  request: PoolRequest,
  nowMs: number = Date.now(),
  /** Wall clock for the overall deadline - a parameter so a test can run out of time on purpose. */
  clock: () => number = Date.now,
  /** How long the pool may take in all. A caller that has already spent time elsewhere passes less. */
  deadlineMs: number = POOL_DEADLINE_MS,
): Promise<PoolOutcome> {
  const configured = poolTargets();
  if (configured.length === 0) return { ok: false, reason: 'no_key', tried: [] };
  const targets = targetsAfter(configured, request.after);
  // Nothing later in the chain: no provider was asked, so nothing is counted as a failed answer.
  if (targets.length === 0) return { ok: false, reason: 'free_pool_exhausted', tried: [] };

  const tried: PoolAttempt[] = [];
  const emptied: PoolTarget[] = [];
  const waits: TargetWait[] = [];
  const startedAt = clock();
  for (const target of targets) {
    const name = `${target.provider}:${target.model}`;
    if (deadlineMs - (clock() - startedAt) < MIN_ATTEMPT_MS) {
      tried.push({ target: name, reason: 'out_of_time' });
      waits.push('soon');
      continue;
    }
    const cooling = await coolingFor(target, nowMs);
    if (cooling) {
      tried.push({ target: name, reason: 'cooling' });
      waits.push(cooling);
      continue;
    }
    // Measured after the cooling lookup: a slow shared store spends the pool's time too.
    const left = deadlineMs - (clock() - startedAt);
    if (left < MIN_ATTEMPT_MS) {
      tried.push({ target: name, reason: 'out_of_time' });
      waits.push('soon');
      continue;
    }
    // The feature, from the labels the caller set around the call for tracing; unnamed calls are `other`.
    const component = currentTraceLabels()?.component?.trim() || 'other';
    const callStarted = clock();
    try {
      const result = await complete({
        provider: target.provider,
        apiKey: keyFor(target),
        model: target.model,
        system: request.system,
        prompt: request.prompt,
        maxTokens: request.maxTokens + (isReasoningModel(target) ? REASONING_HEADROOM_TOKENS : 0),
        temperature: request.temperature,
        // A 429 on a shared free key is the pool's signal to move on, never something to retry into.
        retryOn429: false,
        // One short attempt, in the pool's own queue and behind the pool's own circuit breaker,
        // and never longer than what is left of the pool's deadline.
        maxAttempts: 1,
        timeoutMs: Math.min(ATTEMPT_TIMEOUT_MS, left),
        lane: 'pool',
      });
      const answered = Boolean(result.text.trim());
      // Not waited for, like cooling: the reader's answer does not hang on a telemetry write.
      void recordAiCall({
        component, provider: target.provider, model: target.model, ok: answered, ...(answered ? {} : { reason: 'empty_response' }),
        latencyMs: clock() - callStarted, tokensIn: result.usage?.inputTokens, tokensOut: result.usage?.outputTokens,
      });
      if (answered) {
        await countPool('answered', nowMs);
        // A model later in the chain answered: the first choice was cooling, out of time or failed.
        if (tried.length > 0) void countAiOutcome(component, target.provider, target.model, 'fell_next');
        // This model could answer, so the ones that came back empty were at fault, not the question: the next
        // readers skip them for a few minutes instead of each waiting out the same silence. When nobody answers,
        // nothing is cooled: one odd question must not take the pool away from everyone.
        for (const silent of emptied) void cool(silent, EMPTY_COOLDOWN_SEC, nowMs, 'soon');
        return { ok: true, result, tried: [...tried, { target: name, reason: 'ok' }], target: name };
      }
      tried.push({ target: name, reason: 'empty_response' });
      waits.push('soon');
      emptied.push(target);
    } catch (error) {
      const reason = error instanceof CircuitOpenError ? 'provider_unavailable' : classifyAiFailure(error);
      // A breaker that is open made no call, so there is nothing to time.
      if (!(error instanceof CircuitOpenError)) {
        void recordAiCall({ component, provider: target.provider, model: target.model, ok: false, reason: failureLabel(error, reason), latencyMs: clock() - callStarted });
      }
      tried.push({ target: name, reason });
      const wait: TargetWait = error instanceof ProviderHttpError ? waitAfter(error, nowMs) : reason === 'provider_unavailable' ? 'soon' : 'unsure';
      waits.push(wait);
      // Cooling is marked in this instance's memory at once and written to the shared store without
      // being waited for: the reader's answer does not hang on a bookkeeping write.
      if (error instanceof ProviderHttpError) {
        // A used-up day is never held past the moment the allowance starts again.
        const seconds = error.retryAfterSec ?? DEFAULT_COOLDOWN_SEC;
        if (error.status === 429) void cool(target, wait === 'day' ? Math.min(seconds, secondsLeftInDay(nowMs)) : seconds, nowMs, wait);
        else if (error.status === 401 || error.status === 403) void cool(target, AUTH_COOLDOWN_SEC, nowMs, wait);
      }
    }
  }
  await countPool('could_not_answer', nowMs);
  return { ok: false, reason: 'free_pool_exhausted', tried, wait: poolWait(waits) };
}
