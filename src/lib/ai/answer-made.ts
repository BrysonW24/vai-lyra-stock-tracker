/**
 * How one Ask answer was made (v3 review, AI and the loop, 2): what Lyra read for it, what the AI chose, what
 * code filled, and what was not checked. Worked out by code from what the route really read for this answer.
 * The model writes none of it and cannot change it. A read that failed is said as not checked, never as read.
 */
export type AnswerMade = {
  /** What was given to the AI for this answer, each in one short line. */
  read: string[];
  /** What the AI did. */
  chose: string;
  /** What code did to the figures. */
  filled: string;
  /** What this answer did not look at. The first is the line the answer itself carries. */
  notChecked: string[];
};

export type AnswerMadeInput = {
  /** Names in the scan the AI was given. */
  scanned: number;
  /** "3 hours ago", or null when the scan's time is not known (`ageWords`). */
  scanAge: string | null;
  /** Whose holdings and watchlist were given: the account's, this device's, or none. */
  book: 'account' | 'device' | null;
  /** Names whose stored research was given. */
  research: string[];
  /** The reader's own past alerts were given. */
  history: boolean;
  /** Sections of Lyra's own guides were given. */
  guides: boolean;
  funds: 'read' | 'failed' | 'not-connected';
  /** `none` is a copy with no stored list: nothing was given, and nothing failed. */
  listings: 'read' | 'failed' | 'none';
  calendar: 'read' | 'failed' | 'none';
  /** On an economy page: whether its figures were given. Undefined on every other page. */
  pageFigures?: boolean;
  /** Rows of prices and scores that code drew under the words. */
  rows: number;
};

const MOST_NAMES = 4;

export function answerMade(input: AnswerMadeInput): AnswerMade {
  const names = input.research.slice(0, MOST_NAMES).join(', ');
  const more = input.research.length - MOST_NAMES;
  const read = [
    `The scan of ${input.scanned} ${input.scanned === 1 ? 'name' : 'names'}${input.scanAge ? `, ${input.scanAge}` : ''}`,
    ...(input.book === 'account' ? ['Your holdings, watchlist and goal'] : []),
    ...(input.book === 'device' ? ['The holdings and watchlist kept on this device'] : []),
    ...(input.research.length ? [`Stored filings and news on ${names}${more > 0 ? ` and ${more} more` : ''}`] : []),
    ...(input.funds === 'read' ? ['Stored fund filings'] : []),
    ...(input.calendar === 'read' ? ['The stored calendar of dated events'] : []),
    ...(input.listings === 'read' ? ['The stored list of new listings'] : []),
    ...(input.pageFigures === true ? ["This page's ABS and RBA figures"] : []),
    ...(input.history ? ['Your own past alerts'] : []),
    ...(input.guides ? ["Lyra's own guides"] : []),
  ];
  const notChecked = [
    input.scanAge ? `Prices and news since the scan, ${input.scanAge}` : 'Prices and news since the last scan',
    'The web',
    ...(input.funds === 'failed' ? ['Fund filings, which did not load'] : []),
    ...(input.calendar === 'failed' ? ['The calendar of dated events, which did not load'] : []),
    ...(input.listings === 'failed' ? ['New listings, which did not load'] : []),
    ...(input.pageFigures === false ? ["This page's figures, which did not load"] : []),
  ];
  return {
    read,
    chose: 'The AI wrote the words and chose which names to talk about',
    filled: input.rows > 0
      ? 'Code drew the prices, moves and scores in the rows from the scan, and the AI cannot change them'
      : 'Code checked the figures in the words against what was read',
    notChecked,
  };
}

/** A reply from the route, kept only when it has the shape above: the page draws nothing from a broken one. */
export function readAnswerMade(value: unknown): AnswerMade | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const made = value as Partial<AnswerMade>;
  const lines = (list: unknown): list is string[] => Array.isArray(list) && list.every((line) => typeof line === 'string' && line.length > 0 && line.length <= 200);
  if (!lines(made.read) || !lines(made.notChecked) || made.read.length === 0 || made.notChecked.length === 0) return undefined;
  if (typeof made.chose !== 'string' || typeof made.filled !== 'string' || !made.chose || !made.filled) return undefined;
  return { read: made.read.slice(0, 12), chose: made.chose, filled: made.filled, notChecked: made.notChecked.slice(0, 8) };
}
