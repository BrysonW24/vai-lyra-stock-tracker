/**
 * Langfuse tracing for the app's model calls. One call per model answer:
 *
 *   const traceId = traceGeneration({ name: 'chat.answer', component: 'chat', provider, model,
 *     latencyMs, inputTokens, outputTokens, outcome: 'ok', traceId: run.id, readerOptedOut,
 *     scores: { guard_pass: true } });
 *   scoreTrace(traceId, { accuracy: 0.9 }, { readerOptedOut });
 *
 * What it promises:
 *   - Inert without LANGFUSE_BASE_URL (or LANGFUSE_HOST) and both keys: no network, no Redis, nothing.
 *     Vercel sets them on Production only, so previews and local runs never trace.
 *   - Never throws, never slows the answer: the send is scheduled with next/server after(), which
 *     keeps the function alive until it lands, after the response has gone. Every POST has a 2.5s
 *     deadline. flushLangfuse() awaits whatever is still in flight (scripts and tests).
 *   - Metadata only: names, the model, latency, token counts, the outcome and scores. No prompt,
 *     answer or reader text is ever sent, and there is no switch that sends it. The few strings
 *     that do travel are scrubbed of emails, phone numbers, account ids and secrets.
 *   - A reader who opted out sends nothing at all; their call is only counted in the day's rollup.
 *   - The month's units are guarded in Redis (./budget.ts): failures only past 40k, nothing at 48k.
 *     LANGFUSE_RUN_UNIT_CAP caps one process (the weekly bake-off runs with 5000).
 *
 * The shape is shared with the workers (workers/stock_scanner/langfuse_trace.py) and pinned by
 * contracts/langfuse/trace-shape.json. How to read the traces: docs/langfuse-tracing.md.
 */
import 'server-only';
import { randomBytes } from 'node:crypto';
import { after } from 'next/server';
import { APP_VERSION } from '@/lib/version';
import {
  MemoryUnitStore,
  defaultUnitStore,
  readUsage,
  recordDay,
  reserveUnits,
  type DayField,
  type LangfuseUsage,
  type UnitStore,
} from './budget';
import {
  GENERATION_UNITS,
  isFailure,
  isOutcome,
  normalizeTraceId,
  safeEnvironment,
  scoreBodies,
  scoresFail,
  spanAttributes,
  type GenerationInput,
  type ScoreBody,
  type Scores,
} from './shape';
import {
  INGESTION_PATH,
  OTLP_PATH,
  SEND_TIMEOUT_MS,
  otlpBody,
  postJson,
  readConfig,
  scoreBatch,
  type Env,
  type FetchLike,
  type InertReason,
  type LangfuseConfig,
} from './transport';

export type { GenerationInput, ScoreName, Scores, TraceOutcome } from './shape';
export { currentTraceLabels, withTraceLabels, type TraceLabels } from './labels';
export type { LangfuseUsage, UsageDay } from './budget';

export interface GenerationTrace extends GenerationInput {
  /** Reuse an id you already have (the ai_runs uuid) so later scores and the database line up. */
  traceId?: string | null;
  /** The reader's tracing opt-out. True: nothing about this call leaves the app. */
  readerOptedOut?: boolean;
  /** When the call finished; defaults to now. The span starts latencyMs before it. */
  endedAt?: Date;
}

export interface ScoreOptions {
  readerOptedOut?: boolean;
  comment?: string | null;
  /** Attach to one observation; by default a score belongs to the whole trace. */
  observationId?: string | null;
}

export interface LangfuseStatus {
  connected: boolean;
  reason: InertReason | null;
  host: string | null;
}

export interface TracerDeps {
  env?: () => Env;
  fetchImpl?: FetchLike;
  store?: () => UnitStore;
  /** Keeps a send alive past the response. Default: next/server after(). */
  schedule?: (task: Promise<void>) => void;
  now?: () => Date;
  timeoutMs?: number;
  release?: string;
  randomHex?: (bytes: number) => string;
}

export interface LangfuseTracer {
  traceGeneration(trace: GenerationTrace): string;
  scoreTrace(traceId: string, scores: Scores, options?: ScoreOptions): void;
  flush(): Promise<void>;
  status(): LangfuseStatus;
  usage(days?: number): Promise<LangfuseUsage>;
}

const SERVICE = 'lyra-app';
const OBSERVATION_ID = /^[0-9a-f]{16}$/;

function scheduleAfterResponse(task: Promise<void>): void {
  try {
    after(task);
  } catch {
    // Outside a request (a script, a test): the task is already running and flushLangfuse() awaits it.
  }
}

function environmentOf(env: Env): string {
  const chosen =
    env.LANGFUSE_TRACING_ENVIRONMENT?.trim() ||
    env.VERCEL_ENV?.trim() ||
    (env.NODE_ENV === 'production' ? 'production' : 'development');
  return safeEnvironment(chosen);
}

function runCap(env: Env): number | null {
  const cap = Number(env.LANGFUSE_RUN_UNIT_CAP);
  return Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : null;
}

const randomHexDefault = (bytes: number): string => randomBytes(bytes).toString('hex');

