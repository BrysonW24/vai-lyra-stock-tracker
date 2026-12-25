/** Posting feedback, shared by the sheet and Ask: one request, one reading of the answer, one set of words. */
import { FEEDBACK_POSTED_EVENT, keepOnDevice, putFeedbackCardAway } from '@/lib/feedback/device';
import type { FeedbackType, FiledIssue, SentFrom } from '@/lib/feedback/issue';
import type { RaisedIssue } from '@/lib/feedback/raised';

export type FeedbackAnswer = {
  ok?: boolean;
  filed?: boolean;
  issue?: FiledIssue | null;
  keep?: RaisedIssue | null;
  unsure?: boolean;
  limit?: 'minute' | 'day' | 'everyone';
};

/** Why it did not go up. The words are kept. */
export type Trouble = { why: 'refused' | 'unsure' | 'limit' | 'failed' | 'unchecked'; headline: string; lines: string[] };

/** Said beside every public post before it goes up. */
export const PUBLIC_LINES = ['Public on GitHub, and it stays there.', 'Lyra does not add your name.'] as const;

const KEPT = 'Your words are still here.';
const UNSURE: Trouble = { why: 'unsure', headline: 'GitHub did not answer.', lines: ['Lyra cannot tell whether it was posted.', KEPT] };
/** The reader's own tickers could not be read, so one may still be in the words: nothing is sent. */
export function notChecked(signedOut = false): Trouble {
  return signedOut
    ? { why: 'unchecked', headline: 'Lyra could not find your sign-in.', lines: ['Nothing was posted.', 'Sign in again, then press Try again.'] }
    : { why: 'unchecked', headline: 'Lyra could not check for tickers you hold or watch.', lines: ['Nothing was posted.', 'Please try again.'] };
}

export function troubleFrom(answer: FeedbackAnswer, publicly: boolean): Trouble {
  if (answer.limit) {
    const headline = { minute: 'That is five in a minute.', day: 'That is 20 today.', everyone: 'Lyra has posted as many as it can today.' }[answer.limit];
    return { why: 'limit', headline, lines: [KEPT, `${publicly ? 'Post' : 'Send'} it ${answer.limit === 'minute' ? 'in a minute' : 'tomorrow'}.`] };
  }
  if (publicly && answer.unsure) return UNSURE;
  if (publicly && answer.issue === null) return { why: 'refused', headline: 'GitHub did not take it.', lines: ['Nothing was posted.', KEPT] };
  if (answer.ok) return { why: 'failed', headline: 'It was not filed on our board.', lines: [KEPT, 'Please try again.'] };
  return { why: 'failed', headline: 'Something went wrong.', lines: [KEPT, 'Please try again.'] };
}

/** A little over the 30 seconds the route itself may take, so its own answer always comes first. */
const POST_MS = 35_000;

/** `agreedPublic` only after the reader was shown the post and pressed the button that posts it. */
export async function postFeedback(body: { type: FeedbackType; message: string; email: string; agreedPublic?: boolean; from?: SentFrom }): Promise<FeedbackAnswer> {
  try {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(POST_MS),
    });
    return (await res.json()) as FeedbackAnswer;
  } catch {
    // The connection dropped or no answer came in time, so a public post may have gone up.
    return { unsure: true };
  }
}

/** Kept for Your feedback when no account has it, and Home's card is put away. */
export function afterPosting(answer: FeedbackAnswer): void {
  if (answer.keep) keepOnDevice(answer.keep);
  putFeedbackCardAway();
  window.dispatchEvent(new Event(FEEDBACK_POSTED_EVENT));
}
