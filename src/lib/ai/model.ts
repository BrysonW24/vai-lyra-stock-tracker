/**
 * The one door: the only way the app asks a model for anything.
 *
 * A call is a PromptSpec - a versioned prompt id, a usage feature, a label for every input saying
 * whose words it is, a pure `render` that builds the prompt from those inputs, and a `check` that
 * turns the model's text into the answer the caller may show, or refuses it. askModel() renders,
 * asks whoever the credentials say pays (answerWith: own key, hosted key, free pool), runs the
 * check and writes exactly one usage row. A caller cannot get at an answer that skipped its check,
 * and the offline eval sets (lyra-evals/) score the same render and check the app runs.
 */
import { answerWith, type AnswerVia } from '@/lib/ai/answer';
import { recordAiRun, hashInput, type AiRunStatus } from '@/lib/ai/audit';
import type { ResolvedAiCredentials } from '@/lib/ai/credentials';
import type { TokenUsage } from '@/lib/ai/cost';
import type { AiFailureReason } from '@/lib/ai/failures';
import type { AiProvider } from '@/lib/ai/gateway';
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
}

interface Served {
  via: AnswerVia;
  provider: AiProvider;
  model: string;
}

export type ModelReply<Value> =
  | ({ ok: true; value: Value } & Served)
  | ({ ok: false; failed: 'model'; reason: AiFailureReason } & Served)
  | ({ ok: false; failed: 'check'; reason: string; value?: Value } & Served);

export async function askModel<Input, Value>(spec: PromptSpec<Input, Value>, input: NoInfer<Input>, asker: Asker): Promise<ModelReply<Value>> {
  const rendered = spec.render(input);
  const startedAt = Date.now();
  const answer = await answerWith(asker.creds, asker.identity, {
    system: rendered.system,
    prompt: rendered.prompt,
    maxTokens: spec.maxTokens,
    budgetTokens: spec.budgetTokens,
    ...(spec.temperature != null ? { temperature: spec.temperature } : {}),
    ...(asker.deadlineMs != null ? { deadlineMs: asker.deadlineMs } : {}),
  });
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
    return { ok: false, failed: 'model', reason: answer.reason, ...served };
  }

  const checked = spec.check(answer.text, input, rendered);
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
  if (checked.status === 'ok') return { ok: true, value: checked.value, ...served };
  return { ok: false, failed: 'check', reason: checked.reason ?? checked.status, ...(checked.value !== undefined ? { value: checked.value } : {}), ...served };
}
