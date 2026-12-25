/** How an Ask answer was made: code's own account of what the route read, and what it did not check. */
import { describe, expect, it } from 'vitest';
import { answerMade, readAnswerMade, type AnswerMadeInput } from '@/lib/ai/answer-made';

const base: AnswerMadeInput = { scanned: 61, scanAge: '3 hours ago', book: null, research: [], history: false, guides: false, funds: 'not-connected', listings: 'none', calendar: 'none', rows: 0 };
const made = (over: Partial<AnswerMadeInput> = {}) => answerMade({ ...base, ...over });

describe('what Lyra read', () => {
  it('always names the scan, with how many names and how old it is', () => {
    expect(made().read).toEqual(['The scan of 61 names, 3 hours ago']);
    expect(made({ scanned: 1, scanAge: null }).read).toEqual(['The scan of 1 name']);
  });

  it('names only what was given for this answer, in one order', () => {
    expect(made({ book: 'account', research: ['NVDA', 'CRWD'], funds: 'read', calendar: 'read', listings: 'read', pageFigures: true, history: true, guides: true }).read).toEqual([
      'The scan of 61 names, 3 hours ago',
      'Your holdings, watchlist and goal',
      'Stored filings and news on NVDA, CRWD',
      'Stored fund filings',
      'The stored calendar of dated events',
      'The stored list of new listings',
      "This page's ABS and RBA figures",
      'Your own past alerts',
      "Lyra's own guides",
    ]);
  });

  it('says a book kept on the device is the device\'s', () => {
    expect(made({ book: 'device' }).read[1]).toBe('The holdings and watchlist kept on this device');
  });

  it('names four researched names and counts the rest', () => {
    expect(made({ research: ['A', 'B', 'C', 'D', 'E', 'F'] }).read[1]).toBe('Stored filings and news on A, B, C, D and 2 more');
  });
});

describe('what was not checked', () => {
  it('always leads with what happened since the scan, then the web', () => {
    expect(made().notChecked).toEqual(['Prices and news since the scan, 3 hours ago', 'The web']);
    expect(made({ scanAge: null }).notChecked[0]).toBe('Prices and news since the last scan');
  });

  it('says a read that failed was not checked, and never lists it as read', () => {
    const failed = made({ funds: 'failed', calendar: 'failed', listings: 'failed', pageFigures: false });
    expect(failed.notChecked.slice(2)).toEqual([
      'Fund filings, which did not load',
      'The calendar of dated events, which did not load',
      'New listings, which did not load',
      "This page's figures, which did not load",
    ]);
    expect(failed.read).toEqual(['The scan of 61 names, 3 hours ago']);
  });

  it('says nothing of a list this copy does not hold', () => {
    const none = made({ funds: 'not-connected', calendar: 'none', listings: 'none' });
    expect([...none.read, ...none.notChecked].join(' ')).not.toMatch(/fund|calendar|listing/i);
  });
});

describe('who did what', () => {
  it('says code drew the rows when there are rows, and checked the figures when there are none', () => {
    expect(made({ rows: 2 }).filled).toContain('Code drew the prices, moves and scores in the rows');
    expect(made({ rows: 0 }).filled).toBe('Code checked the figures in the words against what was read');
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
