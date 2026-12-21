/**
 * This browser's copy of "Your feedback": for Solo and for anyone not signed in, and for an account until
 * migration 123 is applied. Only what the public issue already shows is kept. The device clear removes it
 * with the rest of the `lyra.` keys.
 */
import { RAISED_LIMIT, asRaised, joinRaised, type RaisedIssue } from './raised';

export const RAISED_KEY = 'lyra.feedback.issues';

export function deviceRaised(): RaisedIssue[] {
  if (typeof window === 'undefined') return [];
  try {
    const kept = JSON.parse(window.localStorage.getItem(RAISED_KEY) ?? '[]') as unknown;
    return Array.isArray(kept) ? kept.map(asRaised).filter((issue): issue is RaisedIssue => issue !== null) : [];
  } catch {
    return [];
  }
}

/** Never throws: the issue is already on GitHub, so a full or blocked browser must not read as a failed post. */
export function keepOnDevice(issue: RaisedIssue): void {
  try {
    window.localStorage.setItem(RAISED_KEY, JSON.stringify(joinRaised([issue], deviceRaised()).slice(0, RAISED_LIMIT)));
  } catch {
    // The reader still has the number and the link on screen.
  }
}
