/**
 * The small companies on the Small Caps page (content/theme-companies.jsonl, small and micro), and where they are kept
 * out. A share this small is easy to push up or down and can be hard to sell, so Lyra never puts one in front of a
 * reader who did not ask for it: a message names one only when that reader holds or watches it. Their setups are also
 * kept out of the Track Record's main figures, which are about large companies. workers/stock_scanner/small_names.py
 * reads the same list for the Python messages.
 *
 * The market test (src/lib/score-test.ts) does not read this: its comparison group is its own rule.
 */
import { countedOnce, type ScoreTestRow } from '@/lib/score-test';
import { getSmallCapCompanies } from '@/lib/world-radar';

const SMALL = new Set(getSmallCapCompanies().map((company) => company.symbol.toUpperCase()));

export const isSmallName = (symbol: string | null | undefined): boolean => SMALL.has(String(symbol ?? '').trim().toUpperCase());

/**
 * The setups the main figures count, each stock once a stretch and no small company. The Track Record's groups and the
 * past results quoted in the drawer, Plan a trade and Ask all read this, so they can never show different counts. The
 * stretches start where the market test's do, so the small companies are taken out after the count, not before.
 */
export function mainSetups<T extends ScoreTestRow>(rows: readonly T[]): { live: T[]; setups: T[] } {
  const { live, setups } = countedOnce(rows);
  const main = (row: T) => !isSmallName(row.symbol);
  return { live: live.filter(main), setups: setups.filter(main) };
}

/** Whether a message may name this company to someone who holds or watches `own`. */
export function mayName(own: Iterable<string>): (symbol: string) => boolean {
  const theirs = new Set([...own].map((symbol) => symbol.trim().toUpperCase()));
  return (symbol) => !isSmallName(symbol) || theirs.has(symbol.trim().toUpperCase());
}
