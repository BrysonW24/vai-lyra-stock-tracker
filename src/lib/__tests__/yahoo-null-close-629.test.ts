/**
 * Row 629. For hours after a US close Yahoo sends the day's bar with its high, low and volume but
 * `close: null`, and the closing print only in meta.regularMarketPrice. Dropping that bar sent Solo back a
 * whole session and called it the latest close: NVDA read $125.57 / 23 one hour and $132.82 / 60 the next.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLiveSession, buildLiveSignal, newYorkDay, settledClose } from '@/lib/live-signals';
import { buildDailyBrief } from '@/lib/daily-brief';
import { sessionBehindNoteText } from '@/components/tickers/session-open-note-text';
import type { DashboardData, SignalRow } from '@/types/scanner';

vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true }) }));

// 10 Dec 2026, 09:30 New York (14:30 UTC) is the newest bar's stamp; the session ends 21:00 UTC.
const LAST_OPEN = Date.parse('2026-12-10T14:30:00Z') / 1000;
const LAST_CLOSE_AT = Date.parse('2026-12-10T21:00:00Z') / 1000;

function series() {
  const timestamp: number[] = [];
  for (let i = 259; i >= 0; i--) timestamp.push(LAST_OPEN - i * 86_400);
  const close = timestamp.map((_, i) => 100 + 10 * Math.sin(i / 9) + i * 0.05);
  // The last day fell hard, like 10 Dec.
  close[close.length - 1] = close[close.length - 2] * 0.945;
  return { timestamp, close };
}

function chart(opts: { nullLastClose: boolean; price?: number; printedAt?: number }) {
  const { timestamp, close } = series();
  const last = close[close.length - 1];
  const closes: (number | null)[] = [...close];
  if (opts.nullLastClose) closes[closes.length - 1] = null;
  return {
    chart: {
      result: [
        {
          timestamp,
          meta: {
            exchangeTimezoneName: 'America/New_York',
            currentTradingPeriod: { regular: { start: LAST_OPEN, end: LAST_CLOSE_AT } },
            regularMarketPrice: opts.price ?? last,
            regularMarketTime: opts.printedAt ?? LAST_CLOSE_AT,
          },
          indicators: {
            quote: [{ close: closes, high: close.map((c) => c + 1), low: close.map((c) => c - 1), volume: close.map(() => 1_000_000) }],
          },
        },
      ],
    },
  };
}

function stub(payload: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => payload, headers: { get: () => null } })));
}

describe('a finished session Yahoo sends without its close (row 629)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T01:10:00Z')); // after the US close, before Yahoo fills the bar
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reads the closing print, and scores exactly as when Yahoo sends the close', async () => {
    const { close } = series();
    stub(chart({ nullLastClose: false }));
    const withClose = await buildLiveSignal('NVDA');
    stub(chart({ nullLastClose: true }));
    const withoutClose = await buildLiveSignal('NVDA');

    expect(withClose).not.toBeNull();
    expect(withoutClose?.close).toBeCloseTo(close[close.length - 1], 6);
    // V9-S058: the watchlist table (these bars) and its list (the quote route, meta.regularMarketPrice) show one price.
    expect(withoutClose?.close).toBe(chart({ nullLastClose: true }).chart.result[0]!.meta.regularMarketPrice);
    expect(withoutClose?.score).toBe(withClose?.score);
    expect(withoutClose?.status).toBe(withClose?.status);
    expect(withoutClose?.priceChange1d).toBeCloseTo(withClose?.priceChange1d ?? Number.NaN, 6);
  });

  it('never falls back to the day before and calls it the latest close', async () => {
    const { close } = series();
    stub(chart({ nullLastClose: true }));
    const read = await buildLiveSignal('NVDA');
    expect(read?.close).not.toBeCloseTo(close[close.length - 2], 2);
    expect(read?.priceChange1d).toBeLessThan(-5);
  });
});

describe('every Solo path reads the same bar and names it (row 639)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T01:10:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function bothPaths() {
    const nowMs = Date.now();
    const home = await buildLiveSignal('MSFT');
    const updates = await buildLiveSession('MSFT', nowMs);
    return { home: home!, updates: updates! };
  }

  it('Home (buildLiveSignal) and /updates (buildLiveSession) agree on the day, score, status and move', async () => {
    stub(chart({ nullLastClose: true }));
    const { home, updates } = await bothPaths();
    expect(home.scoredDay).toBe('2026-12-10');
    expect(newYorkDay(Date.parse(updates.session.time) / 1000)).toBe(home.scoredDay);
    expect(updates.session.score).toBe(home.score);
    expect(updates.session.status).toBe(home.status);
    expect(updates.session.close).toBeCloseTo(home.close ?? Number.NaN, 6);
    expect((updates.session.close / updates.prior.close - 1) * 100).toBeCloseTo(home.priceChange1d ?? Number.NaN, 6);
    expect(home.priceBehind).toBeUndefined();
  });

  it('a print outside the bar range falls back to the earlier day, on both paths, and says so', async () => {
    const { close } = series();
    stub(chart({ nullLastClose: true, price: close[close.length - 1] * 2 }));
    const { home, updates } = await bothPaths();
    expect(home.priceBehind).toBe(true);
    expect(home.scoredThrough).toBe('2026-12-09');
    expect(home.scoredDay).toBe('2026-12-09');
    expect(home.close).toBeCloseTo(close[close.length - 2], 6);
    expect(newYorkDay(Date.parse(updates.session.time) / 1000)).toBe('2026-12-09');
    expect(updates.session.score).toBe(home.score);
    expect(sessionBehindNoteText(home.scoredThrough)).toBe('The latest close is not in yet: reading the earlier day (Wed 9 Dec)');
  });

  it('a print from another session falls back the same way', async () => {
    stub(chart({ nullLastClose: true, printedAt: LAST_OPEN - 3600 }));
    const { home } = await bothPaths();
    expect(home.priceBehind).toBe(true);
    expect(home.scoredThrough).toBe('2026-12-09');
  });

  it("Home's lead line names the session it read", async () => {
    stub(chart({ nullLastClose: true }));
    const { home } = await bothPaths();
    const data = { signals: [{ ...home, symbol: 'MSFT', status: 'strong_setup', score: 80 } as SignalRow], portfolio: [], watchlist: [] } as unknown as DashboardData;
    const brief = buildDailyBrief(data, { source: 'unavailable' } as never);
    expect(brief.lines.find((line) => line.label === 'Lead setup')?.text).toContain('on the Thu 10 Dec close');
  });
});

describe('settledClose', () => {
  const q = { close: [10, null], high: [11, 21], low: [9, 19] };
  const meta = (price: number, printed: number) => ({ timestamp: [1000, 1000 + 86_400], meta: { regularMarketPrice: price, regularMarketTime: printed } });
  const open = 1000 + 86_400;

  it('keeps a close Yahoo sent', () => {
    expect(settledClose(meta(99, open + 10), q, 0)).toBe(10);
  });

  it('uses the print made inside the bar session and range', () => {
    expect(settledClose(meta(20, open + 23_400), q, 1)).toBe(20);
  });

  it('allows float noise at the edge of the range', () => {
    expect(settledClose(meta(18.99, open + 23_400), q, 1)).toBe(18.99);
  });

  it('refuses a print outside the bar range', () => {
    expect(settledClose(meta(25, open + 23_400), q, 1)).toBeNull();
  });

  it('refuses a print from before the bar opened or from a later day', () => {
    expect(settledClose(meta(20, open - 60), q, 1)).toBeNull();
    expect(settledClose(meta(20, open + 86_400), q, 1)).toBeNull();
  });

  it('refuses when Yahoo sent no print', () => {
    expect(settledClose({ timestamp: [1000, open], meta: {} }, q, 1)).toBeNull();
  });
});
