/** How an Ask answer was made: code's own account of what the route gave the AI, and what it did not check. */
import { describe, expect, it } from 'vitest';
import { answerMade, bookGiven, historyGiven, readAnswerMade, type AnswerMadeInput, type BookGiven } from '@/lib/ai/answer-made';
import { formatReaderHistory } from '@/lib/ai/reader-history';

const NO_BOOK: BookGiven = { where: null, given: [], unread: [], withheld: false };
const base: AnswerMadeInput = {
  scanned: 61, scanAge: '3 hours ago', book: NO_BOOK, research: [], researchFailed: [], trades: 'none', alerts: 'none',
  recalled: false, limits: false, market: false, guides: false, funds: 'not-connected', listings: 'none', calendar: 'none', rows: 0,
};
const made = (over: Partial<AnswerMadeInput> = {}) => answerMade({ ...base, ...over });
const SCAN = 'The scan of 61 names, 3 hours ago';

describe('the reader\'s own book', () => {
  const signedIn = { device: null, signedIn: true };

  it('is not said to be read when a device kept it private', () => {
    const book = bookGiven({ device: { withheld: true }, signedIn: false, card: null, accountRead: false });
    expect(book).toEqual({ where: null, given: [], unread: [], withheld: true });
    const answer = made({ book });
    expect(answer.read).toEqual([SCAN]);
    expect(answer.notChecked).toContain('Your holdings and watchlist, which you have not shared');
  });

  it('is the device\'s when the device shared it', () => {
    const book = bookGiven({ device: { withheld: false }, signedIn: false, card: null, accountRead: false });
    expect(made({ book }).read[1]).toBe('The holdings and watchlist kept on this device');
  });

  it('names each part of an account\'s card on its own', () => {
    const all = bookGiven({ ...signedIn, card: { holdings: [], watch: [], goal: true }, accountRead: false });
    expect(made({ book: all }).read[1]).toBe('Your holdings, watchlist and goal');
    const noGoal = bookGiven({ ...signedIn, card: { holdings: [], watch: [], goal: false }, accountRead: false });
    expect(made({ book: noGoal }).read[1]).toBe('Your holdings and watchlist');
  });

  it('says holdings the card could not read were not checked, when nothing stood in for them', () => {
    const book = bookGiven({ ...signedIn, card: { holdings: null, watch: ['NVDA'], goal: true }, accountRead: false });
    const answer = made({ book });
    expect(answer.read[1]).toBe('Your watchlist and goal');
    expect(answer.notChecked).toContain('Your holdings, which did not load');
  });

  it('counts the page\'s own read of the account when the card is missing', () => {
    const book = bookGiven({ ...signedIn, card: null, accountRead: true });
    expect(made({ book }).read[1]).toBe('Your holdings and watchlist');
    expect(book.unread).toEqual([]);
  });

  it('says both were not checked when the card and the account read are missing', () => {
    const book = bookGiven({ ...signedIn, card: null, accountRead: false });
    const answer = made({ book });
    expect(answer.read).toEqual([SCAN]);
    expect(answer.notChecked).toContain('Your holdings and watchlist, which did not load');
  });

  it('says nothing of a book for a reader with no account and no device book', () => {
    const book = bookGiven({ device: null, signedIn: false, card: null, accountRead: true });
    expect(book).toEqual(NO_BOOK);
    expect([...made({ book }).read, ...made({ book }).notChecked].join(' ')).not.toMatch(/holdings|watchlist/);
  });
});

describe('the reader\'s own records', () => {
  it('reads which were given from the block the AI is shown', () => {
    expect(historyGiven('')).toEqual({ trades: 'none', alerts: 'none' });
    expect(historyGiven(formatReaderHistory([], []))).toEqual({ trades: 'read', alerts: 'read' });
    expect(historyGiven(formatReaderHistory(null, []))).toEqual({ trades: 'failed', alerts: 'read' });
    expect(historyGiven(formatReaderHistory(null, null))).toEqual({ trades: 'failed', alerts: 'failed' });
  });

  it('names the trade log with the alerts, and a failed one as not checked', () => {
    expect(made({ trades: 'read', alerts: 'read' }).read[1]).toBe('Your own trade log and past alerts');
    const half = made({ trades: 'failed', alerts: 'read' });
    expect(half.read[1]).toBe('Your own past alerts');
    expect(half.notChecked).toContain('Your trade log, which did not load');
    const neither = made({ trades: 'failed', alerts: 'failed' });
    expect(neither.read).toEqual([SCAN]);
    expect(neither.notChecked).toContain('Your trade log and past alerts, which did not load');
  });
});

