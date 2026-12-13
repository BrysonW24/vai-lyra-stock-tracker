/**
 * The one trace shape, as pure functions: what a traced model call looks like when it reaches
 * Langfuse. workers/stock_scanner/langfuse_trace.py builds the same attributes and score bodies from
 * the same inputs, and contracts/langfuse/trace-shape.json is the oracle both test suites check.
 *
 * A traced call is one OpenTelemetry span of Langfuse type `generation` (the trace's root), plus up to
 * four scores: accuracy, faithfulness and zest from 0 to 1, and guard_pass as a boolean. On the Hobby
 * plan that is 2 units (trace + observation) and 1 more per score.
 */
import { createHash } from 'node:crypto';
import { formatNumber, scrubMetadata, scrubText, type MetadataValue } from './scrub';

export const OUTCOMES = ['ok', 'fallback', 'refused', 'blocked', 'error'] as const;
export type TraceOutcome = (typeof OUTCOMES)[number];

export const NUMERIC_SCORES = ['accuracy', 'faithfulness', 'zest'] as const;
export const SCORE_NAMES = [...NUMERIC_SCORES, 'guard_pass'] as const;
export type ScoreName = (typeof SCORE_NAMES)[number];
export type Scores = Partial<Record<ScoreName, number | boolean>>;

/** A numeric score under this counts as a failure for the budget guard's failures-only mode. */
export const PASS_MARK = 0.5;
/** A generation is a trace and an observation. */
export const GENERATION_UNITS = 2;

export interface GenerationInput {
  /** Trace name, `<component>.<step>`: chat.answer, daily_read.write. */
  name: string;
  /** The product surface: chat, explain_signal, daily_read, judge. */
  component: string;
  provider: string;
  model: string;
  latencyMs: number;
  /** Provider-reported tokens; null when the provider did not say. Never estimated. */
  inputTokens?: number | null;
  outputTokens?: number | null;
  outcome: TraceOutcome;
  /** A coarse failure code (rate_limit, empty, failed_check), never provider text. */
  reason?: string | null;
  sessionId?: string | null;
  promptVersion?: string | null;
  costUsd?: number | null;
  tags?: string[] | null;
  metadata?: Record<string, MetadataValue> | null;
  scores?: Scores | null;
}

export interface ShapeContext {
  environment: string;
  release: string;
}

export type AttributeValue = string | string[];

export interface ScoreBody {
  name: ScoreName;
  value: number;
  dataType: 'NUMERIC' | 'BOOLEAN';
  comment?: string;
}

const LABEL_MAX = 100;
const TAG_MAX = 10;
const ENVIRONMENT = /^[a-z0-9_-]{1,40}$/;

const label = (value: unknown, fallback = 'unknown'): string => {
  const text = typeof value === 'string' ? scrubText(value.trim(), LABEL_MAX) : '';
  return text || fallback;
};

const wholeCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;

/** Langfuse's environment rule: lowercase, short, and never starting with "langfuse". */
export function safeEnvironment(value: string | null | undefined): string {
  const env = (value ?? '').trim().toLowerCase();
  return ENVIRONMENT.test(env) && !env.startsWith('langfuse') ? env : 'default';
}

export function isOutcome(value: unknown): value is TraceOutcome {
  return typeof value === 'string' && (OUTCOMES as readonly string[]).includes(value);
}

/**
 * Any id becomes a 32-hex OpenTelemetry trace id: a uuid loses its dashes (so an ai_runs row id is
 * its own trace id), 32 hex is kept, anything else is hashed. Same answer in both languages.
 */
export function normalizeTraceId(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const compact = value.trim().toLowerCase().replace(/-/g, '');
  if (/^[0-9a-f]{32}$/.test(compact) && !/^0+$/.test(compact)) return compact;
  return createHash('sha256').update(value.trim(), 'utf8').digest('hex').slice(0, 32);
}

/** A session id is hashed before it leaves: traces still group, the raw id never travels. */
export function hashSession(value: string): string {
  return `sess-${createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 16)}`;
}

/** The valid scores, in a fixed order; anything out of range or of the wrong type is dropped. */
export function scoreBodies(scores: Scores | null | undefined, comment?: string | null): ScoreBody[] {
  const out: ScoreBody[] = [];
  if (!scores || typeof scores !== 'object') return out;
  const note = typeof comment === 'string' && comment.trim() ? scrubText(comment.trim(), 500) : null;
  for (const name of SCORE_NAMES) {
    const value = scores[name];
    let body: ScoreBody | null = null;
    if (name === 'guard_pass') {
      if (typeof value === 'boolean') body = { name, value: value ? 1 : 0, dataType: 'BOOLEAN' };
    } else if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) {
      body = { name, value, dataType: 'NUMERIC' };
    }
    if (body) out.push(note ? { ...body, comment: note } : body);
  }
  return out;
}

