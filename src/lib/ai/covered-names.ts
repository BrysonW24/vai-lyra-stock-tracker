/**
 * Which companies the scan covers, as Ask is told it.
 *
 * Up to LISTED_AT_MOST names the whole list goes in, so "is NVDA covered?" is answered from it. Past that the list would
 * grow the prompt with every name added, so code looks the question's names up instead and gives those, with everything
 * the reader holds or watches. The list used to be cut at 200 with the words "a name missing from it is not covered",
 * which was false for every name after the cut: a shortened list never says that.
 */
import { askedNames } from '@/lib/ai/asked-names';
import type { DashboardData } from '@/types/scanner';

/** The longest list Ask is sent whole. */
const LISTED_AT_MOST = 200;

interface Named { symbol: string; companyName: string }

/** Every one of these names the question has in it. askedNames gives a few at a time, so it is asked until it finds no more. */
function namesIn(names: Named[], typed: string): string[] {
  const found: string[] = [];
  for (let rest = names; ; ) {
    const next = new Set(askedNames(rest, typed, null));
    if (next.size === 0) return found;
    found.push(...next);
    rest = rest.filter((row) => !next.has(row.symbol));
  }
}

export function coveredNameLines(
  data: Pick<DashboardData, 'mode' | 'signals' | 'tickers' | 'portfolio' | 'watchlist'>,
  /** `closed`: the names Solo's last close covers. `device`: a no-account reader's own names. `typed`: what the reader asked. */
  { closed = [], device = [], asked = [], typed = '' }: { closed?: string[]; device?: string[]; asked?: string[]; typed?: string } = {},
): string[] {
  const scanned = new Set([...data.signals.map((row) => row.symbol), ...closed]);
  // A name switched off, or saved by hand and skipped by the scan, is on file but not covered.
  const called = new Map<string, string>([
    ...closed.map((symbol) => [symbol, ''] as const),
    ...(data.tickers ?? []).filter((row) => row.isActive !== false && row.scanEnabled !== false).map((row) => [row.symbol, row.companyName] as const),
    ...data.signals.map((row) => [row.symbol, row.companyName] as const),
  ]);
  const said = typed ? namesIn([...called].map(([symbol, companyName]) => ({ symbol, companyName })), typed) : [];
  const lines: string[] = [];

  if (scanned.size > LISTED_AT_MOST) {
    // The sample book is never called the reader's.
    const own = data.mode === 'supabase' ? [...data.portfolio, ...data.watchlist].map((row) => row.symbol) : [];
    const given = [...new Set([...asked, ...said, ...own, ...device])].filter((symbol) => scanned.has(symbol)).sort();
    lines.push(
      [
        `SCANNED SYMBOLS (${scanned.size} in all, too many to list here).`,
        ...(given.length ? [`Looked up for this question, with the reader's own names, and on the scan: ${given.join(', ')}.`] : []),
        'Any other name given a score here IS on the scan too.',
        'This is not the whole list: never say a name is not covered because it is missing here.',
        'Say you did not find it under the name they used, and that its ticker may find it.',
      ].join(' '),
    );
  } else if (scanned.size > 0) {
    lines.push(
      [`SCANNED SYMBOLS (${scanned.size}): ${[...scanned].sort().join(', ')}.`, 'A name on this list IS on the scan; only a name missing from it is not covered.'].join(' '),
    );
  }

  const unscored = said.filter((symbol) => !scanned.has(symbol)).sort();
  if (unscored.length > 0) {
    lines.push(
      [
        `ALSO COVERED, WITH NO SCORE TO HAND: ${unscored.join(', ')}.`,
        'Lyra covers each of these: say it has no score to show for it just now, never that it is not covered.',
      ].join(' '),
    );
  }
  return lines;
}
