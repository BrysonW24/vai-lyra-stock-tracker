/**
 * Home v3's Markets tiles: each region's row names the index it shows, and that index's small line is
 * its recorded closes over 30 days. The reads for the card and for the lines are kept apart.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readRecordedCloses, recordedClosesKeptForTests, resetRecordedClosesForTests, toSeries } from '@/lib/world/stored';
import { recordedWorldCard, regionLine } from '@/lib/world/text';

const NOW = Date.parse('2026-12-24T02:00:00Z');
const URL_ = 'https://example.supabase.co';
const KEY = 'anon';
const rows = (symbol: string, closes: [string, number][]) => closes.map(([session_date, close]) => ({ symbol, session_date, close }));

beforeEach(() => resetRecordedClosesForTests());

describe('a region row', () => {
  it('carries the symbol of the index it shows, and null where no index was recorded', () => {
    const card = recordedWorldCard(toSeries(rows('^N225', [['2026-12-22', 100], ['2026-12-23', 101]])));
    const asia = card.rows.find((row) => row.region === 'asia')!;
    expect([asia.index, asia.symbol, asia.change]).toEqual(['Nikkei 225', '^N225', '+1.0%']);
    const europe = card.rows.find((row) => row.region === 'europe')!;
    expect([europe.index, europe.symbol]).toEqual([null, null]);
  });
});

describe('regionLine', () => {
  const series = toSeries([...rows('^N225', [['2026-12-21', 99], ['2026-12-22', 100], ['2026-12-23', 101]]), ...rows('^GSPC', [['2026-12-22', 0], ['2026-12-23', 5000]])]);

  it('is the recorded closes, oldest first, cut to the days asked for', () => {
    expect(regionLine(series, '^N225')).toEqual({ symbol: '^N225', closes: [99, 100, 101], from: '2026-12-21', to: '2026-12-23' });
    expect(regionLine(series, '^N225', 1)).toEqual({ symbol: '^N225', closes: [100, 101], from: '2026-12-22', to: '2026-12-23' });
  });

  it('starts at the last close on or before its first day, so a weekend there never shortens it', () => {
    // 30 days back from Tue 22 Dec is Sun 22 Nov: the line starts at Friday's close, not Monday's.
    const days = toSeries(rows('^N225', [['2026-11-19', 90], ['2026-11-20', 91], ['2026-11-23', 92], ['2026-12-21', 99], ['2026-12-22', 100]]));
    expect(regionLine(days, '^N225')).toMatchObject({ closes: [91, 92, 99, 100], from: '2026-11-20' });
  });

  it('is null, never a flat or made-up line, with fewer than two good closes or no series', () => {
    expect(regionLine(series, '^GSPC')).toBeNull();
    expect(regionLine(series, '^STOXX')).toBeNull();
  });
});

describe('readRecordedCloses, asked further back', () => {
  it('reads from the window asked for, and keeps it apart from the fortnight read of the same symbols', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => new Response('[]'));
    await readRecordedCloses(['^N225'], NOW, fetchImpl, URL_, KEY, 50);
    expect((fetchImpl.mock.calls[0] as [string])[0]).toContain('session_date=gte.2026-11-04');
    await readRecordedCloses(['^N225'], NOW, fetchImpl, URL_, KEY);
    expect((fetchImpl.mock.calls[1] as [string])[0]).toContain('session_date=gte.2026-12-10');
    // Both are kept: asking either again costs nothing.
    await readRecordedCloses(['^N225'], NOW + 60_000, fetchImpl, URL_, KEY, 50);
    await readRecordedCloses(['^N225'], NOW + 60_000, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('drops a kept read once it is too old to hand back, so the kept reads do not pile up', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => new Response('[]'));
    await readRecordedCloses(['^N225'], NOW, fetchImpl, URL_, KEY);
    await readRecordedCloses(['^GSPC'], NOW, fetchImpl, URL_, KEY);
    expect(recordedClosesKeptForTests()).toBe(2);
    await readRecordedCloses(['^AXJO'], NOW + 16 * 60_000, fetchImpl, URL_, KEY);
    expect(recordedClosesKeptForTests()).toBe(1);
  });
});
