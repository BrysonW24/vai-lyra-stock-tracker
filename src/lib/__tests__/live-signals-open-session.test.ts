/**
 * While an exchange's session is open Yahoo's newest daily bar is a few minutes of trading. The hourly
 * worker never scores a bar still forming; the screen's recompute must not either. The engine fields come
 * from the last FULL session; only the price and the day's change are live. (Row 573: MSFT 80 -> 65 five
 * minutes after the US open, "light volume", on a 0.1% move.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLiveSignal, exchangeZoneFor, sessionDayOf } from '@/lib/live-signals';

vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true }) }));

interface ChartOptions {
  lastDay: string;
  /** UTC seconds-of-day of each bar's stamp (the session open). */
  openUtcSeconds: number;
  /** Yahoo's exchangeTimezoneName; null = Yahoo did not send one. */
  zone: string | null;
  /** Yahoo sent no timestamps at all. */
  noTimestamps?: boolean;
  /** Hours the regular session lasts. */
  sessionHours: number;
  /** Drop the newest bar (the series as it stands after yesterday's close). */
  dropLast?: boolean;
  /** The newest bar is a few minutes of trading: tiny volume, a close that moved 0.1%. */
  partialLast?: boolean;
}

function chart(o: ChartOptions) {
  const end = Date.parse(`${o.lastDay}T00:00:00Z`) / 1000 + o.openUtcSeconds;
  let timestamp: number[] = [];
  for (let i = 259; i >= 0; i--) timestamp.push(end - i * 86_400);
  let closes = timestamp.map((_, i) => 100 + 10 * Math.sin(i / 9) + i * 0.05);
  let volume = timestamp.map(() => 1_000_000);
  if (o.partialLast) {
    closes[closes.length - 1] = closes[closes.length - 2] * 1.001;
    volume[volume.length - 1] = 50_000;
  }
  if (o.dropLast) {
    timestamp = timestamp.slice(0, -1);
    closes = closes.slice(0, -1);
    volume = volume.slice(0, -1);
  }
  const periodStart = Date.parse(`${o.lastDay}T00:00:00Z`) / 1000 + o.openUtcSeconds;
  return {
    chart: {
      result: [
        {
          ...(o.noTimestamps ? {} : { timestamp }),
          meta: { currency: 'USD', ...(o.zone ? { exchangeTimezoneName: o.zone } : {}), currentTradingPeriod: { regular: { start: periodStart, end: periodStart + o.sessionHours * 3600 } } },
          indicators: { quote: [{ close: closes, high: closes.map((c) => c + 1), low: closes.map((c) => c - 1), volume }] },
        },
      ],
    },
  };
}

const US = { openUtcSeconds: (14 * 60 + 30) * 60, zone: 'America/New_York', sessionHours: 6.5 }; // 09:30 EST
const SYDNEY = { openUtcSeconds: 23 * 3600, zone: 'Australia/Sydney', sessionHours: 6 }; // 10:00 AEDT is 23:00 UTC the day before

function stub(payload: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => payload, headers: { get: () => null } })));
}

const ENGINE_FIELDS = [
  'score', 'scoreDelta', 'status', 'actionState', 'lifecycleState', 'scoreBreakdown', 'rsi', 'previousRsi', 'rsiDelta',
  'macdHistogram', 'previousMacdHistogram', 'histDelta', 'macdState', 'volumeRatio', 'distanceFromLow',
  'priceVsSma20', 'priceVsSma50', 'priceVsSma200', 'explanation', 'summary',
] as const;

