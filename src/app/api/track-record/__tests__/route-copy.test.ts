/**
 * Track Record from its second copy, kept in the site's own cache for when the shared store gives nothing. Here that
 * cache is a small stand-in that does what Next's does: finds a copy by the function's text and key, gives an old one at once, works the new one out behind it,
 * and keeps the old one when that fails.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  client: null as unknown,
  publicClient: null as unknown,
  /** The shared store: 'silent' misses every read and keeps nothing. 'none' is a site without one. */
  store: 'silent' as 'silent' | 'none',
  memory: new Map<string, string>(),
  copies: new Map<string, { value: string; at: number }>(),
  behind: [] as Promise<unknown>[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => hoisted.client,
  createSupabasePublicClient: () => hoisted.publicClient,
}));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 100, retryAfterSec: 0 }) }));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (work: () => Promise<unknown>) => void hoisted.behind.push(work()),
}));
vi.mock('@/lib/cache', () => ({
  sharedStoreConfigured: () => hoisted.store === 'silent',
  cacheGet: async (key: string) => (hoisted.store === 'none' ? JSON.parse(hoisted.memory.get(key) ?? 'null') : null),
  cacheSet: async (key: string, value: unknown) => {
    if (hoisted.store === 'none') hoisted.memory.set(key, JSON.stringify(value));
    return hoisted.store === 'none';
  },
}));
vi.mock('next/cache', () => ({
  unstable_cache: (work: () => Promise<unknown>, parts: string[], { revalidate }: { revalidate: number }) => async () => {
    const key = `${work.toString()}-${parts.join(',')}`;
    const measured = async () => {
      const value = await work();
      hoisted.copies.set(key, { value: JSON.stringify(value), at: Date.now() });
      return value;
    };
    const copy = hoisted.copies.get(key);
    if (!copy) return measured();
    if (Date.now() - copy.at >= revalidate * 1000) hoisted.behind.push(measured().catch(() => null));
    return JSON.parse(copy.value);
  },
}));

import { GET } from '../route';

interface Reply { ok: boolean; provenance?: string; totalOutcomes?: number; measuredAt?: string; flags?: { symbol: string }[]; scoreTest?: { passMark: string } }
const ask = async (query = '') => {
  const response = await GET(new NextRequest(`http://localhost/api/track-record${query}`));
  return { status: response.status, body: (await response.json()) as Reply };
};
const at = (iso: string) => vi.setSystemTime(new Date(iso));

