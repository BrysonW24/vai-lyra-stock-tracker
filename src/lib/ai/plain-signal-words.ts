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
  // The action states (src/types/scanner.ts), neutral research wording.
  buy_review: 'add review',
  trim_review: 'trim review',
  sell_review: 'exit review',
  do_not_add: 'no adding',
};

/** The plain words for a scan status, for the grounding the model reads. */
export function plainStatus(status: string): string {
  return PLAIN[status] ?? status.replace(/_/g, ' ');
}

const KNOWN = Object.keys(PLAIN).filter((k) => k.includes('_'));
const KNOWN_HYPHEN = new RegExp(`(["'\`“‘]?)(?<![\\w/.-])(${KNOWN.map((k) => k.replace(/_/g, '-')).join('|')})(?![\\w/-]|\\.\\w)(["'\`”’]?)`, 'g');
/** A snake_case word that is not part of a path, a file name or a call: only those are rewritten. */
const SNAKE = /(["'“‘]?)(?<![\w/.\\-])([a-z]+(?:_[a-z]+)+)(?![\w/\\(-]|\.[a-z])(["'”’]?)/g;

/**
 * Rewrite a leaked machine label as plain words, dropping the quotes it was wrapped in. The known
 * labels are rewritten in either spelling ("buy_review" or "buy-review"). Any other snake_case word is
 * rewritten too, except a code span, a path, a file name or a function call: those are left as written.
 */
export function plainSignalText(text: string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part, i) => {
      if (i % 2 === 1) return part; // inside backticks: code, left alone
      return part
        .replace(KNOWN_HYPHEN, (_m, _o, label: string) => plainStatus(label.replace(/-/g, '_')))
        .replace(SNAKE, (_m, _o, label: string) => plainStatus(label));
    })
    .join('');
}
