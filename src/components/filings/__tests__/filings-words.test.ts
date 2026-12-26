/** The words /filings writes: explore-filings.html's short titles and the time of the read. */
import { describe, expect, it } from 'vitest';
import { filingTitle, readWords } from '@/components/filings/filings-words';
import { filingCovers } from '@/lib/sec/filings-live';

describe('a filing title', () => {
  it('gives each title the render draws, from the words the SEC read already keeps', () => {
    expect(filingTitle('10-K', filingCovers('10-K', undefined))).toBe('Annual report');
    expect(filingTitle('10-Q', filingCovers('10-Q', undefined))).toBe('Quarterly report');
    expect(filingTitle('6-K', filingCovers('6-K', undefined))).toBe('Foreign issuer report');
    expect(filingTitle('8-K', filingCovers('8-K', '2.02,9.01'))).toBe('Results');
    expect(filingTitle('8-K', filingCovers('8-K', '2.03'))).toBe('New debt agreement');
    expect(filingTitle('8-K', filingCovers('8-K', '8.01'))).toBe('Other events');
    expect(filingTitle('8-K', filingCovers('8-K', '5.02,5.07'))).toBe('Director or officer change, vote');
  });

  it('names what an item or form always covers, not only its usual case', () => {
    // 5.02 covers directors as well as officers, 5.03 the charter as well as the bylaws, and an S-3 is not always a shelf.
    expect(filingTitle('8-K', filingCovers('8-K', '5.02'))).toBe('Director or officer change');
    expect(filingTitle('8-K', filingCovers('8-K', '5.03'))).toBe('Charter or bylaw change');
    expect(filingTitle('S-3', filingCovers('S-3', undefined))).toBe('Registration statement');
    expect(filingTitle('S-1', filingCovers('S-1', undefined))).toBe('Registration statement');
  });

  it('calls a foreign annual report an annual report: its tag says 20-F', () => {
    expect(filingTitle('20-F', filingCovers('20-F', undefined))).toBe('Annual report');
  });

  it('keeps a current report that names no item, and an item the table does not know, in the read\'s own words', () => {
    expect(filingTitle('8-K', filingCovers('8-K', ''))).toBe('Current report');
    expect(filingTitle('8-K', filingCovers('8-K', '4.01'))).toBe('Item 4.01');
    expect(filingTitle('8-K', filingCovers('8-K', '3.02'))).toBe('Unregistered share sale');
    expect(filingTitle('8-K', filingCovers('8-K', '5.02,4.01'))).toBe('Director or officer change, item 4.01');
  });

  it('keeps a form it has no title for as the read gave it', () => {
    expect(filingTitle('S-4', 'S-4')).toBe('S-4');
  });
});

describe('the time of the read', () => {
  it('reads in the reader\'s zone, as the render writes it', () => {
    expect(readWords('2026-12-13T06:35:00Z', 'Australia/Sydney')).toBe('5:35pm, 13 Dec');
    expect(readWords('2026-12-13T06:35:00Z', 'America/New_York')).toBe('1:35am, 13 Dec');
    expect(readWords('2026-12-13T00:05:00Z', 'UTC')).toBe('12:05am, 13 Dec');
  });

  it('writes the clock and the day as the rest of Lyra does: no ":00" on the hour, "Sep" not "Sept"', () => {
    expect(readWords('2026-12-13T06:00:00Z', 'Australia/Sydney')).toBe('5pm, 13 Dec');
    expect(readWords('2026-09-13T06:35:00Z', 'Australia/Sydney')).toBe('4:35pm, 13 Sep');
  });

  it('takes the day in the reader\'s zone, which can differ from the day in UTC', () => {
    expect(readWords('2026-12-12T20:00:00Z', 'Australia/Sydney')).toBe('7am, 13 Dec');
  });

  it('says nothing for a time that does not parse', () => {
    expect(readWords('not a time', 'Australia/Sydney')).toBe('');
  });
});
