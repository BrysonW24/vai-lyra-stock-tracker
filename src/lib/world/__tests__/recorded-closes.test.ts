/**
 * The recorded closes behind Home's World markets card when no board is stored: one small read-only
 * request to world_sessions, a failed read told apart from an empty one, and a card in which every
 * row is a finished close with its own day - never trading.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readRecordedCloses, resetRecordedClosesForTests, toSeries } from '@/lib/world/stored';
import { recordedWorldCard, sessionLabel, tileDay, WORLD_CARD_INDEX_SYMBOLS } from '@/lib/world/text';

const URL_ = 'https://db.example.supabase.co';
const KEY = 'anon-key';
const NOW = Date.parse('2026-12-18T16:07:00Z'); // 3:07 am Sydney, 19 Dec

const rows = (symbol: string, closes: [string, number][]) => closes.map(([session_date, close]) => ({ symbol, session_date, close }));

beforeEach(() => resetRecordedClosesForTests());

describe('readRecordedCloses', () => {
  it('says unconfigured without a database (Solo), and asks nothing', async () => {
    const fetchImpl = vi.fn();
    expect(await readRecordedCloses(['^N225'], NOW, fetchImpl, undefined, undefined)).toEqual({ status: 'unconfigured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('makes one GET for the asked symbols over two weeks, and never writes', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(rows('^N225', [['2026-12-17', 100], ['2026-12-18', 102]]))));
    const result = await readRecordedCloses(['^N225', '^GSPC'], NOW, fetchImpl, URL_, KEY);
    expect(result.status).toBe('ok');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url.startsWith(`${URL_}/rest/v1/world_sessions?`)).toBe(true);
    expect(decodeURIComponent(url)).toContain('symbol=in.("^N225","^GSPC")');
    expect(url).toContain('session_date=gte.2026-12-04');
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.body).toBeUndefined();
  });

  it('calls a refused or broken read failed, never empty', async () => {
    expect(await readRecordedCloses(['^N225'], NOW, vi.fn().mockResolvedValue(new Response('no', { status: 500 })), URL_, KEY)).toEqual({ status: 'failed' });
    expect(await readRecordedCloses(['^N225'], NOW, vi.fn().mockRejectedValue(new Error('down')), URL_, KEY)).toEqual({ status: 'failed' });
    expect(await readRecordedCloses(['^N225'], NOW, vi.fn().mockResolvedValue(new Response('{"not":"rows"}')), URL_, KEY)).toEqual({ status: 'failed' });
  });

  it('keeps a good read for fifteen minutes, and asks again after', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => new Response('[]'));
    await readRecordedCloses(['^N225'], NOW, fetchImpl, URL_, KEY);
    await readRecordedCloses(['^N225'], NOW + 14 * 60_000, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await readRecordedCloses(['^N225'], NOW + 16 * 60_000, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('recordedWorldCard', () => {
  const series = toSeries([
    ...rows('^N225', [['2026-12-17', 50_000], ['2026-12-18', 48_100]]),
    // KOSPI has an older newest day, so Nikkei (the region's newest) is the one shown.
    ...rows('^KS11', [['2026-12-16', 2_500], ['2026-12-17', 2_550]]),
    ...rows('^GSPC', [['2026-12-16', 6_000], ['2026-12-17', 6_018]]),
    ...rows('^AXJO', [['2026-12-17', 8_000], ['2026-12-18', 8_000]]),
  ]);

  it('gives each region its own recorded day and change, never trading', () => {
    const card = recordedWorldCard(series);
    expect(card.rows.map((row) => [row.label, row.index, row.change, row.tone, row.trading, row.day])).toEqual([
      ['Asia', 'Nikkei 225', '-3.8%', 'down', false, `${sessionLabel('2026-12-18')} close`],
      ['Europe', null, null, 'flat', false, 'No index close recorded'],
      ['United States', 'S&P 500', '+0.3%', 'up', false, `${sessionLabel('2026-12-17')} close`],
      ['Australia', 'ASX 200', '0.0%', 'flat', false, `${sessionLabel('2026-12-18')} close`],
    ]);
    // Whatever the time, a recorded row never reads as trading.
    for (const row of card.rows) expect(tileDay(row, new Date(NOW + 3_600_000).toISOString(), NOW, null)).not.toBe('Now');
  });

  it("keeps a region's other indexes, each with its own day", () => {
    const [asia, europe, us] = recordedWorldCard(series).rows;
    expect(asia!.rest).toEqual([{ name: 'KOSPI', change: '+2.0%', tone: 'up', session: '2026-12-17' }]);
    expect(europe!.rest).toBeUndefined();
    expect(us!.rest).toEqual([]);
  });

  it('asks only for the regions’ indices, not the macro gauges, stocks or funds', () => {
    expect(WORLD_CARD_INDEX_SYMBOLS).toContain('^N225');
    expect(WORLD_CARD_INDEX_SYMBOLS).toContain('^AXJO');
    expect(WORLD_CARD_INDEX_SYMBOLS).not.toContain('^VIX');
    expect(WORLD_CARD_INDEX_SYMBOLS.length).toBeLessThan(40);
  });
});