describe('buildLiveSignal while the session is open', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('passes a year of completed closes from the same request used by the signal, without the bar still forming', async () => {
    vi.setSystemTime(new Date('2026-12-10T14:35:00Z'));
    stub(chart({ ...US, lastDay: '2026-12-10', partialLast: true }));
    const receive = vi.fn();
    await buildLiveSignal('MSFT', receive);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(receive).toHaveBeenCalledTimes(1);
    const series = receive.mock.calls[0][0];
    expect(series.currency).toBe('USD');
    // The fixture holds 260 daily bars from 26 Mar; all of them fall inside the year, and 10 Dec is still trading.
    expect(series.points.at(0).date).toBe('2026-03-26');
    expect(series.points.at(-1).date).toBe('2026-12-09');
    expect(series.points).toHaveLength(259);
  });

  it('scores a series with an in-progress last bar IDENTICALLY to the same series without it', async () => {
    // Five minutes after the US open on 11 Dec 2026 (14:35 UTC): the newest bar is the moving one.
    vi.setSystemTime(new Date('2026-12-10T14:35:00Z'));
    stub(chart({ ...US, lastDay: '2026-12-10', partialLast: true }));
    const open = await buildLiveSignal('MSFT');
    // The same history as it stood after yesterday's close, read after the open too: a finished last bar.
    stub(chart({ ...US, lastDay: '2026-12-10', dropLast: true }));
    const without = await buildLiveSignal('MSFT');
    expect(open!.priceFinal).toBe(false);
    for (const field of ENGINE_FIELDS) expect(open![field], field).toEqual(without![field]);
    // The volume of the five minutes never reaches the engine: not 0.05x, not "light".
    expect(open!.volumeRatio).toBeCloseTo(1, 5);
    expect(open!.lifecycleState).not.toBe('downgraded');
  });

  it('keeps the price and the day change live, and names the last full day (the exchange session day)', async () => {
    vi.setSystemTime(new Date('2026-12-10T14:35:00Z'));
    stub(chart({ ...US, lastDay: '2026-12-10', partialLast: true }));
    const open = await buildLiveSignal('MSFT');
    const full = chart({ ...US, lastDay: '2026-12-10', partialLast: true }).chart.result[0].indicators.quote[0].close;
    expect(open!.close).toBeCloseTo(full[full.length - 1], 8);
    expect(open!.priceChange1d).toBeCloseTo(0.1, 6);
    expect(open!.scoredThrough).toBe('2026-12-09');
  });

  it('after the close the newest bar is a full session again: nothing is held back, no note', async () => {
    vi.setSystemTime(new Date('2026-12-10T21:30:00Z'));
    stub(chart({ ...US, lastDay: '2026-12-10' }));
    const done = await buildLiveSignal('MSFT');
    expect(done!.priceFinal).toBe(true);
    expect(done!.scoredThrough).toBeUndefined();
  });

  it('judges an .AX name on its own exchange: ASX open, New York closed', async () => {
    // Fri 11 Dec 2026, 10:35 AEDT = Thu 10 Dec 23:35 UTC (New York is 18:35 the evening before, long closed).
    vi.setSystemTime(new Date('2026-12-10T23:35:00Z'));
    stub(chart({ ...SYDNEY, lastDay: '2026-12-10', partialLast: true }));
    const open = await buildLiveSignal('BHP.AX');
    stub(chart({ ...SYDNEY, lastDay: '2026-12-10', dropLast: true }));
    const without = await buildLiveSignal('BHP.AX');
    expect(open!.priceFinal).toBe(false);
    for (const field of ENGINE_FIELDS) expect(open![field], field).toEqual(without![field]);
    // The bar the engine read was Sydney's Thursday, even though that instant is still Wednesday in New York.
    expect(open!.scoredThrough).toBe('2026-12-10');
  });

  it('without a zone from Yahoo an .AX name is dated by its suffix (Sydney), not New York', async () => {
    vi.setSystemTime(new Date('2026-12-10T23:35:00Z'));
    stub(chart({ ...SYDNEY, zone: null, lastDay: '2026-12-10', partialLast: true }));
    const open = await buildLiveSignal('BHP.AX');
    expect(open!.scoredThrough).toBe('2026-12-10'); // New York would say 2026-12-09... the wrong day
    stub(chart({ ...US, zone: null, lastDay: '2026-12-10', partialLast: true }));
    vi.setSystemTime(new Date('2026-12-10T14:35:00Z'));
    expect((await buildLiveSignal('MSFT'))!.scoredThrough).toBe('2026-12-09');
    expect(exchangeZoneFor('bhp.ax')).toBe('Australia/Sydney');
    expect(exchangeZoneFor('MSFT')).toBe('America/New_York');
  });

  it('with no timestamps the score is still a finished day, and the row says the day could not be read', async () => {
    vi.setSystemTime(new Date('2026-12-10T14:35:00Z'));
    stub(chart({ ...US, lastDay: '2026-12-10', partialLast: true, noTimestamps: true }));
    const open = await buildLiveSignal('MSFT');
    expect(open!.priceFinal).toBe(false);
    expect(open!.scoredThrough).toBeNull();
    expect(open!.volumeRatio).toBeCloseTo(1, 5); // still not the five minutes
  });

  it("dates a bar on the exchange's own day, falling back to New York", () => {
    const stamp = Date.parse('2026-12-10T23:00:00Z') / 1000; // Fri 11 Dec 10:00 in Sydney
    expect(sessionDayOf({ time: [stamp], zone: 'Australia/Sydney' }, 0)).toBe('2026-12-11');
    expect(sessionDayOf({ time: [stamp], zone: null }, 0)).toBe('2026-12-10');
    expect(sessionDayOf({ time: [Number.NaN], zone: null }, 0)).toBeNull();
  });
});

describe('the refresh route the drawer calls sends the completed-session numbers', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('GET /api/signals/[symbol] while the session is open: volume of the last full day, price live, day named', async () => {
    vi.setSystemTime(new Date('2026-12-10T14:35:00Z'));
    stub(chart({ ...US, lastDay: '2026-12-10', partialLast: true }));
    const { GET } = await import('@/app/api/signals/[symbol]/route');
    const { NextRequest } = await import('next/server');
    const response = await GET(new NextRequest('http://localhost/api/signals/MSFT'), { params: Promise.resolve({ symbol: 'MSFT' }) });
    const body = (await response.json()) as { ok: boolean; signal: { volumeRatio: number; priceFinal: boolean; scoredThrough: string; lifecycleState: string } };
    expect(body.ok).toBe(true);
    expect(body.signal.volumeRatio).toBeCloseTo(1, 5);
    expect(body.signal.priceFinal).toBe(false);
    expect(body.signal.scoredThrough).toBe('2026-12-09');
    expect(body.signal.lifecycleState).not.toBe('downgraded');
  });
});
