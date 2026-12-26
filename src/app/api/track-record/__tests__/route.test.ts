/**
 * Contract of /api/track-record - the measured-performance surface. Two paths matter:
 * with no Supabase env it must serve an honest EMPTY record (never a decorative win rate),
 * and with real rows it must return the deterministic aggregate the UI trusts. The route is
 * also the enforcement point for "no history -> say so", so both are pinned here.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ client: null as unknown, publicClient: null as unknown }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => hoisted.client,
  createSupabasePublicClient: () => hoisted.publicClient,
}));

// after() needs a request scope; here its work is started at once and kept, so a test can see it and wait for it.
const afterwards = vi.hoisted(() => ({ work: [] as Promise<unknown>[] }));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (work: () => Promise<unknown>) => void afterwards.work.push(work()),
}));

// Rate limiter degrades to in-memory allow in tests; keep it out of the way.
vi.mock('@/lib/ratelimit', () => ({
  rateLimitShared: async () => ({ allowed: true, remaining: 100, retryAfterSec: 0 }),
}));

import { resetCacheForTests } from '@/lib/cache';
import { GET } from '../route';

function request(): NextRequest {
  return new NextRequest('http://localhost/api/track-record');
}

/**
 * A Supabase-like client that behaves like PostgREST where it matters here: it serves the
 * requested `.range()`, and never more than `cap` rows in one response whatever was asked for.
 */
function clientWithRows(rows: unknown[], cap = 1000) {
  const chain = {
    select: () => chain,
    order: () => chain,
    range: (from: number, to: number) => Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null }),
  };
  return { from: () => chain };
}

