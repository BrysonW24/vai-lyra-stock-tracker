import { describe, expect, it } from 'vitest';
import { headlinesForStory, newsSince, payloadForStory, previousUsClose, US_MARKET_CALENDAR_END } from '@/lib/market-story/load';

describe('previousUsClose: the close BEFORE the session being described', () => {
  const cut = (iso: string) => previousUsClose(new Date(iso));
  it('after the close, the session is today and the cutoff is yesterday close (winter 21:00Z)', () => {
    expect(cut('2026-12-10T23:30:00Z')).toBe('2026-12-09T21:00:00.000Z'); // 18:30 New York, Thursday
    expect(cut('2026-12-10T21:00:00Z')).toBe('2026-12-09T21:00:00.000Z'); // 08:00 Friday in Sydney, still Thursday's session
  });
  it('before the open the session is the last completed one: the same cutoff', () => {
    expect(cut('2026-12-10T13:00:00Z')).toBe('2026-12-08T21:00:00.000Z'); // 08:00 New York Thursday: describes Wednesday, cutoff Tuesday
    expect(cut('2026-12-10T15:00:00Z')).toBe('2026-12-09T21:00:00.000Z'); // 10:00 New York, the session is running
  });
  it('a weekend and a Monday morning in Sydney describe Friday: the cutoff is Thursday close', () => {
    expect(cut('2026-12-12T03:00:00Z')).toBe('2026-12-10T21:00:00.000Z');
    expect(cut('2026-12-13T21:00:00Z')).toBe('2026-12-10T21:00:00.000Z'); // Monday 08:00 Sydney
    expect(cut('2026-12-14T14:00:00Z')).toBe('2026-12-10T21:00:00.000Z'); // Monday 09:00 New York, before the open
  });
  it('skips a US market holiday: the day after Thanksgiving describes Wednesday, cutoff Tuesday', () => {
    expect(cut('2026-11-27T01:00:00Z')).toBe('2026-11-24T21:00:00.000Z'); // Thursday 20:00 NY (holiday)
    expect(cut('2026-11-30T15:00:00Z')).toBe('2026-11-27T18:00:00.000Z'); // Monday after: session Monday, cutoff Friday's 13:00 early close
  });
  it('is 20:00Z in daylight time', () => {
    expect(cut('2026-07-09T23:30:00Z')).toBe('2026-07-08T20:00:00.000Z');
  });
});

describe('half-days, holiday Mondays and the end of the calendar', () => {
  const cut = (iso: string) => previousUsClose(new Date(iso));
  it('a half-day close is 13:00 New York: the cutoff after Black Friday is 18:00Z, not 21:00Z', () => {
    expect(cut('2026-11-30T23:30:00Z')).toBe('2026-11-27T18:00:00.000Z'); // Monday after close: session Monday, cutoff = Friday's early close
    expect(cut('2026-12-28T23:30:00Z')).toBe('2026-12-24T18:00:00.000Z'); // Christmas Eve half-day, Christmas a holiday
    expect(cut('2027-11-29T23:30:00Z')).toBe('2027-11-26T18:00:00.000Z');
  });
  it('the news query starts at the cutoff, not 72 hours back: a holiday Monday is covered', () => {
    const tuesday = new Date('2027-01-18T21:00:00Z'); // 08:00 Sydney Tuesday; Monday 18 Jan is Martin Luther King Day
    expect(previousUsClose(tuesday)).toBe('2027-01-14T21:00:00.000Z'); // describes Friday: cutoff is Thursday's close
    expect(new Date(newsSince(tuesday)).getTime()).toBeLessThanOrEqual(Date.parse('2027-01-14T21:00:00Z') - 3_600_000);
    expect(tuesday.getTime() - Date.parse(newsSince(tuesday))).toBeGreaterThan(72 * 3_600_000);
  });
  it('fails once today is within a year of the end of the holiday list, so someone has to extend it', () => {
    const end = Date.parse(`${US_MARKET_CALENDAR_END}T00:00:00Z`);
    expect(Date.now(), 'extend US_MARKET_HOLIDAYS and US_MARKET_HALF_DAYS in market-story/load.ts, then US_MARKET_CALENDAR_END').toBeLessThan(end - 365 * 86_400_000);
  });
});

describe('headlinesForStory', () => {
  const row = { title: 'NVIDIA beats', source: 'Reuters', url: 'https://example.com/a', published_at: '2026-12-10T01:00:00Z' };
  it('keeps a headline with an https link', () => {
    expect(headlinesForStory([row])).toEqual([{ headline: 'NVIDIA beats', source: 'Reuters', url: 'https://example.com/a', at: '2026-12-10T01:00:00Z' }]);
  });
  it('drops a headline with no link, an http or script link, or a missing outlet or time: it cannot be traced', () => {
    expect(headlinesForStory([{ ...row, url: null }, { ...row, url: 'http://example.com/a' }, { ...row, url: 'javascript:alert(1)' }, { ...row, source: null }, { ...row, published_at: null }])).toEqual([]);
  });
});

describe('payloadForStory always sets the previous close', () => {
  const data = { mode: 'solo', unavailable: false, signals: [], portfolio: [], watchlist: [] } as never;
  it.each(['2026-12-10T23:30:00Z', '2026-12-12T03:00:00Z', '2026-12-14T14:00:00Z'])('on %s (a market day or a weekend)', (iso) => {
    const p = payloadForStory({ now: new Date(iso), data, snapshot: null, calendar: null, news: [] });
    expect(typeof p.previousCloseAt).toBe('string');
    expect(Number.isNaN(Date.parse(p.previousCloseAt as string))).toBe(false);
  });
});
