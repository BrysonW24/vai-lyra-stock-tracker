/**
 * Made-up goal messages for /visual-library/goal-message, where a browser pictures and measures the page. Never read by
 * a reader's own page. The companies are samples and so is every figure. Each is read back from its words by the same
 * code as a real one.
 */
import type { PastRow } from '@/components/goal/GoalMessage';
import { SCORE_FROM_HOURLY } from '@/lib/score-words';
import type { MessagePictures } from './read';
import { TOGETHER_DAYS, type Span } from './since';
import { readSaid, type SaidIdea } from './words';

const FOOT = 'Research, not financial advice · You decide';
const said = (words: string, symbol: string, day: string): SaidIdea => {
  const read = readSaid(words, symbol, day);
  if (read.kind !== 'idea') throw new Error('the sample message has no company in it');
  return read.idea;
};

/** A wandering line that ends where it is told to. */
function line(days: number, pct: number, from: string, to: string): Span {
  const points = Array.from({ length: days + 1 }, (_, i) => (pct * i) / days + Math.sin(i / 3) * 2.4 * Math.min(1, (days - i) / 6) * Math.min(1, i / 3));
  return { line: points, pct, from, to };
}

export const EXAMPLE_FULL = said(
  `🧭 Lyra goal · Tue 22 Dec
A$1,700 ahead of your path to A$90,000 by June 2030.

💡 Worth a look
🔺 Harbourline Security (HLSX) US$512.30 (+2.1%)
Same industry as Quillgate Networks, which you watch
• 2 insiders bought US$1.4M of shares, filed since 4 Dec (SEC Form 4, 18 Dec)
• 6 of 9 strong setups like this were up after costs 20 trading days later, not yet shown to beat simply holding (Track Record, 21 Dec)

⚖️ What could go wrong
• The worst of those 9 fell 18% (Track Record, 21 Dec)
• Already up 14% in 30 days

Prices: Yahoo Finance, Mon 21 Dec close
${FOOT}`,
  'HLSX',
  '2026-12-22',
);

export const EXAMPLE_PICTURES: MessagePictures = {
  became: { state: 'known', since: line(8, 4.2, '2026-12-21', '2027-01-04') },
  peer: { symbol: 'QLGT', together: { same: 91, of: TOGETHER_DAYS, mine: line(TOGETHER_DAYS, 24, '2026-06-22', '2026-12-21'), theirs: line(TOGETHER_DAYS, 13, '2026-06-22', '2026-12-21') } },
  bars: [-18, -7.5, -2.1, 1.4, 3.2, 5.6, 8.9, 12.4, 20],
  run: line(20, 14, '2026-11-20', '2026-12-21'),
};

/** The longest words the page has to hold, a fall, and nothing that could be drawn beside them. */
export const EXAMPLE_BARE = said(
  `🧭 Lyra goal · Wed 16 Dec
A$900 behind your path to A$90,000 by June 2030.

💡 Worth a look
🔻 Northwater Industrial Automation Holdings (NWIA) US$1,284.60 (-3.4%)
Same industry as Pellworth Precision Instruments Group, which you hold
• 1 insider bought US$240,000 of shares, filed since 2 Dec (SEC Form 4, 11 Dec)
• Sales for the quarter to 31 Oct up 14% on a year before (SEC 10-Q, 4 Dec)
• 123 of 212 strong setups like this were up after costs 20 trading days later, not yet shown to beat simply holding (Track Record, 15 Dec)

⚖️ What could go wrong
• The worst of those 212 fell 21% (Track Record, 15 Dec)
• Down 8.4% in 30 days, and it can keep falling
• Lyra could not check its latest sales

Prices: Yahoo Finance, Tue 15 Dec close
${FOOT}`,
  'NWIA',
  '2026-12-16',
);
export const EXAMPLE_BARE_PICTURES: MessagePictures = { became: { state: 'known', since: line(12, -11, '2026-12-15', '2027-01-04') }, peer: null, bars: null, run: null };

/** A company the message gave a score for and no price. */
export const EXAMPLE_NO_PRICE = said(
  `🧭 Lyra goal · Tue 22 Dec
A$1,700 ahead of your path to A$90,000 by June 2030.

💡 Worth a look
Timberlake (TMBR)
• 3 insiders bought US$2.6M of shares, filed since 9 Dec (SEC Form 4, 21 Dec)
• Lyra score 78 of 100, a strong setup (Lyra, 21 Dec)

⚖️ What could go wrong
• Already up 14% in 30 days

${SCORE_FROM_HOURLY}
Prices: Yahoo Finance, Mon 21 Dec close
${FOOT}`,
  'TMBR',
  '2026-12-22',
);

export const EXAMPLE_QUIET = ['A$1,700 ahead of your path to A$90,000 by June 2030.', 'Markets are shut for the weekend, so there is no company today.', 'Prices: Yahoo Finance, Fri 18 Dec close'];
export const EXAMPLE_UNREAD = ['A$1,700 ahead of your path to A$90,000 by June 2030.', 'Lyra could not look for a company today.'];

export const EXAMPLE_PAST: PastRow[] = [
  { message: { day: '2026-12-22', said: { kind: 'idea', idea: EXAMPLE_FULL } }, became: EXAMPLE_PICTURES.became },
  { message: { day: '2026-12-20', said: { kind: 'words', lines: EXAMPLE_QUIET } } },
  { message: { day: '2026-12-17', said: { kind: 'unread', lines: EXAMPLE_UNREAD } } },
  { message: { day: '2026-12-16', said: { kind: 'idea', idea: EXAMPLE_BARE } }, became: EXAMPLE_BARE_PICTURES.became },
  { message: { day: '2026-12-15', said: { kind: 'idea', idea: { ...EXAMPLE_FULL, symbol: 'TMBR', company: 'Timberlake' } } }, became: { state: 'unknown' } },
];
