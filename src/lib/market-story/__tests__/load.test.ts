import { describe, expect, it } from 'vitest';
import { noteText } from '../compose';
import { NEWS_PER_DAY_LIMIT, fetchNewsByDay, headlinesForStory, newsDayWindows, newsSince, payloadForStory, previousUsClose, US_MARKET_CALENDAR_END } from '@/lib/market-story/load';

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
  it('knows the 2028 closes read from the NYSE page: the day after the 4 July holiday and the 3 July early close', () => {
    expect(previousUsClose(new Date('2028-07-05T15:00:00Z'))).toBe('2028-07-03T17:00:00.000Z'); // Wed 5 Jul 11:00 NY: session Wed, cutoff Mon 3 Jul 13:00 (early close, 17:00Z in summer); Tue 4 Jul is a holiday
    expect(previousUsClose(new Date('2028-11-27T23:30:00Z'))).toBe('2028-11-24T18:00:00.000Z'); // Monday after Thanksgiving: cutoff Friday 13:00 NY
    expect(previousUsClose(new Date('2028-01-03T15:00:00Z'))).toBe('2027-12-31T21:00:00.000Z'); // 31 Dec 2027 is a trading day: New Year's Day 2028 is not observed
  });
  it('goes red only inside the last 90 days of the list, so someone has to extend it', () => {
    const end = Date.parse(`${US_MARKET_CALENDAR_END}T00:00:00Z`);
    expect(Date.now(), 'extend US_MARKET_HOLIDAYS in market-calendar.ts and US_MARKET_HALF_DAYS in market-story/load.ts from the NYSE page, then US_MARKET_CALENDAR_END in market-calendar.ts').toBeLessThan(end - 90 * 86_400_000);
  });
});

describe('news is fetched a day at a time', () => {
  it('cuts the window into UTC days, newest first', () => {
    const w = newsDayWindows('2027-01-14T19:00:00.000Z', new Date('2027-01-18T21:00:00Z'));
    expect(w).toHaveLength(5);
    expect(w[0]).toEqual({ from: '2027-01-18T00:00:00.000Z', to: '2027-01-18T21:00:00.001Z' });
    expect(w.at(-1)?.from).toBe('2027-01-14T19:00:00.000Z');
  });
  it('a busy table cannot crowd the session day out: more rows than the limit on each later day', async () => {
    const rows = [
      ...Array.from({ length: 250 }, (_, i) => ({ title: `Monday ${i}`, source: 'R', url: `https://e.com/mon${i}`, published_at: new Date(Date.parse('2027-01-18T20:00:00Z') - i * 60_000).toISOString() })),
      ...Array.from({ length: 250 }, (_, i) => ({ title: `Sunday ${i}`, source: 'R', url: `https://e.com/sun${i}`, published_at: new Date(Date.parse('2027-01-17T20:00:00Z') - i * 60_000).toISOString() })),
      { title: 'Friday session', source: 'R', url: 'https://e.com/fri', published_at: '2027-01-15T20:00:00Z' },
    ];
    // A table query: filter to the window, newest first, then the limit. One query with limit 150 would have returned Monday only.
    const query = async (from: string, to: string, limit: number) => rows.filter((r) => r.published_at >= from && r.published_at < to).sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, limit);
    const { rows: got, notes } = await fetchNewsByDay(query, '2027-01-14T19:00:00.000Z', new Date('2027-01-18T21:00:00Z'));
    expect(notes.filter((n) => n.kind === 'cut').length).toBe(2); // Monday and Sunday both hit the limit and say so
    expect(got.some((r) => r.url === 'https://e.com/fri')).toBe(true);
    expect(got.length).toBeLessThanOrEqual(5 * NEWS_PER_DAY_LIMIT);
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
  it('an early-session row survives a 150-row day, and nothing is claimed cut', async () => {
    const day = Array.from({ length: 150 }, (_, i) => ({ title: `H${i}`, source: 'R', url: `https://e.com/h${i}`, published_at: new Date(Date.parse('2027-01-18T20:00:00Z') - i * 3_600_00).toISOString() }));
    const query = async (from: string, to: string, limit: number) => day.filter((r) => r.published_at >= from && r.published_at < to).sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, limit);
    const out = await fetchNewsByDay(query, '2027-01-18T00:00:00.000Z', new Date('2027-01-18T21:00:00Z'));
    expect(out.rows.some((r) => r.url === 'https://e.com/h149')).toBe(true);
    expect(out.notes).toEqual([]);
  });
  it('a failing day is logged without rows and named, not passed off as a quiet day', async () => {
    const logged: string[] = [];
    const query = async (from: string) => {
      if (from.startsWith('2027-01-17')) throw new Error('timeout');
      return [{ title: 'Fine', source: 'R', url: 'https://e.com/ok', published_at: from }];
    };
    const out = await fetchNewsByDay(query, '2027-01-16T10:00:00.000Z', new Date('2027-01-18T21:00:00Z'), (m) => logged.push(m));
    expect(out.notes).toEqual([{ kind: 'unread', at: '2027-01-17T12:00:00.000Z' }]);
    expect(noteText(out.notes[0]!, 'Pacific/Auckland')).toBe('News could not be read for Mon 18 Jan.'); // the day in the reader's zone, no UTC label
    expect(noteText(out.notes[0]!, 'America/New_York')).toBe('News could not be read for Sun 17 Jan.');
    expect(noteText({ kind: 'cut', at: '2027-01-17T12:00:00.000Z', limit: 200 }, 'America/New_York')).toBe('Showing the latest 200 headlines for Sun 17 Jan, and any earlier ones about the companies Lyra follows most closely.');
    expect(logged).toEqual(['market-story: news query failed for 2027-01-17: timeout']);
    expect(out.rows.length).toBeGreaterThan(0);
  });
});
