/**
 * How one Ask answer was made (v3 review, AI and the loop, 2): what Lyra read for it, what the AI chose, what
 * code filled, and what was not checked. Worked out by code from what the route really gave the AI for this
 * answer. The model writes none of it and cannot change it. A read that failed, or a book the reader did not
 * share, is said as not checked, never as read.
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

type BookPart = 'holdings' | 'watchlist' | 'goal';

/** Which parts of the reader's own book the AI was given, and which it was not. */
export type BookGiven = {
  where: 'account' | 'device' | null;
  given: BookPart[];
  /** Parts of an account's book that could not be read this time. */
  unread: BookPart[];
  /** A book kept on this device that the reader chose not to share. */
  withheld: boolean;
};

/**
 * From what the route holds. A device's book counts only when it was shared. An account's holdings and
 * watchlist count when the reader card read them, or when the card is missing and the page's own read of the
 * account stood in for it; the goal comes only with the card.
 */
export function bookGiven(input: {
  device: { withheld: boolean } | null;
  signedIn: boolean;
  card: { holdings: unknown[] | null; watch: unknown[] | null; goal: boolean } | null;
  /** The page's own read of the account's holdings and watchlist was good. */
  accountRead: boolean;
}): BookGiven {
  if (input.device) {
    return input.device.withheld
      ? { where: null, given: [], unread: [], withheld: true }
      : { where: 'device', given: ['holdings', 'watchlist'], unread: [], withheld: false };
  }
  if (!input.signedIn) return { where: null, given: [], unread: [], withheld: false };
  const holdings = input.card ? input.card.holdings !== null || input.accountRead : input.accountRead;
  const watchlist = input.card ? input.card.watch !== null || input.accountRead : input.accountRead;
  const given: BookPart[] = [...(holdings ? ['holdings' as const] : []), ...(watchlist ? ['watchlist' as const] : []), ...(input.card?.goal ? ['goal' as const] : [])];
  const unread: BookPart[] = [...(holdings ? [] : ['holdings' as const]), ...(watchlist ? [] : ['watchlist' as const])];
  return { where: given.length ? 'account' : null, given, unread, withheld: false };
}

/** Which of the reader's own records the history block holds, read from the block's own words. */
export function historyGiven(block: string): { trades: 'read' | 'failed' | 'none'; alerts: 'read' | 'failed' | 'none' } {
  const part = (name: string) => (!block.includes(name) ? 'none' : block.includes(`${name}: could not be read`) ? 'failed' : 'read');
  return { trades: part('YOUR TRADE LOG'), alerts: part('ALERTS SENT TO YOU') };
}

export type AnswerMadeInput = {
  /** Names in the scan the AI was given. */
  scanned: number;
  /** "3 hours ago", or null when the scan's time is not known (`ageWords`). */
  scanAge: string | null;
  book: BookGiven;
  /** Names whose research notes were given. */
  research: string[];
  /** Names whose SEC accounts could not be read for this answer. */
  researchFailed: string[];
  trades: 'read' | 'failed' | 'none';
  alerts: 'read' | 'failed' | 'none';
  /** Earlier questions recalled from the reader's past chats. */
  recalled: boolean;
  /** The reader's saved limits. */
  limits: boolean;
  /** The stored market snapshot, when it is the live one. */
  market: boolean;
  /** Sections of Lyra's own guides were given. */
  guides: boolean;
  funds: 'read' | 'failed' | 'not-connected';
  /** `none` is a copy with no stored list: nothing was given, and nothing failed. */
  listings: 'read' | 'failed' | 'none';
  calendar: 'read' | 'failed' | 'none';
  /** On an economy page: whether its figures were given. Undefined on every other page. */
  pageFigures?: boolean;
  /** What code looked up for a question about small companies, and what did not load (small-company-lookups.ts). */
  lookups?: { read: string[]; failed: string[] };
  /** Rows of scores that code drew under the words. */
  rows: number;
};

const MOST_NAMES = 4;

const some = (names: string[]) => {
  const more = names.length - MOST_NAMES;
  return `${names.slice(0, MOST_NAMES).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
};
const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');

export function answerMade(input: AnswerMadeInput): AnswerMade {
  const { book } = input;
  const own = [...(input.trades === 'read' ? ['trade log'] : []), ...(input.alerts === 'read' ? ['past alerts'] : [])];
  const ownFailed = [...(input.trades === 'failed' ? ['trade log'] : []), ...(input.alerts === 'failed' ? ['past alerts'] : [])];
  const read = [
    `The scan of ${input.scanned} ${input.scanned === 1 ? 'name' : 'names'}${input.scanAge ? `, ${input.scanAge}` : ''}`,
    ...(book.where === 'account' ? [`Your ${list(book.given)}`] : []),
    ...(book.where === 'device' ? ['The holdings and watchlist kept on this device'] : []),
    ...(input.limits ? ['Your saved limits'] : []),
    ...(input.research.length ? [`Lyra's research notes on ${some(input.research)}`] : []),
    ...(input.lookups?.read ?? []),
    ...(input.market ? ['The stored market snapshot'] : []),
    ...(input.funds === 'read' ? ['Stored fund filings'] : []),
    ...(input.calendar === 'read' ? ['The stored calendar of dated events'] : []),
    ...(input.listings === 'read' ? ['The stored list of new listings'] : []),
    ...(input.pageFigures === true ? ["The economy page's ABS and RBA figures"] : []),
    ...(own.length ? [`Your own ${list(own)}`] : []),
    ...(input.recalled ? ['Earlier questions from your past chats'] : []),
    ...(input.guides ? ["Lyra's own guides"] : []),
  ];
  const notChecked = [
    input.scanAge ? `Prices and news since the scan, ${input.scanAge}` : 'Prices and news since the last scan',
    'The web',
    ...(book.withheld ? ['Your holdings and watchlist, which you have not shared'] : []),
    ...(book.unread.length ? [`Your ${list(book.unread)}, which did not load`] : []),
    ...(input.researchFailed.length ? [`SEC accounts for ${some(input.researchFailed)}, which did not load`] : []),
    ...(input.lookups?.failed ?? []).map((name) => `${name}, which did not load`),
    ...(ownFailed.length ? [`Your ${list(ownFailed)}, which did not load`] : []),
    ...(input.funds === 'failed' ? ['Fund filings, which did not load'] : []),
    ...(input.calendar === 'failed' ? ['The calendar of dated events, which did not load'] : []),
    ...(input.listings === 'failed' ? ['New listings, which did not load'] : []),
    ...(input.pageFigures === false ? ["The economy page's figures, which did not load"] : []),
  ];
  return {
    read,
    chose: 'The AI wrote the words and chose which names to talk about',
    filled: input.rows > 0
      ? 'Code filled in the scores in the rows, and the AI cannot change them'
      : 'Code checked the figures in the words against what was read and what you typed',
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
  return { read: made.read.slice(0, 20), chose: made.chose, filled: made.filled, notChecked: made.notChecked.slice(0, 16) };
}
