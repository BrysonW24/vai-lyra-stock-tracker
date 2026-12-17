/**
 * The one door: the only way the app asks a model for anything.
 *
 * A call is a PromptSpec - a versioned prompt id, a usage feature, a label for every input saying
 * whose words it is, a pure `render` that builds the prompt from those inputs, and a `check` that
 * turns the model's text into the answer the caller may show, or refuses it. askModel() renders,
 * asks whoever the credentials say pays (answerWith: own key, hosted key, free pool), runs the
 * check and writes exactly one usage row per model asked. A caller cannot get at an answer that
 * skipped its check, and the offline eval sets (lyra-evals/) score the same render and check the
 * app runs.
 *
 * One retry, and only on the free pool: a route may ask that, when a pool model's answer fails its
 * check, the NEXT model in the pool is asked once (retryNextPoolModel). The retry is pool-only - it
 * never carries a house key - and it is charged to the caller's free caps like any pool answer.
 */
import { randomUUID } from 'node:crypto';
import { answerWith, type AnswerVia } from '@/lib/ai/answer';
import { countAiOutcome, OWN_KEY_MODEL, type ChainOutcome } from '@/lib/ai/usage';
import { recordAiRun, hashInput, type AiRunStatus } from '@/lib/ai/audit';
import type { ResolvedAiCredentials } from '@/lib/ai/credentials';
import { poolHasTargetAfter } from '@/lib/ai/free-pool';
import type { TokenUsage } from '@/lib/ai/cost';
import type { AiFailureReason } from '@/lib/ai/failures';
import type { AiProvider } from '@/lib/ai/gateway';
import { scoreTrace, withTraceLabels } from '@/lib/ai/langfuse';
import type { AiAgentName, AiToolName } from '@/lib/ai/policy';
import type { Labels } from '@/lib/ai/whose-words';

export type AiFeature =
  | 'chat'
  | 'daily_brief'
  | 'explain_signal'
  | 'scout_brief'
  | 'findings_view'
  | 'research_analyst'
  | 'trade_readiness'
  | 'smart_money'
  | 'market_story';

export interface RenderedPrompt {
  system: string;
  prompt: string;
}

/** What a check made of the model's text. `value` is what the caller may use. */
export type Checked<Value> =
  | { status: 'ok'; value: Value; audited: string; flags?: string[]; citations?: number }
  | {
      status: Exclude<AiRunStatus, 'ok' | 'error'>;
      reason: string | null;
      /** What can still be used from a refused answer (never its prose). */
      value?: Value;
      audited: string;
      flags?: string[];
      errors?: string[];
      citations?: number;
    };

export interface PromptSpec<Input, Value> {
  feature: AiFeature;
  /** `<name>-v<n>`. Bump it whenever render() changes what a model is asked. */
  promptVersion: string;
  /** The name usage rows are filed under, when it differs from the feature. */
  agent?: AiAgentName;
  words: Labels<Input>;
  maxTokens: number;
  /** What one call costs the house budget when it rides a key Lyra pays for. */
  budgetTokens: number;
  temperature?: number;
  tools?: AiToolName[];
  render(input: Input): RenderedPrompt;
  check(text: string, input: NoInfer<Input>, rendered: RenderedPrompt): Checked<Value>;
}

export interface Asker {
  creds: ResolvedAiCredentials;
  /** A user id, or an anonymous caller's address key - hashed before it reaches a log. */
  identity: string;
  deadlineMs?: number;
  /** What to fingerprint in the usage row. Default: the labelled inputs. */
  hashOf?: unknown;
  /**
   * When the free pool answered and the answer failed its check, ask the next pool model once.
   * Never the same model, never a paid key. Opt-in per route: structured answers from the smaller
   * open models fail their schema more often, and a second free model beats no answer.
   */
  retryNextPoolModel?: boolean;
}

/** The whole ask, both attempts together, when the asker sets no deadline (answerWith's own default). */
const DEFAULT_ASK_MS = 45_000;
/** Under this much time left, a retry is not worth starting: the route answers from the engine. */
const MIN_RETRY_MS = 8_000;

interface Served {
  via: AnswerVia;
  provider: AiProvider;
  model: string;
}

export type ModelReply<Value> =
  | ({ ok: true; value: Value } & Served)
  | ({ ok: false; failed: 'model'; reason: AiFailureReason } & Served)
  | ({ ok: false; failed: 'check'; reason: string; value?: Value } & Served);

interface Attempt<Value> {
  reply: ModelReply<Value>;
  /** The pool model that answered, when the free pool did. */
  poolTarget?: string;
}

