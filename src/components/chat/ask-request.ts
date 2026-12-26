/**
 * What Ask does when a question cannot be sent, or no answer comes back: how long it waits, how much it sends, and
 * the words the reader gets. The words for a model's own failures stay in lib/ai/failures.
 */
import { aiFailureMessage, normaliseAiFailureReason, type AiFailureReason } from '@/lib/ai/failures';

/** The chat route may run for 60 seconds. A little longer than that, and no answer is coming. */
export const ASK_WAIT_MS = 65_000;
/** Who answers is a quick question. Without a limit, a lost connection leaves the sheet checking for ever. */
export const STATUS_WAIT_MS = 10_000;
/** The route refuses a request over 32,768 bytes. This keeps clear of it. */
export const MOST_BYTES = 32_000;

export type AskFailure = AiFailureReason | 'offline' | 'too_slow' | 'too_long' | 'too_fast';

/** Why the route said no, in the reasons the sheet has words for. */
export function refusedReason(reason: unknown): AskFailure {
  if (reason === 'payload_too_large') return 'too_long';
  if (reason === 'rate_limited') return 'too_fast';
  return normaliseAiFailureReason(reason);
}

/** Why nothing came back. */
export function lostReason(error: unknown): AskFailure {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError' ? 'too_slow' : 'provider_unavailable';
}

/** Only what the reader can act on. Nothing for a failure that is Lyra's own. */
export function failureLines(reason: AskFailure | null): string[] {
  switch (reason) {
    case null:
    case 'error':
    case 'provider_unavailable':
      return [];
    case 'offline':
      return ['This device is offline.', 'Try again once it is connected.'];
    case 'too_slow':
      return ['The answer took too long to arrive.'];
    case 'too_long':
      return ['Your question is too long to send.', 'Make it shorter, then send it again.'];
    case 'too_fast':
      return ['That was a lot of questions in a short time.', 'Wait a minute, then try again.'];
    default:
      return [aiFailureMessage(reason)];
  }
}

/**
 * The request's text, with the oldest turns left out when the whole conversation is too big to send. The answer is
 * written from the newest few turns, so a long chat goes on working. What is kept starts at a question, never at an
 * answer whose question has gone. Null when the newest question is too big by itself.
 */
export function askBody<T extends { role: string }>(turns: readonly T[], write: (kept: T[]) => string): string | null {
  let kept = [...turns];
  for (;;) {
    const body = write(kept);
    if (new TextEncoder().encode(body).length <= MOST_BYTES) return body;
    if (kept.length <= 1) return null;
    const next = kept.findIndex((turn, i) => i > 0 && turn.role === 'user');
    kept = kept.slice(next > 0 ? next : -1);
  }
}