/** A score that says the answer was not good enough: the guard refused it, or it scored under the pass mark. */
export function scoresFail(bodies: ScoreBody[]): boolean {
  return bodies.some((s) => (s.dataType === 'BOOLEAN' ? s.value === 0 : s.value < PASS_MARK));
}

/** Not a clean answer: the budget guard still sends these once it is past the soft limit. */
export function isFailure(outcome: TraceOutcome, bodies: ScoreBody[]): boolean {
  return outcome !== 'ok' || scoresFail(bodies);
}

const level = (outcome: TraceOutcome): string =>
  outcome === 'error' ? 'ERROR' : outcome === 'ok' ? 'DEFAULT' : 'WARNING';

/**
 * The span attributes for one generation, keyed by the Langfuse OpenTelemetry attribute names
 * (https://langfuse.com/integrations/native/opentelemetry#property-mapping). Trace-wide filters
 * (component, outcome) are copied onto the trace metadata as v4 asks.
 *
 * Metadata only: there is no input or output attribute, so no prompt, answer or reader text can
 * leave, whatever fields a caller passes.
 */
export function spanAttributes(input: GenerationInput, ctx: ShapeContext): Record<string, AttributeValue> {
  const name = label(input.name);
  const component = label(input.component);
  const provider = label(input.provider);
  const outcome: TraceOutcome = isOutcome(input.outcome) ? input.outcome : 'error';
  const latency = Math.max(0, Math.round(Number.isFinite(input.latencyMs) ? input.latencyMs : 0));

  const callerTags = (Array.isArray(input.tags) ? input.tags : [])
    .filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
    .slice(0, TAG_MAX)
    .map((tag) => scrubText(tag.trim(), 50));
  const tags = [...new Set([`component:${component}`, `provider:${provider}`, `outcome:${outcome}`, ...callerTags])].sort();

  const attrs: Record<string, AttributeValue> = {
    'langfuse.observation.type': 'generation',
    'langfuse.trace.name': name,
    'langfuse.trace.tags': tags,
    'langfuse.environment': safeEnvironment(ctx.environment),
    'langfuse.release': label(ctx.release),
    'langfuse.observation.model.name': label(input.model),
    'langfuse.observation.level': level(outcome),
    'langfuse.observation.metadata.component': component,
    'langfuse.observation.metadata.provider': provider,
    'langfuse.observation.metadata.outcome': outcome,
    'langfuse.observation.metadata.latency_ms': String(latency),
    'langfuse.trace.metadata.component': component,
    'langfuse.trace.metadata.outcome': outcome,
  };

  const inTokens = wholeCount(input.inputTokens);
  const outTokens = wholeCount(input.outputTokens);
  if (inTokens !== null || outTokens !== null) {
    const usage: string[] = [];
    if (inTokens !== null) usage.push(`"input":${inTokens}`);
    if (outTokens !== null) usage.push(`"output":${outTokens}`);
    attrs['langfuse.observation.usage_details'] = `{${usage.join(',')}}`;
  }
  if (typeof input.costUsd === 'number' && Number.isFinite(input.costUsd) && input.costUsd >= 0) {
    attrs['langfuse.observation.cost_details'] = `{"total":${formatNumber(input.costUsd)}}`;
  }
  if (typeof input.reason === 'string' && input.reason.trim()) {
    attrs['langfuse.observation.status_message'] = scrubText(input.reason.trim(), 200);
  }
  if (typeof input.promptVersion === 'string' && input.promptVersion.trim()) {
    const version = scrubText(input.promptVersion.trim(), LABEL_MAX);
    attrs['langfuse.version'] = version;
    attrs['langfuse.observation.metadata.prompt_version'] = version;
  }
  if (typeof input.sessionId === 'string' && input.sessionId.trim()) {
    attrs['langfuse.session.id'] = hashSession(input.sessionId.trim());
  }
  for (const [key, value] of Object.entries(scrubMetadata(input.metadata))) {
    const target = `langfuse.observation.metadata.${key}`;
    if (!(target in attrs)) attrs[target] = value;
  }
  return attrs;
}