export function createLangfuseTracer(deps: TracerDeps = {}): LangfuseTracer {
  const readEnv = deps.env ?? (() => process.env as Env);
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const storeOf = deps.store ?? defaultUnitStore;
  const schedule = deps.schedule ?? scheduleAfterResponse;
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? SEND_TIMEOUT_MS;
  const release = deps.release ?? APP_VERSION;
  const randomHex = deps.randomHex ?? randomHexDefault;
  const fallback = new MemoryUnitStore();
  const pending = new Set<Promise<void>>();
  let runUnits = 0;

  const track = (work: () => Promise<void>): void => {
    const task = work().catch(() => undefined);
    pending.add(task);
    void task.finally(() => pending.delete(task));
    try {
      schedule(task);
    } catch {
      // A scheduler that throws still leaves the task running.
    }
  };

  const countOnly = (at: Date, field: DayField): void => {
    track(() => recordDay(storeOf(), at, { [field]: 1 }));
  };

  /** Cap check, reservation, the sends, and the day's rollup: the part that runs after the response. */
  const deliver = (
    env: Env,
    at: Date,
    units: number,
    failure: boolean,
    counts: Partial<Record<DayField, number>>,
    sends: Array<() => Promise<boolean>>,
  ): void => {
    const cap = runCap(env);
    if (cap !== null && runUnits + units > cap) {
      countOnly(at, 'dropped_cap');
      return;
    }
    runUnits += units;
    track(async () => {
      const store = storeOf();
      const reservation = await reserveUnits(store, fallback, units, failure, at);
      if (!reservation.send) {
        runUnits -= units;
        await recordDay(store, at, { dropped_budget: 1 });
        return;
      }
      const results = await Promise.all(sends.map((send) => send().catch(() => false)));
      const failed = results.some((ok) => !ok);
      await recordDay(store, at, failed ? { ...counts, send_failed: 1 } : counts);
    });
  };

  const scorePost = (config: LangfuseConfig, bodies: ScoreBody[], traceId: string, observationId: string | null, environment: string, at: Date) =>
    () =>
      postJson(
        config,
        INGESTION_PATH,
        scoreBatch(
          bodies.map((body) => ({ ...body, id: `${traceId}-${body.name}`, traceId, observationId, environment })),
          at.toISOString(),
        ),
        fetchImpl,
        timeoutMs,
      );

  return {
    traceGeneration(trace) {
      let traceId = '';
      try {
        traceId = normalizeTraceId(trace?.traceId) ?? randomHex(16);
        const env = readEnv();
        const { config } = readConfig(env);
        if (!config) return traceId;
        const at = now();
        if (trace.readerOptedOut === true) {
          countOnly(at, 'dropped_optout');
          return traceId;
        }
        const environment = environmentOf(env);
        const attributes = spanAttributes(trace, { environment, release });
        const bodies = scoreBodies(trace.scores);
        const outcome = isOutcome(trace.outcome) ? trace.outcome : 'error';
        const spanId = randomHex(8);
        const ended = trace.endedAt instanceof Date && Number.isFinite(trace.endedAt.getTime()) ? trace.endedAt.getTime() : at.getTime();
        const latency = Math.max(0, Math.round(Number.isFinite(trace.latencyMs) ? trace.latencyMs : 0));
        const sends: Array<() => Promise<boolean>> = [
          () =>
            postJson(
              config,
              OTLP_PATH,
              otlpBody({
                traceId,
                spanId,
                name: String(attributes['langfuse.trace.name']),
                startMs: ended - latency,
                endMs: ended,
                attributes,
                error: outcome === 'error',
                service: SERVICE,
              }),
              fetchImpl,
              timeoutMs,
            ),
        ];
        if (bodies.length) sends.push(scorePost(config, bodies, traceId, spanId, environment, at));
        deliver(env, at, GENERATION_UNITS + bodies.length, isFailure(outcome, bodies), {
          units: GENERATION_UNITS + bodies.length,
          generations: 1,
          scores: bodies.length,
        }, sends);
      } catch {
        // A tracer never breaks the answer it traces.
      }
      return traceId || randomHexDefault(16);
    },

    scoreTrace(traceId, scores, options = {}) {
      try {
        const id = normalizeTraceId(traceId);
        if (!id) return;
        const env = readEnv();
        const { config } = readConfig(env);
        if (!config) return;
        const at = now();
        if (options?.readerOptedOut === true) {
          countOnly(at, 'dropped_optout');
          return;
        }
        const bodies = scoreBodies(scores, options?.comment);
        if (!bodies.length) return;
        const observationId =
          typeof options?.observationId === 'string' && OBSERVATION_ID.test(options.observationId) ? options.observationId : null;
        const environment = environmentOf(env);
        deliver(env, at, bodies.length, scoresFail(bodies), { units: bodies.length, scores: bodies.length }, [
          scorePost(config, bodies, id, observationId, environment, at),
        ]);
      } catch {
        // Scoring never breaks the caller either.
      }
    },

    async flush() {
      while (pending.size) await Promise.allSettled([...pending]);
    },

    status() {
      try {
        const env = readEnv();
        const result = readConfig(env);
        return { connected: result.config !== null, reason: result.reason, host: result.config ? result.config.baseUrl : null };
      } catch {
        return { connected: false, reason: 'missing_keys', host: null };
      }
    },

    usage(days = 30) {
      return readUsage(storeOf(), now(), days);
    },
  };
}

const tracer = createLangfuseTracer();

/** Trace one model call. Returns the 32-hex trace id (to score it later). Never throws. */
export const traceGeneration = (trace: GenerationTrace): string => tracer.traceGeneration(trace);
/** Score a trace: accuracy, faithfulness and zest from 0 to 1, guard_pass true or false. Never throws. */
export const scoreTrace = (traceId: string, scores: Scores, options?: ScoreOptions): void =>
  tracer.scoreTrace(traceId, scores, options);
/** Await every send still in flight. Routes need not call it (after() keeps them alive). */
export const flushLangfuse = (): Promise<void> => tracer.flush();
/** Whether tracing is on here, and why not when it is not. Never includes a key. */
export const langfuseStatus = (): LangfuseStatus => tracer.status();
/** The month's units and the per-day rollup, for an owner page. */
export const readLangfuseUsage = (days?: number): Promise<LangfuseUsage> => tracer.usage(days);
