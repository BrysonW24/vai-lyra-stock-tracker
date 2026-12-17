/**
 * One way to get a completion, whoever is paying for it.
 *
 * A route resolves the caller's credentials (src/lib/ai/credentials.ts) and hands them here. There
 * are three kinds, and each has its own fence:
 *   * the caller's OWN key - their quota, their model, retried on a rate limit;
 *   * Lyra's hosted key - the house budget is charged first, and a 429 is never retried into. When
 *     the house cannot answer and the route may use the pool, the request moves there;
 *   * the FREE POOL of open models - the per-caller and pool-wide caps are charged first, and the
 *     pool picks the provider (src/lib/ai/free-pool.ts).
 * Every route used to carry its own copy of the first two; the pool made a third, so they live in
 * one place. The answer comes back unguarded - running guardProse on it is still the route's job,
 * because only the route knows what the model was shown.
 */
import { complete, resolveModel, type AiProvider } from '@/lib/ai/gateway';
import type { TokenUsage } from '@/lib/ai/cost';
import { chargeHostedBudgetShared } from '@/lib/ai/budget-tracker';
import { classifyAiFailure, type AiFailureReason } from '@/lib/ai/failures';
import { countPool } from '@/lib/ai/pool-tally';
import { chargeFreeCaps, completeFromPool, POOL_DEADLINE_MS } from '@/lib/ai/free-pool';
import type { ResolvedAiCredentials } from '@/lib/ai/credentials';
import { failureLabel, OWN_KEY_MODEL, recordAiCall } from '@/lib/ai/usage';
import { currentTraceLabels } from '@/lib/ai/langfuse/labels';

export interface AnswerRequest {
  system: string;
  prompt: string;
  maxTokens: number;
  /** What to charge the house budget for this call when it rides Lyra's hosted key. */
  budgetTokens: number;
  temperature?: number;
  /**
   * How long this answer may take in all, in ms, when a deadline applies (a house key with the pool
   * behind it, or the pool itself). A route that has already spent time loading data passes what is
   * left of its own limit. Default 45 seconds. A reader's own key is not bound by it - their key,
   * their provider's pace.
   */
  deadlineMs?: number;
  /**
   * On a free-pool answer: ask only the pool models after this `provider:model`. askModel() sets it
   * for its one retry when a pool answer failed its check, so the same model is not asked twice.
   */
  poolAfter?: string;
}

const DEFAULT_ANSWER_BUDGET_MS = 45_000;

/** Which fence produced the outcome: the caller's own key, Lyra's hosted key, or the free pool. */
export type AnswerVia = 'user' | 'hosted' | 'free_pool' | 'none';

export type Answer =
  /** `poolTarget` is set when the free pool answered: the `provider:model` in the chain that did. */
  | { ok: true; text: string; provider: AiProvider; model: string; usage: TokenUsage | null; costUsd: number | null; via: AnswerVia; poolTarget?: string }
  | { ok: false; reason: AiFailureReason; provider: AiProvider; model: string; via: AnswerVia };

/**
 * The house's own reasons for not answering - its budget is spent, its credit has run out, its key
 * is wrong, the provider is refusing or down. None is the caller's doing, so when the route may use
 * the free pool the request goes there instead of failing.
 */
const HOUSE_FAILURES: ReadonlySet<AiFailureReason> = new Set<AiFailureReason>([
  'budget',
  'provider_rate_limited',
  'provider_unavailable',
  'invalid_key',
  'invalid_model',
  'empty_response',
  'error',
]);

/**
 * When the free pool stands behind a house key, the house gets ONE attempt of this length - not its
 * usual three of thirty seconds. Together with the pool's own deadline that keeps the whole answer
 * inside the routes' 60-second limit, so a house provider that hangs still ends in a free answer or
 * the figures, never in a function that was cut off.
 */
const HOUSE_ATTEMPT_WITH_POOL_BEHIND_MS = 15_000;
/** What the house attempt must leave of the answer's time for the pool to be worth asking. */
const HOUSE_LEAVES_FOR_POOL_MS = 10_000;

/** Why the pool could not answer - not the caller's doing, so an entitled reader's house key may. */
const POOL_COULD_NOT_ANSWER: ReadonlySet<AiFailureReason> = new Set<AiFailureReason>(['free_pool_exhausted', 'provider_unavailable', 'provider_rate_limited', 'empty_response', 'invalid_key', 'invalid_model', 'error']);
/** Under this the house key is not worth asking: the route answers with the figures instead. */
const MIN_HOUSE_FALLBACK_MS = 8_000;

