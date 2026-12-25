import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readWorldToday, resetWorldTodayForTests, type DayRow, type SummaryRow } from '../read';
import { row, summary } from './fixtures';

const NOW = Date.parse('2026-12-24T22:00:00Z');
/** A database that answers each question as PostgREST would: by day, by chart, a page at a time. */
const database = (summaries: SummaryRow[], days: DayRow[]) =>
  vi.fn(async (address: string | URL | Request) => {
    const url = new URL(String(address));
    if (url.pathname.endsWith('indicator_summaries')) return Response.json(summaries);
    const since = url.searchParams.get('as_of')?.slice(4);
    const ids = url.searchParams.get('chart_id')?.slice(4, -1).split(',');
    const from = Number(url.searchParams.get('offset') ?? 0);
    return Response.json(days.filter((day) => (!since || day.as_of >= since) && (!ids || ids.includes(day.chart_id))).slice(from, from + Number(url.searchParams.get('limit'))));
  });
const ask = (fetchImpl: unknown, ids = ['A', 'B'], now = NOW) => readWorldToday(now, fetchImpl as typeof fetch, 'https://db.test', 'key', ids);

beforeEach(resetWorldTodayForTests);

describe('the stored market charts', () => {
  it('says there is no database, that nothing is stored yet, or that the read failed: never an empty wall', async () => {
    expect(await readWorldToday(NOW, vi.fn(), undefined, undefined)).toEqual({ status: 'none' });
    expect(await ask(database([], []))).toEqual({ status: 'empty' });
    expect(await ask(vi.fn(async () => new Response('{}', { status: 500 })))).toEqual({ status: 'failed' });
    expect(await ask(vi.fn(async () => Response.json({ message: 'no such table' })))).toEqual({ status: 'failed' });
    expect(await ask(vi.fn(async () => { throw new Error('timeout'); }))).toEqual({ status: 'failed' });
  });

  it('fails as a whole when the days cannot be read after the summary was', async () => {
    const half = vi.fn(async (address: string) => (address.includes('indicator_summaries') ? Response.json([summary()]) : new Response('', { status: 503 })));
    expect(await ask(half)).toEqual({ status: 'failed' });
  });

  it('keeps each chart’s newest day, and finds the last figure of one that went quiet weeks ago', async () => {
    const read = await ask(database([summary()], [row('A', { as_of: '2026-12-23', close: 99 }), row('A'), row('B', { as_of: '2026-12-02', close: 7 })]));
    expect(read.status === 'ok' && [read.latest.rows.get('A')?.close, read.latest.rows.get('B')?.close]).toEqual([100, 7]);
  });

  it('reads every page, however many charts there are', async () => {
    const days = Array.from({ length: 1200 }, (_, i) => row(`C${i}`));
    const read = await ask(database([summary()], days), days.map((day) => day.chart_id));
    expect(read.status === 'ok' && read.latest.rows.size).toBe(1200);
  });

  it('gives the last full run as it stood, when too few charts arrived in the newest', async () => {
    const newest = summary({ as_of: '2026-12-25', current: 2, compiled_at: '2026-12-25T21:12:05Z' }, { enough_for_a_read: false });
    const late = row('A', { as_of: '2026-12-25', close: 101, written_at: '2026-12-25T21:12:00Z' });
    const read = await ask(database([newest, summary()], [late, row('A')]), ['A']);
    expect(read).toMatchObject({ status: 'ok', latest: { summary: { as_of: '2026-12-25' } }, full: { summary: { as_of: '2026-12-24' } } });
    expect(read.status === 'ok' && [read.latest.rows.get('A')?.close, read.full?.rows.get('A')?.close]).toEqual([101, 100]);
  });

  it('keeps a good read for ten minutes and a failed one not at all', async () => {
    const down = vi.fn(async () => new Response('', { status: 500 }));
    await ask(down);
    const up = database([summary()], [row('A'), row('B')]);
    expect((await ask(up)).status).toBe('ok');
    const asked = up.mock.calls.length;
    await ask(up, ['A', 'B'], NOW + 9 * 60_000);
    expect(up.mock.calls.length).toBe(asked);
    await ask(up, ['A', 'B'], NOW + 11 * 60_000);
    expect(up.mock.calls.length).toBeGreaterThan(asked);
  });

  it('asks a second time by itself when the first is not answered', async () => {
    const up = database([summary()], [row('A'), row('B')]);
    let first = true;
    const once = vi.fn(async (address: string) => {
      if (!first) return up(address);
      first = false;
      throw new Error('timeout');
    });
    const read = await ask(once);
    expect(read).toMatchObject({ status: 'ok' });
    expect(read).not.toHaveProperty('old');
  });

  it('gives the last good read marked old when a later one fails', async () => {
    await ask(database([summary()], [row('A'), row('B')]));
    const down = vi.fn(async () => new Response('', { status: 500 }));
    expect(await ask(down, ['A', 'B'], NOW + 11 * 60_000)).toMatchObject({ status: 'ok', old: true, latest: { summary: { as_of: '2026-12-24' } } });
  });

  it('still has the last good read after several failures, and lets it go only when the tables answer that they are empty', async () => {
    const down = vi.fn(async () => new Response('', { status: 503 }));
    await ask(database([summary()], [row('A'), row('B')]));
    for (const minutes of [11, 12, 13]) expect(await ask(down, ['A', 'B'], NOW + minutes * 60_000)).toMatchObject({ status: 'ok', old: true });
    expect(await ask(database([], []), ['A', 'B'], NOW + 14 * 60_000)).toEqual({ status: 'empty' });
    expect(await ask(down, ['A', 'B'], NOW + 15 * 60_000)).toEqual({ status: 'failed' });
  });
});
