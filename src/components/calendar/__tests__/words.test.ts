/** The calendar's plain words: what a row and an opened event say about a stored date, and what they leave out. */
import { describe, expect, it } from 'vitest';
import { companyRowLine, marketRowLine, openedTitle, plainDescription, quarterOf, readWords } from '@/components/calendar/words';
import type { CalendarEvent } from '@/lib/calendar';

const NAMES = { ADBE: { company: 'Adobe', group: 'Software' }, ZZZ: { company: 'ZZZ', group: null } };
const event = (over: Partial<CalendarEvent>): CalendarEvent => ({ id: 'e', date: '2026-12-15', type: 'earnings', ticker: 'ADBE', title: 'ADBE Earnings', importance: 'medium', ...over });

describe('a company row', () => {
  it('says the company and its group under the ticker', () => {
    expect(companyRowLine(event({}), NAMES)).toBe('Adobe · Software');
  });
  it('says nothing when Lyra has no name for it, never the ticker twice', () => {
    expect(companyRowLine(event({ ticker: 'ZZZ', title: 'ZZZ Earnings' }), NAMES)).toBeUndefined();
    expect(companyRowLine(event({ ticker: 'NEW', title: 'NEW Earnings' }), NAMES)).toBeUndefined();
  });
  it('takes a listing\'s company from its title', () => {
    expect(companyRowLine(event({ type: 'ipo', ticker: 'FIG', title: 'Figma IPO (FIG)' }), {})).toBe('Figma');
  });
  it('keeps the title of a conference, a launch or an investor day, which the row\'s kind would not say', () => {
    expect(companyRowLine(event({ type: 'conference', title: 'Adobe MAX' }), NAMES)).toBe('Adobe MAX');
  });
});

describe('a market-wide row', () => {
  it('names who announces a seeded date, and only the kind for any other', () => {
    expect(marketRowLine(event({ id: 'fomc-decision-2026-12-15', type: 'macro', ticker: null }))).toBe('Economy · Federal Reserve');
    expect(marketRowLine(event({ id: 'rba-minutes-2026-12-22', type: 'macro', ticker: null }))).toBe('Economy · Reserve Bank');
    expect(marketRowLine(event({ id: 'cpi', type: 'macro', ticker: null }))).toBe('Economy');
  });
});

describe('an opened report', () => {
  it('is titled by its company, or by its ticker when the company is not known', () => {
    expect(openedTitle(event({}), NAMES)).toBe('Adobe earnings');
    expect(openedTitle(event({ ticker: 'NEW', title: 'NEW Earnings' }), NAMES)).toBe('NEW earnings');
    expect(openedTitle(event({ title: 'Adobe Q2 FY2026 Earnings' }), NAMES)).toBe('Adobe earnings');
  });
  it('gives a quarter only when the stored title has one', () => {
    expect(quarterOf(event({ title: 'Adobe Q2 FY2026 Earnings' }))).toBe('Q2 FY2026');
    expect(quarterOf(event({}))).toBeUndefined();
    expect(quarterOf(event({ type: 'macro', title: 'GDP Q3 2026' }))).toBeUndefined();
  });
});

describe('a stored description', () => {
  // The four texts workers/stock_scanner/macro_calendar.py writes.
  it.each([
    ["The Monetary Policy Board announces the cash rate decision at 2:30pm Sydney time, with the Governor's media conference at 3:30pm. Statement: rba.gov.au/media-releases. Source: RBA published schedule.", "The Monetary Policy Board announces the cash rate decision at 2:30pm Sydney time, with the Governor's media conference at 3:30pm."],
    ['Minutes of the 08 Dec 2026 Monetary Policy Board meeting publish at 11:30am Sydney time. rba.gov.au/monetary-policy/rba-board-minutes. Source: RBA published schedule.', 'Minutes of the 08 Dec 2026 Monetary Policy Board meeting publish at 11:30am Sydney time.'],
    ["The RBA's summary of macroeconomic and financial market trends, updated after each Board meeting: rba.gov.au/chart-pack. Source: RBA published schedule.", "The RBA's summary of macroeconomic and financial market trends, updated after each Board meeting."],
    ["The Federal Open Market Committee announces its rate decision at 2:00pm Eastern with the Chair's press conference at 2:30pm. federalreserve.gov. Source: Federal Reserve published schedule.", "The Federal Open Market Committee announces its rate decision at 2:00pm Eastern with the Chair's press conference at 2:30pm."],
  ])('drops its web address and its Source sentence: %s', (stored, shown) => {
    expect(plainDescription(stored)).toBe(shown);
  });
});

describe('the source line', () => {
  it('names the source of the newest read, and the day', () => {
    expect(readWords('Finnhub earnings and economic calendar', 'Sat 19 Dec')).toBe('Finnhub calendar, read Sat 19 Dec');
    expect(readWords(undefined, 'Sat 19 Dec')).toBe('Calendar read Sat 19 Dec');
  });
});
