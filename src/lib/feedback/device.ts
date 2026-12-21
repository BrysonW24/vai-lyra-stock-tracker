/**
 * This browser's copy of "Your feedback": for Solo and for anyone not signed in, and for an account until
 * migration 123 is applied. Only what the public issue already shows is kept. The device clear removes it
 * with the rest of the `lyra.` keys.
 */
import { RAISED_LIMIT, asRaised, joinRaised, type RaisedIssue } from './raised';

export const RAISED_KEY = 'lyra.feedback.issues';

/** Fired when an issue goes up, so "Your feedback" under the sheet can show it and Home's card can go. */
export const FEEDBACK_POSTED_EVENT = 'lyra:feedback-posted';

export function deviceRaised(): RaisedIssue[] {
  if (typeof window === 'undefined') return [];
  try {
    const kept = JSON.parse(window.localStorage.getItem(RAISED_KEY) ?? '[]') as unknown;
    return Array.isArray(kept) ? kept.map(asRaised).filter((issue): issue is RaisedIssue => issue !== null) : [];
  } catch {
    return [];
  }
}

/** Home's "Lyra is in beta" card, put away: the reader closed it or has sent something. */
export const CARD_DONE_KEY = 'lyra.feedback.cardDone';

export function feedbackCardDone(): boolean {
  try {
    return window.localStorage.getItem(CARD_DONE_KEY) === 'true' || deviceRaised().length > 0;
  } catch {
    return false;
  }
}

export function putFeedbackCardAway(): void {
  try {
    window.localStorage.setItem(CARD_DONE_KEY, 'true');
  } catch {
    // The card goes for this visit.
  }
}

/** Take one issue off this device's list. False when the browser would not store the change, so it is still there. */
export function takeOffDevice(url: string): boolean {
  const kept = deviceRaised();
  const left = kept.filter((issue) => issue.url !== url);
  if (left.length === kept.length) return true;
  try {
    if (left.length) window.localStorage.setItem(RAISED_KEY, JSON.stringify(left));
    else window.localStorage.removeItem(RAISED_KEY);
  } catch {
    return false;
  }
  // They have sent something, so Home's card does not come back with an empty list.
  putFeedbackCardAway();
  return true;
}

/** Never throws: the issue is already on GitHub, so a full or blocked browser must not read as a failed post. */
export function keepOnDevice(issue: RaisedIssue): void {
  try {
    window.localStorage.setItem(RAISED_KEY, JSON.stringify(joinRaised([issue], deviceRaised()).slice(0, RAISED_LIMIT)));
  } catch {
    // The reader still has the number and the link on screen.
  }
}
