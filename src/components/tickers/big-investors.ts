import { oldestCountingPeriod, type Investor } from '@/lib/world-radar';

/**
 * What the big investors Lyra follows did with one company, from their own quarterly filings with SEC, for the stock
 * page's "Who is buying and selling" (mockups/ticker-v3.html, frame 3b). Pure.
 *
 * - Only a filing read from SEC and recent enough to count; a hand-typed list gives nothing.
 * - Only an investor that still held the company's own shares on the last day of the quarter.
 * - "Added" and "holds fewer shares" carry how many shares moved. A count that doubled or halved could be a share split, and one
 *   measured against a filing more than a quarter older is not this quarter's change: both say "held", with the total.
 * - So does a holding "bought" and "sold" in one filing: a share split backwards, or a move of the company's home, gives
 *   the share a new number, and the filing then lists it as a new holding beside an old one that is gone.
 */
export interface BigInvestorRow {
  id: string;
  title: string;
  meta: string;
  value?: string;
  href?: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Renaissance Technologies LLC" as a reader says it. */
const firmName = (firm: string) => firm.replace(/(,? (LP|LLC|Inc\.?|Ltd\.?)| & Co\.?)$/i, '');

/** "1.2m shares", "231k shares", "4,980 shares". */
export function sharesText(count: number): string {
  const whole = Math.round(count);
  if (whole >= 99_950_000) return `${Math.round(whole / 1e6).toLocaleString('en-US')}m shares`;
  if (whole >= 999_500) return `${(whole / 1e6).toFixed(1)}m shares`;
  if (whole >= 10_000) return `${Math.round(whole / 1e3)}k shares`;
  return `${whole.toLocaleString('en-US')} ${whole === 1 ? 'share' : 'shares'}`;
}

/** What the filing shows when the count is lower, never a word that could read as something to do. */
const FEWER = 'holds fewer shares';

/** The change the filing shows, or the holding when the change cannot be told for certain. */
function moved(action: string, shares: number, before: number | undefined, notComparable: boolean): { words: string; count: number; change: boolean } {
  const held = { words: 'held', count: shares, change: false };
  if (notComparable) return held;
  if (action === 'new') return { words: 'bought in', count: shares, change: true };
  if ((action !== 'increase' && action !== 'reduce') || !before) return held;
  const ratio = shares / before;
  if (ratio <= 0.5 || ratio >= 2 || ratio === 1) return held;
  return { words: ratio > 1 ? 'added' : FEWER, count: Math.abs(shares - before), change: true };
}

/** One row an investor: those that changed their holding first, then the largest number of shares. */
export function bigInvestorRows(investors: readonly Investor[], symbol: string, now: Date): BigInvestorRow[] {
  const oldest = oldestCountingPeriod(now);
  return investors
    .filter((investor) => investor.source === 'sec' && investor.periodEnd >= oldest)
    .flatMap((investor) => {
      // A line with a share class is a bond or a preferred share that carries the company's ticker.
      const move = investor.moves.find((line) => line.symbol.toUpperCase() === symbol.toUpperCase() && !line.shareClass && (line.shares ?? 0) > 0);
      if (!move) return [];
      const renumbered = investor.moves.some((line) => line.symbol.toUpperCase() === symbol.toUpperCase() && (line.action === 'exit' || line.action === 'sold_options'));
      const { words, count, change } = moved(move.action, move.shares!, move.sharesBefore, renumbered || Boolean(investor.comparedWithPeriod));
      const day = `${Number(investor.periodEnd.slice(8, 10))} ${MONTHS[Number(investor.periodEnd.slice(5, 7)) - 1]}`;
      return [{
        change,
        count,
        row: {
          id: investor.id,
          title: `${firmName(investor.firm)} ${words}`,
          meta: `Big investor · ${change ? 'quarter to' : 'on'} ${day}`,
          value: words === FEWER ? sharesText(count).replace(/shares?$/, 'fewer') : sharesText(count),
          ...(investor.filingUrl ? { href: investor.filingUrl } : {}),
        },
      }];
    })
    .sort((a, b) => Number(b.change) - Number(a.change) || b.count - a.count)
    .map(({ row }) => row);
}
