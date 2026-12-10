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
  return plainActionText(text.replace(/(["'`“‘]?)\b([a-z]+(?:_[a-z]+)+)\b(["'`”’]?)/g, (_m, _open, label: string) => ACTION_WORDS[label] ?? plainStatus(label)));
}

/**
 * The scan's action states (src/types/scanner.ts ActionState) are machine names too, and a model often
 * writes them hyphenated ("buy-review"). Only these exact names are rewritten, so a code or file name
 * that merely contains a hyphen or an underscore is never touched.
 */
const ACTION_WORDS: Record<string, string> = {
  buy_review: 'add review',
  watch: 'watch',
  hold: 'hold',
  do_not_add: 'do not add',
  trim_review: 'trim review',
  sell_review: 'sell review',
};

const ACTION_HYPHENATED = /(?<![\w./-])(buy|do-not|trim|sell)-(review|add)(?![\w/-]|\.\w)/gi;

/** "buy-review" and friends as plain words; leaves other hyphenated text alone. */
export function plainActionText(text: string): string {
  return text.replace(ACTION_HYPHENATED, (match) => ACTION_WORDS[match.toLowerCase().replace(/-/g, '_')] ?? match);
}
