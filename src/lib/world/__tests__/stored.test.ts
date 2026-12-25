import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readWorldSnapshot } from '../fetch';
import { WORLD_INSTRUMENTS } from '../instruments';
import { isCurrent, readStoredSessions, readThemeSessions, resetStoredSessionsForTests, toSeries } from '../stored';

const nikkei = WORLD_INSTRUMENTS.find((i) => i.symbol === '^N225')!;
const yen = WORLD_INSTRUMENTS.find((i) => i.symbol === 'JPY=X')!;
const at = (iso: string) => Date.parse(iso);
const row = (symbol: string, session_date: string, close: number) => ({ symbol, session_date, close });

beforeEach(() => resetStoredSessionsForTests());

describe('isCurrent', () => {
  it('is false while the market is open, whatever is recorded', () => {
    expect(isCurrent(nikkei, '2026-12-04', at('2026-12-07T01:00:00Z'))).toBe(false); // 10:00 Tokyo, Monday
  });
  it('before the open, the previous weekday is current - across a weekend too', () => {
    expect(isCurrent(nikkei, '2026-12-04', at('2026-12-06T22:00:00Z'))).toBe(true); // 07:00 Tokyo, Monday
    expect(isCurrent(nikkei, '2026-12-03', at('2026-12-06T22:00:00Z'))).toBe(false);
  });
  it('after the close and settling time, only that day is current', () => {
    const evening = at('2026-12-07T08:00:00Z'); // 17:00 Tokyo
    expect(isCurrent(nikkei, '2026-12-07', evening)).toBe(true);
    expect(isCurrent(nikkei, '2026-12-04', evening)).toBe(false);
  });
  it('is never true for a market with no closing bell', () => {
    expect(isCurrent(yen, '2026-12-04', at('2026-12-06T12:00:00Z'))).toBe(false);
  });
});

describe('readStoredSessions', () => {
  it('pages past the 1,000-row limit', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => row(`S${i % 500}`, i < 500 ? '2026-12-03' : '2026-12-04', 10));
    const last = [row('LAST', '2026-12-03', 1), row('LAST', '2026-12-04', 2)];
    const impl = vi.fn(async (input: string | URL | Request) => {
      const offset = Number(new URL(String(input)).searchParams.get('offset'));
      return new Response(JSON.stringify(offset === 0 ? full : offset === 1000 ? last : []));
    });
    const series = await readStoredSessions(at('2026-12-07T00:00:00Z'), impl as typeof fetch, 'https://db.test', 'anon');
    expect(impl).toHaveBeenCalledTimes(7); // the first page, then six together
    expect(series.size).toBe(501);
    expect(series.get('LAST')!.latest).toBe('2026-12-04');
  });
  it('is empty without a database, or when the table is not there', async () => {
    const missing = vi.fn(async () => new Response('{}', { status: 404 }));
    expect((await readStoredSessions(0, missing as typeof fetch, undefined, undefined)).size).toBe(0);
    expect((await readStoredSessions(0, missing as typeof fetch, 'https://db.test', 'anon')).size).toBe(0);
  });
});

describe('readThemeSessions', () => {
  const now = at('2026-12-07T00:00:00Z');
  const ask = (impl: unknown, when = now) => readThemeSessions(when, impl as typeof fetch, 'https://db.test', 'anon');
  const down = () => vi.fn(async () => new Response('{}', { status: 503 }));
  const up = () => vi.fn(async (_address: string) => Response.json([row('NVDA', '2026-12-03', 100), row('NVDA', '2026-12-04', 90)]));

  it('asks for thirty days, and Home\'s two cards share the one read', async () => {
    const impl = up();
    const both = await Promise.all([ask(impl), ask(impl)]);
    expect(both.map(({ status }) => status)).toEqual(['new', 'new']);
    expect(impl).toHaveBeenCalledTimes(1);
    expect(new URL(impl.mock.calls[0]![0]).searchParams.get('session_date')).toBe('gte.2026-11-07');
  });

  it('gives the last good closes marked old when two tries are not answered, and failed with none', async () => {
    const impl = down();
    expect(await ask(impl)).toEqual({ status: 'failed' });
    expect(impl).toHaveBeenCalledTimes(2);
    await ask(up());
    const later = await ask(down(), now + 16 * 60_000);
    expect(later.status === 'old' && later.value.get('NVDA')?.latest).toBe('2026-12-04');
  });

  it('never takes an empty table for closes', async () => {
    expect(await ask(vi.fn(async () => Response.json([])))).toEqual({ status: 'failed' });
  });
});

describe('readWorldSnapshot with recorded sessions', () => {
  const stored = toSeries([row('^N225', '2026-12-03', 100), row('^N225', '2026-12-04', 97)]);
  const sunday = at('2026-12-06T22:00:00Z');

  it('takes the recorded close without asking the source, under its own date', async () => {
    const asked: string[] = [];
    const source = (async (input: string | URL | Request) => {
      asked.push(decodeURIComponent(String(input)));
      return new Response('{}', { status: 500 });
    }) as typeof fetch;
    const snapshot = await readWorldSnapshot(sunday, source, 5_000, async () => stored);
    const move = snapshot.moves.find((m) => m.symbol === '^N225')!;
    expect(move).toMatchObject({ session: '2026-12-04', change1d: -3, trading: false });
    expect(asked.some((u) => u.includes('^N225'))).toBe(false);
    expect(snapshot.recorded).toBe(1);
  });

  it('reads a theme-only name from the record, never live, and names none missing without one', async () => {
    const asked: string[] = [];
    const down = (async (input: string | URL | Request) => {
      asked.push(decodeURIComponent(String(input)));
      return new Response('{}', { status: 500 });
    }) as typeof fetch;
    const nvidia = toSeries([row('NVDA', '2026-12-03', 100), row('NVDA', '2026-12-04', 90)]);
    const snapshot = await readWorldSnapshot(sunday, down, 5_000, async () => nvidia);
    expect(snapshot.moves.map((m) => m.symbol)).toEqual(['NVDA']);
    expect(asked.some((u) => /NVDA|6954\.T/.test(u))).toBe(false);
    expect(snapshot.missing).not.toContain('Fanuc');
  });

  it('shows an older recorded close when the source fails, still dated', async () => {
    const down = (async () => new Response('{}', { status: 500 })) as typeof fetch;
    const wednesday = at('2026-12-09T01:00:00Z'); // Tokyo is open
    const snapshot = await readWorldSnapshot(wednesday, down, 5_000, async () => stored);
    expect(snapshot.moves.find((m) => m.symbol === '^N225')!.session).toBe('2026-12-04');
  });
});
