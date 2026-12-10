import { describe, expect, it } from 'vitest';
import { headlinesForStory, payloadForStory, previousUsClose } from '@/lib/market-story/load';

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
    expect(cut('2026-11-30T15:00:00Z')).toBe('2026-11-27T21:00:00.000Z'); // Monday after: session Monday, cutoff Friday
  });
  it('is 20:00Z in daylight time', () => {
    expect(cut('2026-07-09T23:30:00Z')).toBe('2026-07-08T20:00:00.000Z');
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
