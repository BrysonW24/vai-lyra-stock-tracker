/**
 * No internal label may reach a reader. The scan's statuses are machine names (watchlist_setup,
 * strong_setup, ...); the model is given the plain words, and anything that still leaks into an answer
 * or a chip is rewritten here before it is shown.
 */
const PLAIN: Record<string, string> = {
  strong_setup: 'strong setup',
  watchlist_setup: 'watchlist setup',
  no_signal: 'no signal',
  weakening: 'weakening',
  invalidated: 'invalidated',
  overextended: 'overextended',
};

/** The plain words for a scan status, for the grounding the model reads. */
export function plainStatus(status: string): string {
  return PLAIN[status] ?? status.replace(/_/g, ' ');
}

/** Rewrite any snake_case machine label in text as plain words, dropping the quotes it was wrapped in. */
export function plainSignalText(text: string): string {
  return text.replace(/(["'`“‘]?)\b([a-z]+(?:_[a-z]+)+)\b(["'`”’]?)/g, (_m, _open, label: string) => plainStatus(label));
}