describe('what Lyra read', () => {
  it('always names the scan, with how many names and how old it is', () => {
    expect(made().read).toEqual([SCAN]);
    expect(made({ scanned: 1, scanAge: null }).read).toEqual(['The scan of 1 name']);
  });

  it('names only what was given for this answer, in one order', () => {
    const book: BookGiven = { where: 'account', given: ['holdings', 'watchlist', 'goal'], unread: [], withheld: false };
    expect(made({ book, limits: true, research: ['NVDA', 'CRWD'], market: true, funds: 'read', calendar: 'read', listings: 'read', pageFigures: true, trades: 'read', alerts: 'read', recalled: true, guides: true }).read).toEqual([
      SCAN,
      'Your holdings, watchlist and goal',
      'Your saved limits',
      "Lyra's research notes on NVDA, CRWD",
      'The stored market snapshot',
      'Stored fund filings',
      'The stored calendar of dated events',
      'The stored list of new listings',
      "The economy page's ABS and RBA figures",
      'Your own trade log and past alerts',
      'Earlier questions from your past chats',
      "Lyra's own guides",
    ]);
  });

  it('calls a name\'s evidence research notes, and counts past four names', () => {
    expect(made({ research: ['A', 'B', 'C', 'D', 'E', 'F'] }).read[1]).toBe("Lyra's research notes on A, B, C, D and 2 more");
  });
});

describe('what was not checked', () => {
  it('always leads with what happened since the scan, then the web', () => {
    expect(made().notChecked).toEqual(['Prices and news since the scan, 3 hours ago', 'The web']);
    expect(made({ scanAge: null }).notChecked[0]).toBe('Prices and news since the last scan');
  });

  it('says a read that failed was not checked, and never lists it as read', () => {
    const failed = made({ research: ['NVDA'], researchFailed: ['NVDA'], funds: 'failed', calendar: 'failed', listings: 'failed', pageFigures: false });
    expect(failed.notChecked.slice(2)).toEqual([
      'SEC accounts for NVDA, which did not load',
      'Fund filings, which did not load',
      'The calendar of dated events, which did not load',
      'New listings, which did not load',
      "The economy page's figures, which did not load",
    ]);
    expect(failed.read).toEqual([SCAN, "Lyra's research notes on NVDA"]);
  });

  it('says nothing of a list this copy does not hold', () => {
    const none = made({ funds: 'not-connected', calendar: 'none', listings: 'none' });
    expect([...none.read, ...none.notChecked].join(' ')).not.toMatch(/fund|calendar|listing/i);
  });
});

describe('who did what', () => {
  it('says code filled the scores when there are rows, and checked the figures when there are none', () => {
    expect(made({ rows: 2 }).filled).toBe('Code filled in the scores in the rows, and the AI cannot change them');
    expect(made({ rows: 0 }).filled).toBe('Code checked the figures in the words against what was read and what you typed');
    expect(made().chose).toBe('The AI wrote the words and chose which names to talk about');
  });
});

describe('a reply from the route', () => {
  it('is kept when it has the shape', () => {
    expect(readAnswerMade(made({ rows: 1 }))).toEqual(made({ rows: 1 }));
  });

  it.each([
    ['nothing', undefined],
    ['a string', 'read everything'],
    ['no read list', { ...made(), read: [] }],
    ['a read line that is not words', { ...made(), read: [7] }],
    ['no not-checked list', { ...made(), notChecked: [] }],
    ['a line too long to be one of ours', { ...made(), notChecked: ['x'.repeat(201)] }],
    ['no word on what the AI chose', { ...made(), chose: '' }],
  ])('is dropped whole with %s', (_name, value) => {
    expect(readAnswerMade(value)).toBeUndefined();
  });
});