async function attempt<Input, Value>(
  spec: PromptSpec<Input, Value>,
  input: Input,
  asker: Asker,
  rendered: RenderedPrompt,
  creds: ResolvedAiCredentials,
  extra: { deadlineMs?: number; poolAfter?: string },
): Promise<Attempt<Value>> {
  const startedAt = Date.now();
  // One Langfuse trace per attempt: every provider asked lands in it, then the check's verdict.
  const traceId = randomUUID();
  const answer = await withTraceLabels({ component: spec.feature, traceId, promptVersion: spec.promptVersion }, () =>
    answerWith(creds, asker.identity, {
      system: rendered.system,
      prompt: rendered.prompt,
      maxTokens: spec.maxTokens,
      budgetTokens: spec.budgetTokens,
      ...(spec.temperature != null ? { temperature: spec.temperature } : {}),
      ...(extra.deadlineMs != null ? { deadlineMs: extra.deadlineMs } : {}),
      ...(extra.poolAfter != null ? { poolAfter: extra.poolAfter } : {}),
    }),
  );
  const latencyMs = Date.now() - startedAt;
  const served: Served = { via: answer.via, provider: answer.provider, model: answer.model };
  const row = {
    userId: asker.identity,
    agentName: spec.agent ?? spec.feature,
    feature: spec.feature,
    promptVersion: spec.promptVersion,
    provider: answer.provider,
    model: answer.model,
    inputHash: hashInput(asker.hashOf ?? input),
    toolsUsed: spec.tools ?? [],
    latencyMs,
  };

  if (!answer.ok) {
    const empty = answer.reason === 'empty_response';
    await recordAiRun({
      ...row,
      outputHash: null,
      injectionFlags: [],
      validationErrors: empty ? ['empty_response'] : [],
      citationCount: 0,
      status: empty ? 'validation_failed' : 'error',
      refusalReason: empty ? 'empty_response' : `provider:${answer.reason}`,
    });
    return { reply: { ok: false, failed: 'model', reason: answer.reason, ...served } };
  }

  const poolTarget = answer.poolTarget;
  const checked = spec.check(answer.text, input, rendered);
  scoreTrace(traceId, { guard_pass: checked.status === 'ok' });
  await recordAiRun({
    ...row,
    outputHash: hashInput(checked.audited),
    injectionFlags: checked.flags ?? [],
    validationErrors: checked.status === 'ok' ? [] : (checked.errors ?? []),
    citationCount: checked.citations ?? 0,
    status: checked.status,
    refusalReason: checked.status === 'ok' ? null : checked.reason,
    inputTokens: (answer.usage as TokenUsage | null)?.inputTokens ?? null,
    outputTokens: (answer.usage as TokenUsage | null)?.outputTokens ?? null,
    costUsd: answer.costUsd,
  });
  if (checked.status === 'ok') return { reply: { ok: true, value: checked.value, ...served }, poolTarget };
  count(spec.feature, served, 'guard_cut');
  return {
    reply: { ok: false, failed: 'check', reason: checked.reason ?? checked.status, ...(checked.value !== undefined ? { value: checked.value } : {}), ...served },
    poolTarget,
  };
}

/** The call telemetry's count of what happened to an answer (src/lib/ai/usage.ts). Not waited for. */
function count(component: string, served: Served, outcome: ChainOutcome): void {
  void countAiOutcome(component, served.provider, served.via === 'user' ? OWN_KEY_MODEL : served.model, outcome);
}

/** No model's answer can be shown: the route answers with the figures or an honest state. */
function settled<Value>(component: string, reply: ModelReply<Value>): ModelReply<Value> {
  if (!reply.ok) count(component, reply, 'fell_figures');
  return reply;
}

export async function askModel<Input, Value>(spec: PromptSpec<Input, Value>, input: NoInfer<Input>, asker: Asker): Promise<ModelReply<Value>> {
  const rendered = spec.render(input);
  const startedAt = Date.now();
  const first = await attempt(spec, input, asker, rendered, asker.creds, asker.deadlineMs != null ? { deadlineMs: asker.deadlineMs } : {});
  const failedOnPool = !first.reply.ok && first.reply.failed === 'check' && first.reply.via === 'free_pool';
  if (!asker.retryNextPoolModel || !failedOnPool || !first.poolTarget || !poolHasTargetAfter(first.poolTarget)) return settled(spec.feature, first.reply);

  const left = (asker.deadlineMs ?? DEFAULT_ASK_MS) - (Date.now() - startedAt);
  if (left < MIN_RETRY_MS) return settled(spec.feature, first.reply);
  // Pool only: whatever the first credentials were (an open-first house fallback, a house key that
  // handed over), the retry carries no key Lyra pays for.
  const poolOnly: ResolvedAiCredentials = { provider: asker.creds.provider, apiKey: '', model: undefined, source: 'free_pool' };
  const second = await attempt(spec, input, asker, rendered, poolOnly, { deadlineMs: left, poolAfter: first.poolTarget });
  // A retry that also fails leaves the first refusal as the answer: the route's honest state.
  if (second.reply.ok) {
    count(spec.feature, second.reply, 'fell_next');
    return second.reply;
  }
  return settled(spec.feature, first.reply);
}