const outcomes = (count: number) => Array.from({ length: count }, (_, i) => ({
  symbol: `S${i}`, signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', signal_score: 92, entry_price: 12.5,
  return_1d: 1, return_5d: 2, return_20d: i % 3 ? 4 : -2, return_60d: null, scan_return_20d: 1, index_return_20d: 2,
  signal_candle_time: `2026-09-${String((i % 28) + 1).padStart(2, '0')}T14:30:00+00:00`,
}));
type Page = { data: unknown[] | null; error: unknown };
const table = (answer: (from: number, to: number) => Promise<Page>) => {
  const range = vi.fn(answer);
  const chain = { select: () => chain, order: () => chain, range };
  return { from: () => chain, range };
};
const holding = (rows: unknown[]) => table(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
/** The reader's own client. Nothing here may be read with it, as the copy is given to everybody. */
const readersOwn = () => table(async () => { throw new Error("read with a reader's own sign-in"); });

describe('GET /api/track-record from its second copy', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-23T22:00:00Z');
    hoisted.client = readersOwn();
  });
  afterEach(() => {
    Object.assign(hoisted, { client: null, publicClient: null, store: 'silent', behind: [] });
    hoisted.memory.clear();
    hoisted.copies.clear();
    vi.useRealTimers();
  });

  it('measures once, then gives every reader that record, figure for figure and with its date', async () => {
    const rows = holding(outcomes(2350));
    hoisted.publicClient = rows;
    const first = await ask();
    expect(first).toMatchObject({ status: 200, body: { provenance: 'measured', totalOutcomes: 2350, measuredAt: '2026-12-23T22:00:00.000Z' } });
    const reads = rows.range.mock.calls.length;
    at('2026-12-23T22:03:00Z');
    expect(await ask()).toEqual(first);
    expect(rows.range).toHaveBeenCalledTimes(reads);
  });

  it('gives an old record at once with its own date, and the new one is there for the next reader', async () => {
    hoisted.publicClient = holding(outcomes(2));
    await ask();
    at('2026-12-26T09:00:00Z');
    let arrive = () => {};
    const slow = new Promise<void>((resolve) => { arrive = resolve; });
    hoisted.publicClient = table(async () => { await slow; return { data: outcomes(3), error: null }; });
    // The table has not answered yet, and the reader already has the record.
    expect((await ask()).body).toMatchObject({ totalOutcomes: 2, measuredAt: '2026-12-23T22:00:00.000Z' });
    arrive();
    await Promise.all(hoisted.behind);
    expect((await ask()).body).toMatchObject({ totalOutcomes: 3, measuredAt: '2026-12-26T09:00:00.000Z' });
  });

  it('measures again whenever the record is five minutes old, as the nightly job expects', async () => {
    hoisted.publicClient = holding(outcomes(2));
    await ask();
    hoisted.publicClient = holding(outcomes(3));
    at('2026-12-23T22:05:00Z');
    await ask();
    await Promise.all(hoisted.behind);
    expect((await ask()).body).toMatchObject({ totalOutcomes: 3, measuredAt: '2026-12-23T22:05:00.000Z' });
  });

  const failures: [string, () => Promise<Page>][] = [
    ['throws', () => Promise.reject(new Error('connection reset'))],
    ['stops part way', async () => ({ data: null, error: { message: 'timeout' } })],
    ['comes back empty', async () => ({ data: [], error: null })],
  ];

  it.each(failures)('keeps the last good record when a new measurement %s', async (_how, answer) => {
    hoisted.publicClient = holding(outcomes(2));
    await ask();
    at('2026-12-24T22:00:00Z');
    hoisted.publicClient = table(answer);
    await ask();
    await Promise.all(hoisted.behind);
    expect((await ask()).body).toMatchObject({ totalOutcomes: 2, measuredAt: '2026-12-23T22:00:00.000Z' });
  });

  it.each(failures)('never keeps a first measurement that %s, and reads the table for it only once', async (how, answer) => {
    const rows = table(answer);
    hoisted.publicClient = rows;
    const { status, body } = await ask();
    if (how === 'comes back empty') expect({ status, provenance: body.provenance }).toEqual({ status: 200, provenance: 'empty' });
    else expect({ status, body }).toMatchObject({ status: 500, body: { ok: false } });
    expect(body.measuredAt === undefined).toBe(status === 500);
    expect(rows.range).toHaveBeenCalledTimes(1);
    expect(hoisted.copies.size).toBe(0);
    hoisted.publicClient = holding(outcomes(2));
    expect((await ask()).body).toMatchObject({ provenance: 'measured', totalOutcomes: 2 });
  });

  it('gives the flags behind a bar from the same copy', async () => {
    hoisted.publicClient = holding(outcomes(4));
    await ask();
    hoisted.publicClient = table(async () => { throw new Error('read again'); });
    const { body } = await ask('?band=90%20and%20over');
    expect(body.flags).toHaveLength(4);
    expect((await ask('?band=75%20to%2079')).body.flags).toEqual([]);
  });

  it('on a site with no shared store, a new server learns the verdict from the copy', async () => {
    hoisted.store = 'none';
    hoisted.publicClient = holding(outcomes(40));
    const first = await ask();
    // Another server: nothing in its own memory, and the same site cache.
    hoisted.memory.clear();
    hoisted.publicClient = table(async () => { throw new Error('read again'); });
    expect(await ask()).toEqual(first);
    expect((await ask('?mark=1')).body).toEqual({ ok: true, mark: first.body.scoreTest!.passMark });
  });

  describe('the verdict for the label beside a score', () => {
    const mark = async () => (await ask('?mark=1')).body as unknown;
    /** From here, every read of the table is counted. */
    const watched = () => {
      const rows = holding(outcomes(40));
      hoisted.publicClient = rows;
      hoisted.client = rows;
      return rows.range;
    };

    it('comes from the second copy when the first is not there, and nothing is measured', async () => {
      hoisted.publicClient = holding(outcomes(40));
      const { body } = await ask();
      const reads = watched();
      expect(await mark()).toEqual({ ok: true, mark: body.scoreTest!.passMark });
      expect(reads).not.toHaveBeenCalled();
      expect(hoisted.behind).toEqual([]);
    });

    it('is null, so still a reading list, when there is no copy at all', async () => {
      const reads = watched();
      expect(await mark()).toEqual({ ok: true, mark: null });
      expect(reads).not.toHaveBeenCalled();
      expect(hoisted.behind).toEqual([]);
      // Asking did not leave an empty copy behind for Track Record.
      expect((await ask()).body.totalOutcomes).toBe(40);
    });

    it('still comes from an old copy without measuring again, and not from one over 30 days old', async () => {
      hoisted.publicClient = holding(outcomes(40));
      const { body } = await ask();
      const reads = watched();
      at('2027-01-20T22:00:00Z');
      expect(await mark()).toEqual({ ok: true, mark: body.scoreTest!.passMark });
      expect(reads).not.toHaveBeenCalled();
      expect(hoisted.behind).toEqual([]);
      at('2027-01-23T22:00:00Z');
      expect(await mark()).toEqual({ ok: true, mark: null });
      expect(reads).not.toHaveBeenCalled();
    });

    it('takes the first copy over the second, even when the first has no verdict', async () => {
      hoisted.store = 'none';
      hoisted.publicClient = holding(outcomes(40));
      expect((await ask()).body.scoreTest!.passMark).toBeTruthy();
      hoisted.memory.set('track-record:v4', JSON.stringify({ scoreTest: null }));
      expect(await mark()).toEqual({ ok: true, mark: null });
    });
  });
});