async function fromPool(creds: ResolvedAiCredentials, identity: string, request: AnswerRequest, left: () => number): Promise<Answer> {
  const caps = await chargeFreeCaps(identity);
  if (!caps.ok) return { ok: false, reason: caps.reason, provider: creds.provider, model: 'n/a', via: 'free_pool' };
  // The pool gets what is left of the answer's time, never more than its own deadline. With too
  // little left it tries nobody and says it is out - the route then answers with the figures.
  const outcome = await completeFromPool(
    {
      system: request.system,
      prompt: request.prompt,
      maxTokens: request.maxTokens,
      temperature: request.temperature,
      ...(request.poolAfter !== undefined ? { after: request.poolAfter } : {}),
    },
    Date.now(),
    Date.now,
    Math.min(POOL_DEADLINE_MS, left()),
  );
  if (!outcome.ok) return { ok: false, reason: outcome.reason, provider: creds.provider, model: 'n/a', via: 'free_pool' };
  const { text, provider, model, usage, costUsd } = outcome.result;
  return { ok: true, text, provider, model, usage, costUsd, via: 'free_pool', poolTarget: outcome.target };
}

/** Never throws: a failure is a reason the UI already knows how to explain. */
export async function answerWith(creds: ResolvedAiCredentials, identity: string, request: AnswerRequest): Promise<Answer> {
  if (creds.source === 'none') return { ok: false, reason: 'no_key', provider: creds.provider, model: 'n/a', via: 'none' };
  const startedAt = Date.now();
  const left = () => (request.deadlineMs ?? DEFAULT_ANSWER_BUDGET_MS) - (Date.now() - startedAt);
  if (creds.source === 'free_pool') {
    const pooled = await fromPool(creds, identity, request, left);
    const house = creds.houseFallback;
    // Open-first: the pool answered, or the failure is the caller's own (their share is used) - done.
    if (pooled.ok || !house || !POOL_COULD_NOT_ANSWER.has(pooled.reason) || left() < MIN_HOUSE_FALLBACK_MS) return pooled;
    // The pool could not answer an entitled reader. The house key does - and that paid call is logged
    // and counted, never silent. Names and a reason only: no prompt, no key, no user.
    console.warn(JSON.stringify({ event: 'lyra.ai_open_first_fallback', schemaVersion: 1, source: house.source, reason: pooled.reason }));
    await countPool('house_fallback', Date.now());
    return answerWith(house, identity, { ...request, deadlineMs: left() });
  }

  const own = creds.source === 'user';
  const via: AnswerVia = own ? 'user' : 'hosted';
  const model = resolveModel(creds.provider, creds.model);
  const handsOver = !own && creds.poolFallback === true;
  const failed = (reason: AiFailureReason, usedModel: string = model): Promise<Answer> | Answer => {
    if (!handsOver || !HOUSE_FAILURES.has(reason)) return { ok: false, reason, provider: creds.provider, model: usedModel, via };
    // The reader is still answered, so nobody would otherwise learn the house key is failing - a
    // wrong model id or a revoked key would hand over quietly on every request. Names and a
    // reason only: no prompt, no key, no user.
    console.warn(JSON.stringify({ event: 'lyra.ai_house_handover', schemaVersion: 1, source: creds.source, model: usedModel, reason }));
    return fromPool(creds, identity, request, left);
  };

  if (!own) {
    const budget = await chargeHostedBudgetShared(creds.source, request.budgetTokens);
    if (budget.decision === 'block') return failed('budget');
  }
  // A reader's own key is filed under one name, so an unusual model id cannot point at one reader.
  const filedModel = (used: string) => (own ? OWN_KEY_MODEL : used);
  // The feature, from the labels the door (model.ts) sets around the call for tracing; unnamed calls are `other`.
  const component = currentTraceLabels()?.component?.trim() || 'other';
  const callStarted = Date.now();
  try {
    const result = await complete({
      provider: creds.provider,
      apiKey: creds.apiKey,
      model: creds.model,
      system: request.system,
      prompt: request.prompt,
      maxTokens: request.maxTokens,
      temperature: request.temperature,
      retryOn429: own,
      // With the pool behind it: one attempt, timed from now (its wait for a queue slot included),
      // and never so long that the pool is left with nothing.
      ...(handsOver ? { maxAttempts: 1, timeoutMs: Math.max(1_000, Math.min(HOUSE_ATTEMPT_WITH_POOL_BEHIND_MS, left() - HOUSE_LEAVES_FOR_POOL_MS)), boundQueue: true } : {}),
    });
    void recordAiCall({
      component, provider: result.provider, model: filedModel(result.model), ok: Boolean(result.text),
      ...(result.text ? {} : { reason: 'empty_response' }), latencyMs: Date.now() - callStarted,
      tokensIn: result.usage?.inputTokens, tokensOut: result.usage?.outputTokens,
    });
    if (!result.text) return failed('empty_response', result.model);
    return { ok: true, text: result.text, provider: result.provider, model: result.model, usage: result.usage, costUsd: result.costUsd, via };
  } catch (error) {
    const reason = classifyAiFailure(error);
    void recordAiCall({ component, provider: creds.provider, model: filedModel(model), ok: false, reason: failureLabel(error, reason), latencyMs: Date.now() - callStarted });
    return failed(reason);
  }
}
