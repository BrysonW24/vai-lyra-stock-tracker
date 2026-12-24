import hourFixtures from '../../../../../contracts/us-hour-fixtures.json';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '@/lib/env';
import { assessScan, expectedScanBar } from '../scanner';
import { GET } from '../route';

vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://test.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
const kept = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/lib/cache', () => ({
  cacheBackendStatus: () => 'memory',
  cacheGet: async (key: string) => kept.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => { kept.set(key, value); return true; },
}));

const now = Date.parse('2026-12-22T02:50:00Z');
const close = '2026-12-21T20:30:00+00:00';
const earlier = '2026-12-21T19:30:00Z';
const symbols = ['DELL', 'NVDA'];

function run() {
  return {
    status: 'success', timeframe: '1h', started_at: '2026-12-22T02:24:32Z', finished_at: '2026-12-22T02:27:58Z',
    tickers_scanned: 2, signals_created: 2,
    payload: {
      symbols_scanned: [...symbols], symbols_failed: [] as string[], symbols_not_scored: [] as string[],
      scan_coverage: {
        version: 1, universe: 'active_scan_tickers', listed_count: 2, scored_count: 2,
        price_only_count: 0, price_only_symbols: [] as string[],
      },
    },
  };
}

const roster = () => symbols.map((symbol) => ({
  symbol, country: 'US', scan_timeframe: '1h',
  stock_signals: [{ candle_time: close, signal_score: 0 as number | null }, { candle_time: earlier, signal_score: 99 }],
}));