describe('GET /api/track-record', () => {
  afterEach(() => {
    hoisted.client = null;
    hoisted.publicClient = null;
    afterwards.work = [];
    vi.useRealTimers();
    resetCacheForTests();
  });

  describe('the last good answer', () => {
    interface Kept { ok: boolean; totalOutcomes: number; measuredAt: string }
    const outcomes = (count: number) => Array.from({ length: count }, (_, i) => ({
      symbol: `S${i}`, signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', signal_score: 80, return_1d: 1, return_5d: null, return_20d: null, return_60d: null,
      signal_candle_time: '2026-12-22T14:30:00+00:00',
    }));
    const failing = (answer: () => Promise<unknown>) => {
      const chain = { select: () => chain, order: () => chain, range: answer };
      return { from: () => chain };
    };
    const at = (iso: string) => vi.setSystemTime(new Date(iso));
    const ask = async () => (await (await GET(request())).json()) as Kept;
    /** Measured with two results at 10:00pm UTC. The reader's own client then fails, so only the kept answer can answer. */
    const measuredLastNight = async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at('2026-12-23T22:00:00Z');
      hoisted.client = clientWithRows(outcomes(2));
      const first = await ask();
      hoisted.client = failing(() => Promise.reject(new Error('the reader waited for the table')));
      return first;
    };

    it('is given at once with its date, however long nobody looked, and the new one is there for the next reader', async () => {
      expect(await measuredLastNight()).toMatchObject({ totalOutcomes: 2, measuredAt: '2026-12-23T22:00:00.000Z' });
      at('2026-12-26T09:00:00Z');
      let arrive = () => {};
      const slow = new Promise<void>((resolve) => { arrive = resolve; });
      hoisted.publicClient = failing(async () => { await slow; return { data: outcomes(3), error: null }; });

      // The table has not answered yet, and the reader already has the record.
      expect(await ask()).toMatchObject({ ok: true, totalOutcomes: 2, measuredAt: '2026-12-23T22:00:00.000Z' });
      arrive();
      await Promise.all(afterwards.work);
      expect(await ask()).toMatchObject({ ok: true, totalOutcomes: 3, measuredAt: '2026-12-26T09:00:00.000Z' });
    });

    it('is not measured again within five minutes, and is by one reader only after that', async () => {
      await measuredLastNight();
      const client = clientWithRows(outcomes(3));
      const from = vi.spyOn(client, 'from');
      hoisted.publicClient = client;
      at('2026-12-23T22:04:59Z');
      await ask();
      expect(from).not.toHaveBeenCalled();
      at('2026-12-23T22:05:00Z');
      await ask();
      await ask();
      await Promise.all(afterwards.work);
      expect(from).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['throws', () => Promise.reject(new Error('connection reset'))],
      ['stops part way', () => Promise.resolve({ data: null, error: { message: 'timeout' } })],
      ['comes back empty', () => Promise.resolve({ data: [], error: null })],
    ])('stays when the new measurement %s, and is measured again a minute later', async (_how, answer) => {
      const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await measuredLastNight();
      at('2026-12-24T22:00:00Z');
      hoisted.publicClient = failing(answer as () => Promise<unknown>);
      await ask();
      await Promise.all(afterwards.work);
      hoisted.publicClient = clientWithRows(outcomes(3));
      at('2026-12-24T22:01:00Z');
      expect(await ask()).toMatchObject({ ok: true, totalOutcomes: 2, measuredAt: '2026-12-23T22:00:00.000Z' });
      await Promise.all(afterwards.work);
      expect(await ask()).toMatchObject({ ok: true, totalOutcomes: 3, measuredAt: '2026-12-24T22:01:00.000Z' });
      quiet.mockRestore();
    });
  });

  it('reads the table once, then answers from the cache', async () => {
    const client = clientWithRows([
      { symbol: 'AAAA', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 5, signal_candle_time: '2026-07-10T00:00:00Z' },
    ]);
    const from = vi.spyOn(client, 'from');
    hoisted.client = client;
    const first = await (await GET(request())).json();
    const second = await (await GET(request())).json();
    expect(second).toEqual(first);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it('never caches a failed read', async () => {
    const chain = {
      select: () => chain,
      order: () => chain,
      range: () => Promise.resolve({ data: null, error: { message: 'boom' } }),
    };
    hoisted.client = { from: () => chain };
    expect((await GET(request())).status).toBe(500);
    hoisted.client = clientWithRows([
      { symbol: 'AAAA', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 5, signal_candle_time: '2026-07-10T00:00:00Z' },
    ]);
    expect(((await (await GET(request())).json()) as { provenance: string }).provenance).toBe('measured');
  });

  it('serves an honest EMPTY record when Supabase is not configured', async () => {
    hoisted.client = null;
    const res = await GET(request());
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; demo?: boolean; provenance: string; groups: unknown[] };
    expect(data.ok).toBe(true);
    expect(data.demo).toBe(true);
    expect(data.provenance).toBe('empty');
    expect(data.groups).toEqual([]);
  });

  it('aggregates real rows into measured per-status stats with the friction-floor win rate', async () => {
    hoisted.client = clientWithRows([
      // strong_setup: +5 win, +0.1 below floor (not a win), -2 loss => 1/3 clears 0.3%
      { symbol: 'AAAA', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 5, signal_candle_time: '2026-07-10T00:00:00Z' },
      { symbol: 'BBBB', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 0.1, signal_candle_time: '2026-07-11T00:00:00Z' },
      { symbol: 'CCCC', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: -2, signal_candle_time: '2026-07-12T00:00:00Z' },
    ]);
    const res = await GET(request());
    const data = (await res.json()) as {
      provenance: string;
      totalOutcomes: number;
      window: { from: string; to: string } | null;
      groups: { signalStatus: string; horizons: { horizon: string; n: number; winRatePct: number | null }[] }[];
    };
    expect(data.provenance).toBe('measured');
    expect(data.totalOutcomes).toBe(3);
    expect(data.window).toEqual({ from: '2026-07-10', to: '2026-07-12' });
    const h20 = data.groups[0].horizons.find((h) => h.horizon === '20d')!;
    expect(h20.n).toBe(3);
    expect(h20.winRatePct).toBeCloseTo(33.333, 2); // 1 of 3 beats the 0.3% floor
  });

  describe('the status groups', () => {
    interface Reply { provenance: string; totalOutcomes: number; signalTypes: string[]; window: { from: string; to: string }; groups: { signalStatus: string; totalRows: number; newest: string; oldest: string; horizons: { horizon: string; n: number; winRatePct: number | null }[] }[]; scoreTest: { bands: { signalStatus: string; setups: number }[] } }
    const flagged = (symbol: string, day: number, hour: number, return_20d: number | null, signal_status = 'strong_setup') => ({
      symbol, signal_type: 'momentum_recovery_v1', signal_status, signal_score: 80, return_1d: null, return_5d: null, return_20d, return_60d: null,
      signal_candle_time: new Date(Date.UTC(2026, 5, 15 + day, hour, 30)).toISOString().replace('.000Z', '+00:00'),
    });
    const read = async (rows: unknown[]) => {
      hoisted.client = clientWithRows(rows);
      return (await (await GET(request())).json()) as Reply;
    };

    it('count a stock once in four weeks, at its first signal, exactly as the test above them does', async () => {
      const data = await read([
        // Six hours in one day: the first fell, the rest rose. One setup, and it fell.
        ...[14, 15, 16, 17, 18, 19].map((hour) => flagged('AAAA', 0, hour, hour === 14 ? -2 : 5)),
        // Five weeks on, a new setup. Two more stocks, one of them also on the watchlist.
        flagged('AAAA', 35, 14, 6), flagged('BBBB', 3, 14, 4), flagged('CCCC', 4, 14, -1), flagged('BBBB', 1, 14, 2, 'watchlist_setup'),
      ]);
      const strong = data.groups.find((group) => group.signalStatus === 'strong_setup')!;
      expect(strong.totalRows).toBe(4);
      expect(strong.horizons.find((row) => row.horizon === '20d')).toMatchObject({ n: 4, winRatePct: 50 });
      expect(data.groups.map((group) => [group.signalStatus, group.totalRows]).sort()).toEqual(data.scoreTest.bands.map((band) => [band.signalStatus, band.setups]).sort());
      // The record itself is still every signal.
      expect(data).toMatchObject({ provenance: 'measured', totalOutcomes: 10, window: { from: '2026-06-15', to: '2026-07-20' }, signalTypes: ['momentum_recovery_v1'] });
    });

    it('keep the dates of all their signals, so a record flagged today never looks weeks old', async () => {
      const data = await read(Array.from({ length: 21 }, (_, day) => flagged('AAAA', day, 14, null)));
      expect(data.groups).toHaveLength(1);
      expect(data.groups[0]).toMatchObject({ totalRows: 1, oldest: '2026-06-15', newest: '2026-07-05' });
    });
  });

  it('compares each setup with its yardsticks, counting it once', async () => {
    const hour = (h: number) => ({
      symbol: 'NVDA', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 4, scan_return_20d: 1, index_return_20d: 2,
      signal_candle_time: `2026-07-10T${String(h).padStart(2, '0')}:30:00Z`,
    });
    hoisted.client = clientWithRows([hour(14), hour(15), hour(16)]);
    const data = (await (await GET(request())).json()) as { totalOutcomes: number; scoreTest: { passMark: string; bands: { setups: number; horizons: { horizon: string; scan: { n: number; yardstickPct: number } | null }[] }[] } };
    expect(data.totalOutcomes).toBe(3);
    expect(data.scoreTest.bands[0].setups).toBe(1);
    expect(data.scoreTest.bands[0].horizons.find((h) => h.horizon === '20d')!.scan).toMatchObject({ n: 1, yardstickPct: 1 });
    expect(data.scoreTest.passMark).toBe('too_early');
  });

  it('groups the flags by the score each one carried, and asks the database for that score', async () => {
    const asked: string[] = [];
    const flag = (symbol: string, signal_score: number, return_20d: number | null) => ({
      symbol, signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', signal_score, return_20d, scan_return_20d: 1, signal_candle_time: '2026-07-10T14:30:00+00:00',
    });
    const client = clientWithRows([flag('AAAA', 92, 5), flag('BBBB', 78, -2), flag('CCCC', 77.5, 3)]);
    const chain = client.from();
    hoisted.client = { from: () => ({ ...chain, select: (names: string) => { asked.push(names); return chain; } }) };
    const data = (await (await GET(request())).json()) as { calibration: { bands: { label: string; paid: number; measured: number }[] } };
    expect(asked[0]!.split(', ')).toContain('signal_score');
    expect(data.calibration.bands.map(({ label, paid, measured }) => [label, paid, measured])).toEqual([['90 and over', 1, 1], ['75 to 79', 1, 2]]);
  });

  it('still answers when migration 124 is not applied: the record, with nothing to compare', async () => {
    const rows = [{ symbol: 'NVDA', signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 4, signal_candle_time: '2026-07-10T14:30:00Z' }];
    const asked: string[] = [];
    let columns = '';
    const chain = {
      select: (names: string) => { columns = names; asked.push(names); return chain; },
      order: () => chain,
      range: () => Promise.resolve(columns.includes('scan_return_1d')
        ? { data: null, error: { code: '42703', message: 'column signal_outcomes.scan_return_1d does not exist' } }
        : { data: rows, error: null }),
    };
    hoisted.client = { from: () => chain };
    const res = await GET(request());
    expect(res.status).toBe(200);
    const data = (await res.json()) as { totalOutcomes: number; scoreTest: { bands: { horizons: { scan: unknown; index: unknown }[] }[] } };
    expect(asked).toHaveLength(2);
    expect(data.totalOutcomes).toBe(1);
    expect(data.scoreTest.bands[0].horizons.every((h) => h.scan === null && h.index === null)).toBe(true);
  });

  it('reads past 50,000 rows, the paging helper\'s usual budget, instead of answering 500', async () => {
    hoisted.client = clientWithRows(Array.from({ length: 50_500 }, () => ({ signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', return_20d: 1, signal_candle_time: '2026-07-10T00:00:00Z' })));
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect((await response.json()).totalOutcomes).toBe(50_500);
  });

  it('builds the record from EVERY outcome, not the first 1000 the API will return in one response', async () => {
    // The route used to ask for 5000 rows in one request. PostgREST answered with 1000 and a 200,
    // and the "all-time" record was published from 1000 of 1,587 rows. Nothing errored.
    const rows = Array.from({ length: 1587 }, (_, i) => ({
      signal_type: 'momentum_recovery_v1',
      signal_status: 'strong_setup',
      return_20d: 1,
      signal_candle_time: new Date(Date.UTC(2026, 5, 16) + i * 3_600_000).toISOString(),
    }));
    hoisted.client = clientWithRows(rows);
    const data = (await (await GET(request())).json()) as { totalOutcomes: number; window: { from: string; to: string } };
    expect(data.totalOutcomes).toBe(1587);
    expect(data.window.from).toBe('2026-06-16'); // the whole history, back to the first labelled signal
  });

  // A failed read must never read as "Not measured yet": that is a claim about the record. It answers
  // 500 (not a crash, and no record), so the page shows its could-not-load state.
  it('answers 500 with no record when the read throws', async () => {
    const chain = {
      select: () => chain,
      order: () => chain,
      range: () => Promise.reject(new Error('connection reset')),
    };
    hoisted.client = { from: () => chain };
    const res = await GET(request());
    expect(res.status).toBe(500);
    const data = (await res.json()) as { ok: boolean; provenance?: string; groups?: unknown };
    expect(data.ok).toBe(false);
    expect(data.provenance).toBeUndefined();
    expect(data.groups).toBeUndefined();
  });

  it('answers 500 when the paged read stops part way, never a partial or empty record', async () => {
    const rows = Array.from({ length: 1500 }, (_, i) => ({
      signal_type: 'momentum_recovery_v1',
      signal_status: 'strong_setup',
      return_20d: 1,
      signal_candle_time: `2026-07-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
    }));
    // The first page arrives, the second fails: the read is incomplete.
    const chain = {
      select: () => chain,
      order: () => chain,
      range: (from: number, to: number) =>
        Promise.resolve(from === 0 ? { data: rows.slice(from, to + 1), error: null } : { data: null, error: { message: 'timeout' } }),
    };
    hoisted.client = { from: () => chain };
    const res = await GET(request());
    expect(res.status).toBe(500);
    const data = (await res.json()) as { ok: boolean; totalOutcomes?: number };
    expect(data.ok).toBe(false);
    expect(data.totalOutcomes).toBeUndefined();
  });

  describe('every Strong idea against the fund', () => {
    interface Proof { from: string; to: string; ideas: number; compared: number; waiting: number; finished: { symbol: string; day: string; pickPct: number; fundPct: number }[]; running: { symbol: string; day: string; endsOn: string }[]; noFund: { symbol: string; day: string }[]; raisedChecked: boolean; mayClaim: boolean }
    interface Answer { provenance: string; proof: Proof | null; scoreTest: { bands: { signalStatus: string; horizons: { horizon: string; index: { n: number; differencePct: number } | null }[] }[] } }
    const idea = (symbol: string, day: string, return_20d: number | null, index_return_20d: number | null, more = {}) => ({
      symbol, signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', signal_score: 82, entry_price: 41.2, return_1d: 0.4, return_5d: 1.1, return_20d, return_60d: null,
      scan_return_20d: index_return_20d === null ? null : 1.5, index_return_20d, signal_candle_time: `${day}T14:30:00+00:00`, ...more,
    });
    const ROWS = [
      idea('NVDA', '2026-12-14', null, null),
      idea('AMD', '2026-10-06', -3.7, 1.2),
      // The same stock flagged again the next day is the same idea.
      idea('AMD', '2026-10-07', -9, 1.2),
      idea('MSFT', '2026-09-09', 10.3, 2),
      idea('TXN', '2026-09-10', 5, null),
      idea('KO', '2026-09-09', 30, 2, { signal_status: 'watchlist_setup', signal_score: 71 }),
    ];
    const ask = async () => (await (await GET(request())).json()) as Answer;
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-26T01:00:00Z'));
    });

    it('sends each one once with its day, its result after costs and the fund\'s, and leaves none out', async () => {
      hoisted.client = clientWithRows(ROWS);
      const { proof, scoreTest } = await ask();
      expect(proof).toMatchObject({ from: '2026-09-09', to: '2026-10-06', ideas: 4, compared: 2, waiting: 1, mayClaim: false });
      expect(proof!.finished.map(({ symbol, day, fundPct }) => [symbol, day, fundPct])).toEqual([['AMD', '2026-10-06', 1.2], ['MSFT', '2026-09-09', 2]]);
      expect(proof!.finished[0].pickPct).toBeCloseTo(-4, 6);
      expect(proof!.finished[1].pickPct).toBeCloseTo(10, 6);
      expect(proof!.running).toMatchObject([{ symbol: 'NVDA', day: '2026-12-14' }]);
      expect(proof!.noFund).toEqual([{ symbol: 'TXN', day: '2026-09-10' }]);
      // The market test's own count and gap, idea for idea.
      const month = scoreTest.bands.find((band) => band.signalStatus === 'strong_setup')!.horizons.find((row) => row.horizon === '20d')!;
      expect(month.index!.n).toBe(proof!.compared);
      expect(month.index!.differencePct).toBeCloseTo(proof!.finished.reduce((sum, one) => sum + one.pickPct - one.fundPct, 0) / proof!.compared, 6);
    });

    it('never says every flag was counted, as the flags themselves are not read', async () => {
      hoisted.client = clientWithRows(ROWS);
      expect((await ask()).proof!.raisedChecked).toBe(false);
    });

    it('gives the next reader the same ideas from the kept answer', async () => {
      hoisted.client = clientWithRows(ROWS);
      const first = await ask();
      hoisted.client = { from: () => { throw new Error('read again'); } };
      expect(await ask()).toEqual(first);
    });

    it('sends none, and the rest of the record, when the fund figures cannot be read', async () => {
      let columns = '';
      const chain = {
        select: (names: string) => { columns = names; return chain; },
        order: () => chain,
        range: () => Promise.resolve(columns.includes('index_return_20d')
          ? { data: null, error: { code: '42703', message: 'column signal_outcomes.index_return_20d does not exist' } }
          : { data: ROWS.map(({ index_return_20d: _fund, scan_return_20d: _scan, entry_price: _price, ...row }) => row), error: null }),
      };
      hoisted.client = { from: () => chain };
      expect(await ask()).toMatchObject({ provenance: 'measured', proof: null });
    });
  });

  describe('?band=, the flags behind one bar', () => {
    const row = (symbol: string, signal_score: number, more = {}) => ({
      symbol, signal_type: 'momentum_recovery_v1', signal_status: 'strong_setup', signal_score, return_20d: 4, scan_return_20d: 1, entry_price: 12.5, signal_candle_time: '2026-09-10T14:30:00+00:00', ...more,
    });
    const band = async (label: string) => {
      const response = await GET(new NextRequest(`http://localhost/api/track-record?band=${encodeURIComponent(label)}`));
      return { status: response.status, body: (await response.json()) as { ok: boolean; flags?: { symbol: string }[]; totalOutcomes?: number } };
    };

    it('gives that band only, and serves it from the record already measured', async () => {
      hoisted.client = clientWithRows([row('AAA', 92), row('BBB', 77, { entry_price: null })]);
      const record = (await (await GET(request())).json()) as Record<string, unknown>;
      // The record every signal list reads does not carry the flags.
      expect(record).not.toHaveProperty('flags');
      hoisted.client = { from: () => { throw new Error('read again'); } };
      expect((await band('90 and over')).body).toEqual({ ok: true, flags: [{ symbol: 'AAA', day: '2026-09-10', price: 12.5, returnPct: 4, averagePct: 1 }] });
      expect((await band('75 to 79')).body.flags).toEqual([{ symbol: 'BBB', day: '2026-09-10', price: null, returnPct: 4, averagePct: 1 }]);
      expect((await band('85 to 89')).body.flags).toEqual([]);
    });

    it('measures when nothing is kept, and says so when it cannot', async () => {
      hoisted.client = clientWithRows([row('AAA', 92)]);
      expect((await band('90 and over')).body.flags).toHaveLength(1);
      resetCacheForTests();
      hoisted.client = { from: () => { throw new Error('down'); } };
      expect((await band('90 and over')).status).toBe(500);
    });

    it('turns away a band it does not have, and has no flags in Solo', async () => {
      expect((await band('everything')).status).toBe(400);
      expect((await band('90 and over')).body).toEqual({ ok: true, demo: true, flags: [] });
    });
  });
});
