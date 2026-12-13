/**
 * Stable, non-secret AI failure codes shared by the server route and chat UI.
 * Provider response bodies are never returned to the browser or written to logs.
 */
export type AiFailureReason =
  | 'invalid_key'
  | 'invalid_model'
  | 'provider_rate_limited'
  | 'provider_unavailable'
  | 'empty_response'
  // no_key: creds resolved to source:'none' (no house key for this caller / no BYOK). budget: the hosted-key day
  // ceiling was hit. Both are returned by the AI routes and want their own 'add your key' / 'come
  // back tomorrow' copy rather than the generic 'error' fallback (2026-07-27 audit V5 fix).
  | 'no_key'
  | 'budget'
  // The free pool of open models (src/lib/ai/free-pool.ts). free_pool_exhausted: every provider in
  // it is out of its free allowance or busy right now. free_limit: THIS caller has used their own
  // share for the minute or the day.
  | 'free_pool_exhausted'
  | 'free_limit'
  // failed_check: a model answered, but its answer did not pass the check for that call (the strict
  // schema, or the prose guard), so it is not shown. The reason in detail stays in the usage row.
  | 'failed_check'
  | 'error';

const AI_FAILURE_REASONS = new Set<AiFailureReason>([
  'invalid_key',
  'invalid_model',
  'provider_rate_limited',
  'provider_unavailable',
  'empty_response',
  'no_key',
  'budget',
  'free_pool_exhausted',
  'free_limit',
  'failed_check',
  'error',
]);

export function classifyAiFailure(error: unknown): AiFailureReason {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (/\b(401|403)\b|authentication failed|invalid api key|unauthori[sz]ed/.test(message)) return 'invalid_key';
  if (/\b404\b|model not found|unknown model|invalid model/.test(message)) return 'invalid_model';
  if (/\b429\b|rate.?limit|quota exceeded/.test(message)) return 'provider_rate_limited';
  if (
    /timeout|timed out|circuit open|backpressure|fetch failed|network|econn|enotfound|socket|\b5\d\d\b/.test(
      message,
    )
  ) {
    return 'provider_unavailable';
  }
  return 'error';
}

export function normaliseAiFailureReason(reason: unknown): AiFailureReason {
  return typeof reason === 'string' && AI_FAILURE_REASONS.has(reason as AiFailureReason)
    ? (reason as AiFailureReason)
    : 'error';
}

export function aiFailureMessage(reason: AiFailureReason): string {
  switch (reason) {
    case 'invalid_key':
      return 'That key was rejected. Check or replace it in AI settings, then try again.';
    case 'invalid_model':
      return 'That model is unavailable. Clear the custom model in AI settings or choose a current model.';
    case 'provider_rate_limited':
      return 'Your model provider is rate-limiting requests. Wait a moment, then try again.';
    case 'provider_unavailable':
      return 'The model provider is temporarily unavailable. Your local data is safe; try again shortly.';
    case 'empty_response':
      return 'The model returned an empty response. Try once more or choose another model.';
    case 'no_key':
      return 'AI is not connected here yet. Add your own model key in AI settings to turn it on.';
    case 'free_pool_exhausted':
      return "Lyra's free answers are busy or used up for the moment. Try again in a few minutes - the daily allowance resets at 11am Sydney time (10am in winter). Your own model key in AI settings has no such limit.";
    case 'free_limit':
      return "You have used your free answers for now. A few more open up each minute, and the day's allowance resets at 11am Sydney time (10am in winter). Add your own model key in AI settings for more.";
    case 'budget':
      return "The shared AI allowance for today is used up. Add your own model key in AI settings for unlimited use, or try again tomorrow.";
    case 'failed_check':
      return "The model's answer did not pass Lyra's checks, so it is not shown. Try again in a moment.";
    default:
      return 'That did not go through. Try again; if it repeats, check your AI settings.';
  }
}
