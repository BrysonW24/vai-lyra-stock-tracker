/**
 * Where traces go and how: configuration from the environment, and two bounded POSTs.
 *
 * Generations go to the OTLP/HTTP JSON endpoint (`/api/public/otel/v1/traces`) with the v4
 * ingestion header, so they show up in real time. Scores go as `score-create` events to the batched
 * `/api/public/ingestion` endpoint: that one sits in Langfuse's Tracing rate bucket (1,000 a minute
 * on Hobby) instead of the General API bucket (30 a minute, shared with the MCP server), and the
 * official JS SDK sends scores the same way. Both authenticate with Basic auth over the project's
 * public and secret key.
 *
 * No Langfuse SDK on purpose: the app's Sentry already owns the global OpenTelemetry provider, and an
 * SDK span processor beside it could ship every HTTP span to Langfuse and spend the 50k-unit month.
 * Here only the spans this module builds ever leave.
 */

export type Env = Record<string, string | undefined>;

export interface LangfuseConfig {
  baseUrl: string;
  publicKey: string;
  secretKey: string;
}

export type InertReason = 'switched_off' | 'pull_request' | 'missing_keys' | 'insecure_url';

export type ConfigResult = { config: LangfuseConfig; reason: null } | { config: null; reason: InertReason };

const OFF = new Set(['0', 'false', 'off', 'no']);
const LOCAL_HOST = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/;

/**
 * Configured only when a host and both keys are set. The host is read from LANGFUSE_BASE_URL (the
 * name the Langfuse docs and our GitHub variable use) or LANGFUSE_HOST (the older SDK name). Off on
 * a pull request run, when LANGFUSE_TRACING is off, and for a plain-http host that is not this
 * machine (the keys would travel in the clear).
 */
export function readConfig(env: Env): ConfigResult {
  if (OFF.has((env.LANGFUSE_TRACING ?? '').trim().toLowerCase())) return { config: null, reason: 'switched_off' };
  const event = (env.GITHUB_EVENT_NAME ?? '').trim();
  if (event === 'pull_request' || event === 'pull_request_target') return { config: null, reason: 'pull_request' };
  const baseUrl = (env.LANGFUSE_BASE_URL?.trim() || env.LANGFUSE_HOST?.trim() || '').replace(/\/+$/, '');
  const publicKey = env.LANGFUSE_PUBLIC_KEY?.trim() ?? '';
  const secretKey = env.LANGFUSE_SECRET_KEY?.trim() ?? '';
  if (!baseUrl || !publicKey || !secretKey) return { config: null, reason: 'missing_keys' };
  if (!baseUrl.startsWith('https://') && !LOCAL_HOST.test(baseUrl)) return { config: null, reason: 'insecure_url' };
  return { config: { baseUrl, publicKey, secretKey }, reason: null };
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export const OTLP_PATH = '/api/public/otel/v1/traces';
export const INGESTION_PATH = '/api/public/ingestion';
export const SEND_TIMEOUT_MS = 2_500;

const authHeader = (config: LangfuseConfig): string => `Basic ${btoa(`${config.publicKey}:${config.secretKey}`)}`;

/**
 * POST one JSON body. Resolves true only when Langfuse accepted all of it; false on any network
 * error, timeout, non-2xx, or a partial rejection. Never rejects, and never reads an error body into
 * a log: a provider's error text can echo what was sent.
 */
export async function postJson(
  config: LangfuseConfig,
  path: string,
  body: unknown,
  fetchImpl: FetchLike,
  timeoutMs: number = SEND_TIMEOUT_MS,
): Promise<boolean> {
  try {
    const headers: Record<string, string> = {
      Authorization: authHeader(config),
      'Content-Type': 'application/json',
    };
    if (path === OTLP_PATH) headers['x-langfuse-ingestion-version'] = '4';
    const response = await fetchImpl(`${config.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return false;
    // The same deadline covers the body: a stalled read aborts and lands in the catch below.
    const text = await response.text();
    if (!text) return true;
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      const errors = (parsed as { errors?: unknown }).errors;
      if (Array.isArray(errors) && errors.length > 0) return false;
      const rejected = (parsed as { partialSuccess?: { rejectedSpans?: unknown } }).partialSuccess?.rejectedSpans;
      if (rejected !== undefined && Number(rejected) > 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** OTLP JSON for one finished span. Ids are hex, times are nanosecond strings, as OTLP/JSON wants. */
export function otlpBody(span: {
  traceId: string;
  spanId: string;
  name: string;
  startMs: number;
  endMs: number;
  attributes: Record<string, string | string[]>;
  error: boolean;
  service: string;
}): unknown {
  const attribute = ([key, value]: [string, string | string[]]) => ({
    key,
    value: Array.isArray(value)
      ? { arrayValue: { values: value.map((stringValue) => ({ stringValue })) } }
      : { stringValue: value },
  });
  return {
    resourceSpans: [
      {
        resource: { attributes: [{ key: 'service.name', value: { stringValue: span.service } }] },
        scopeSpans: [
          {
            scope: { name: 'lyra.langfuse', version: '1' },
            spans: [
              {
                traceId: span.traceId,
                spanId: span.spanId,
                name: span.name,
                kind: 1,
                startTimeUnixNano: `${Math.trunc(span.startMs)}000000`,
                endTimeUnixNano: `${Math.trunc(span.endMs)}000000`,
                attributes: Object.entries(span.attributes).map(attribute),
                status: { code: span.error ? 2 : 0 },
              },
            ],
          },
        ],
      },
    ],
  };
}

/** Score-create events for the batched ingestion endpoint. */
export function scoreBatch(
  scores: { id: string; traceId: string; observationId: string | null; name: string; value: number; dataType: string; comment?: string; environment: string }[],
  timestamp: string,
): unknown {
  return {
    batch: scores.map((score) => {
      const body: Record<string, unknown> = {
        id: score.id,
        traceId: score.traceId,
        name: score.name,
        value: score.value,
        dataType: score.dataType,
        environment: score.environment,
      };
      if (score.observationId) body.observationId = score.observationId;
      if (score.comment) body.comment = score.comment;
      return { id: `${score.id}-event-${timestamp}`, timestamp, type: 'score-create', body };
    }),
  };
}