describe('US scanner coverage', () => {
  it('can confirm a genuine zero and the same closing bars outside US hours', () => {
    expect(assessScan(run(), roster(), 2, now)).toMatchObject({
      status: 'current', scope: 'US_1h', verifiedScores: 2, enabled: 2, barAt: '2026-12-21T20:30:00.000Z',
    });
  });

  it('keeps empty sources and absent coverage unknown', () => {
    for (const result of [
      assessScan(null, roster(), 2, now),
      assessScan(run(), [], 0, now),
      assessScan({ ...run(), payload: null }, roster(), 2, now),
      assessScan(run(), roster().map((row) => ({ ...row, stock_signals: [] })), 2, now),
    ]) expect(result).toMatchObject({ status: 'missing', verifiedScores: null, barAt: null });
  });

  it('rejects hidden holes even when run totals are complete', () => {
    const rows = roster();
    rows[0].stock_signals[0].signal_score = null;
    expect(assessScan(run(), rows, 2, now).status).toBe('partial');
    rows[0].stock_signals.shift();
    expect(assessScan(run(), rows, 2, now).status).toBe('partial');
    rows[0].stock_signals = [];
    expect(assessScan(run(), rows, 2, now).status).toBe('partial');
    expect(assessScan(run(), roster(), 3, now).status).toBe('partial');
    const swapped = roster();
    swapped[0].symbol = 'MSFT';
    expect(assessScan(run(), swapped, 2, now).status).toBe('partial');
  });

  it('requires the complete run, including the worker exclusion lists', () => {
    const record = run();
    record.payload.symbols_failed = ['DELL'];
    expect(assessScan(record, roster(), 2, now).status).toBe('partial');
    record.payload.symbols_failed = [];
    record.payload.symbols_not_scored = ['DELL'];
    expect(assessScan(record, roster(), 2, now).status).toBe('partial');
  });

  it('counts a name that is priced but too new to score as covered, not missed', () => {
    const record = run();
    record.payload.symbols_scanned = ['NVDA'];
    record.signals_created = record.tickers_scanned = 1;
    Object.assign(record.payload.scan_coverage, { scored_count: 1, price_only_count: 1, price_only_symbols: ['DELL'] });
    // A new name has no saved score at all.
    const rows = roster();
    rows[0].stock_signals = [];
    expect(assessScan(record, rows, 2, now)).toMatchObject({ status: 'current', enabled: 2, verifiedScores: 1, tooNew: 1 });
    expect(assessScan(run(), roster(), 2, now).tooNew).toBeUndefined();

    // A name the run could not read is missed, whatever else was too new.
    const failed = structuredClone(record);
    failed.payload.symbols_failed = ['AMD'];
    failed.payload.scan_coverage.listed_count = 3;
    const three = [...rows, { ...roster()[1], symbol: 'AMD' }];
    expect(assessScan(failed, three, 3, now)).toMatchObject({ status: 'partial', verifiedScores: null });
    // So is a name the run says it scored that has no saved score.
    const wider = structuredClone(record);
    wider.payload.symbols_scanned = ['AMD', 'NVDA'];
    wider.signals_created = wider.tickers_scanned = 2;
    Object.assign(wider.payload.scan_coverage, { listed_count: 3, scored_count: 2 });
    expect(assessScan(wider, three, 3, now)).toMatchObject({ status: 'current', verifiedScores: 2, tooNew: 1 });
    const lost = structuredClone(three);
    lost[2].stock_signals = [];
    expect(assessScan(wider, lost, 3, now).status).toBe('partial');
    // And a name in neither list.
    record.payload.scan_coverage.price_only_symbols = ['MSFT'];
    expect(assessScan(record, rows, 2, now).status).toBe('partial');
  });

  it('quarantines duplicate public names and duplicate saved keys, including equivalent offsets', () => {
    const record = run();
    record.payload.symbols_scanned = ['DELL', 'dell'];
    expect(assessScan(record, roster(), 2, now).status).toBe('invalid');
    const rows = roster();
    expect(assessScan(run(), [rows[0], rows[0]], 2, now).status).toBe('invalid');
    rows[0].stock_signals[1].candle_time = '2026-12-21T15:30:00-05:00';
    expect(assessScan(run(), rows, 2, now).status).toBe('invalid');
  });

  it('does not substitute Australian quotes, daily scans, future bars or impossible scores', () => {
    for (const patch of [{ country: 'AU' }, { symbol: 'BHP.AX' }, { scan_timeframe: '1d' }]) {
      const rows = roster();
      Object.assign(rows[0], patch);
      expect(assessScan(run(), rows, 2, now).status).toBe('invalid');
    }
    for (const patch of [{ signal_score: -1 }, { signal_score: 101 }, { candle_time: 'bad' }, { candle_time: '2026-12-22T02:30:00Z' }]) {
      const rows = roster();
      Object.assign(rows[0].stock_signals[0], patch);
      expect(assessScan(run(), rows, 2, now).status).toBe('invalid');
    }
  });

  it('reads an empty country or timeframe as the worker does: US and hourly', () => {
    for (const patch of [{ country: null }, { scan_timeframe: null }, { country: '', scan_timeframe: '' }]) {
      const rows: Parameters<typeof assessScan>[1] = roster();
      Object.assign(rows[0], patch);
      expect(assessScan(run(), rows, 2, now)).toMatchObject({ status: 'current', verifiedScores: 2 });
      // The last shared bar of an incomplete scan is found the same way.
      rows[1].stock_signals.shift();
      expect(assessScan(run(), rows, 2, now)).toMatchObject({ status: 'partial', savedBarAt: '2026-12-21T19:30:00.000Z' });
    }
    // An empty country does not excuse an Australian listing.
    const rows: Parameters<typeof assessScan>[1] = roster();
    Object.assign(rows[0], { symbol: 'BHP.AX', country: null });
    expect(assessScan(run(), rows, 2, now).status).toBe('invalid');
  });

  it('independently ages stored prices and the completed job', () => {
    expect(assessScan(run(), roster(), 2, now + 3_600_000).status).toBe('delayed');
    expect(assessScan(run(), roster(), 2, now + 7_200_000).status).toBe('stale');
    const rows = roster();
    rows.forEach((row) => row.stock_signals.shift());
    expect(assessScan(run(), rows, 2, now).status).toBe('stale');
    expect(assessScan({ ...run(), status: 'failed' }, roster(), 2, now).status).toBe('failed');
    expect(assessScan({ ...run(), signals_created: 1 }, roster(), 2, now).status).toBe('invalid');
    expect(assessScan({ ...run(), finished_at: '2026-12-22T03:00:00Z' }, roster(), 2, now).status).toBe('invalid');
    // At 10:35 New York, the first eligible price just changed and a recent job is one bar behind.
    const fresh = { ...run(), finished_at: '2026-12-22T15:22:00Z' };
    expect(assessScan(fresh, roster(), 2, Date.parse('2026-12-22T15:35:00Z')).status).toBe('delayed');
  });

  it.each(hourFixtures)('uses the worker bar rule across short days, closures and DST at %s', (at, bar) => {
    expect(expectedScanBar(Date.parse(at))).toBe(Date.parse(bar));
  });

  it('does not infer holiday sessions outside the known calendar', () => {
    expect(expectedScanBar(Date.parse('2029-01-04T19:35:00Z'))).toBeNull();
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); kept.clear(); });

describe('public health probe', () => {
  function setup(record = run(), fail: false | 'list' | 'run' | 'list-timeout' = false) {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const refused = () => Response.json({ message: 'sensitive DB error' }, { status: 403 });
    const read = vi.fn(async (url: string) => {
      if (url.includes('stock_scanner_runs')) return fail === 'run' ? refused() : Response.json([record]);
      if (fail === 'list') return refused();
      if (fail === 'list-timeout') throw new DOMException('The operation timed out.', 'TimeoutError');
      return Response.json(roster(), { headers: { 'content-range': '0-1/2' } });
    });
    vi.stubGlobal('fetch', read);
    return read;
  }

  it('uses only enabled hourly records and exposes no raw roster or payload', async () => {
    const read = setup();
    const response = await (await GET()).json();
    expect(response).toMatchObject({ ok: true, lastScanAt: run().finished_at, scan: { status: 'current' } });
    expect(JSON.stringify(response)).not.toContain('NVDA');
    const request = read.mock.calls.find(([url]) => url.includes('stock_tickers'));
    const query = new URL(request![0]).searchParams;
    expect(query.get('is_active')).toBe('eq.true');
    expect(query.get('scan_enabled')).toBe('eq.true');
    expect(query.get('stock_signals.timeframe')).toBe('eq.1h');
    expect(query.get('stock_signals.limit')).toBe('2');
  });

  it.each(['list', 'list-timeout'] as const)('keeps the run\'s finish time when the %s read fails, and says the check failed', async (fail) => {
    setup(run(), fail);
    const body = await (await GET()).json();
    expect(body).toMatchObject({ ok: true, lastScanAt: run().finished_at, scan: { status: 'failed', verifiedScores: null, barAt: null } });
    expect(JSON.stringify(body)).not.toContain('sensitive');
  });

  it('gives no finish time when the run itself cannot be read, and no DB error', async () => {
    setup(run(), 'run');
    const body = await (await GET()).json();
    expect(body).toMatchObject({ ok: true, lastScanAt: null, scan: { status: 'failed', verifiedScores: null } });
    expect(JSON.stringify(body)).not.toContain('sensitive');
  });

  it('keeps a finish time a second ahead of the app\'s clock', async () => {
    const ahead = new Date(now + 1000).toISOString();
    setup({ ...run(), finished_at: ahead });
    expect(await (await GET()).json()).toMatchObject({ lastScanAt: ahead, scan: { status: 'current' } });
  });

  it('reads the list once a minute, however often the healthcheck calls', async () => {
    const read = setup();
    const first = await (await GET()).json();
    const second = await (await GET()).json();
    expect(second.scan).toEqual(first.scan);
    expect(read.mock.calls.filter(([url]) => url.includes('stock_tickers'))).toHaveLength(1);
  });

  it('never keeps a failed check: the next call reads again', async () => {
    const read = setup(run(), 'list');
    await GET();
    await GET();
    expect(read.mock.calls.filter(([url]) => url.includes('stock_tickers'))).toHaveLength(2);
  });

  it('keeps the last finish time on a failed attempt, and says the attempt failed', async () => {
    setup({ ...run(), status: 'failed' });
    expect(await (await GET()).json()).toMatchObject({ ok: true, lastScanAt: run().finished_at, scan: { status: 'failed', barAt: null } });
  });

  it('makes no read in sample mode', async () => {
    const read = setup();
    const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    try {
      Object.assign(env, { NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined });
      expect(await (await GET()).json()).toMatchObject({ mode: 'demo', lastScanAt: null, scan: { status: 'sample' } });
      expect(read).not.toHaveBeenCalled();
    } finally {
      Object.assign(env, { NEXT_PUBLIC_SUPABASE_ANON_KEY: key });
    }
  });
});

describe('the latest shared saved bar', () => {
  it('shows an actual earlier common observation without verifying the partial refresh', () => {
    const rows = roster();
    rows[1].stock_signals.shift();
    expect(assessScan(run(), rows, 2, now)).toMatchObject({
      status: 'partial', barAt: null, verifiedScores: null, savedBarAt: '2026-12-21T19:30:00.000Z',
    });
    expect(assessScan({ ...run(), status: 'failed' }, rows, 2, now).savedBarAt).toBe('2026-12-21T19:30:00.000Z');
    expect(assessScan(run(), rows, 3, now).savedBarAt).toBeUndefined();
    rows[1].stock_signals[0].candle_time = '2026-12-21T18:30:00Z';
    expect(assessScan(run(), rows, 2, now).savedBarAt).toBeUndefined();
  });

  it('rejects an off-session bar across the entire roster', () => {
    const rows = roster();
    for (const row of rows) row.stock_signals[0].candle_time = '2026-12-21T21:30:00Z';
    expect(assessScan(run(), rows, 2, now).status).toBe('invalid');
    // The earlier hour remains genuine. Never substitute the off-session print.
    expect(assessScan({ ...run(), status: 'failed' }, rows, 2, now).savedBarAt).toBe('2026-12-21T19:30:00.000Z');
    rows[0].stock_signals.pop();
    expect(assessScan({ ...run(), status: 'failed' }, rows, 2, now).savedBarAt).toBeUndefined();
  });
});
