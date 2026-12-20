/**
 * Walk fault 8 (20 Dec): Solo's Updates showed Thursday 17 Dec's figures on a Sunday while the ticker page and the
 * radar showed Friday's close. Next serves an expired cache entry once while it refreshes behind it, so the first
 * reader after a quiet stretch got Thursday's bars. A price answer older than its own cache is asked for again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLiveSession, buildLiveSignal, newYorkDay } from '@/lib/live-signals';

vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true }) }));

const NOW = new Date('2026-12-20T12:06:00Z'); // Sunday, after Friday's close
const OPEN = { thursday: Date.parse('2026-12-17T14:30:00Z') / 1000, friday: Date.parse('2026-12-18T14:30:00Z') / 1000 };

function chart(lastOpen: number) {
  const timestamp: number[] = [];
  for (let i = 259; i >= 0; i--) timestamp.push(lastOpen - i * 86_400);
  const close = timestamp.map((_, i) => 100 + 10 * Math.sin(i / 9) + i * 0.05);
  return {
    chart: {
      result: [
        {
          timestamp,
          meta: {
            exchangeTimezoneName: 'America/New_York',
            currentTradingPeriod: { regular: { start: lastOpen, end: lastOpen + 6.5 * 3600 } },
            regularMarketPrice: close[close.length - 1],
            regularMarketTime: lastOpen + 6.5 * 3600,
          },
          indicators: { quote: [{ close, high: close.map((c) => c + 1), low: close.map((c) => c - 1), volume: close.map(() => 1_000_000) }] },
        },
      ],
    },
  };
}

type Answer = { payload: unknown; date: string | null; ok?: boolean };
const answer = (payload: unknown, date: string | null, ok = true): Answer => ({ payload, date, ok });

/** The first call (cache allowed) gets `cached`; a call that bypasses the cache gets `network`. */
function stub(cached: Answer, network: Answer) {
  const calls: Array<RequestInit & { next?: unknown }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit & { next?: unknown }) => {
      calls.push(init);
      const { payload, date, ok } = init.cache === 'no-store' ? network : cached;
      return { ok: ok ?? true, json: async () => payload, headers: { get: (name: string) => (name.toLowerCase() === 'date' ? date : null) } };
    }),
  );
  return calls;
}

const sessionDay = async () => {
  const live = await buildLiveSession('AAPL', NOW.getTime());
  return live ? newYorkDay(Date.parse(live.session.time) / 1000) : null;
};

describe('a price answer older than its own cache is not read', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks again past the cache when the cached answer is days old, so a Sunday reads Friday', async () => {
    const calls = stub(answer(chart(OPEN.thursday), 'Thu, 17 Dec 2026 22:30:00 GMT'), answer(chart(OPEN.friday), 'Sun, 20 Dec 2026 12:06:00 GMT'));
    expect(await sessionDay()).toBe('2026-12-18');
    expect(calls).toHaveLength(2);
    expect(calls[0]?.next).toEqual({ revalidate: 600 });
    expect(calls[1]?.cache).toBe('no-store');
  });

  it('leaves every other reader on the one cached read: buildLiveSignal makes one call and no second ask', async () => {
    const calls = stub(answer(chart(OPEN.thursday), 'Thu, 17 Dec 2026 22:30:00 GMT'), answer(chart(OPEN.friday), 'Sun, 20 Dec 2026 12:06:00 GMT'));
    const signal = await buildLiveSignal('AAPL');
    expect(signal).not.toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.next).toEqual({ revalidate: 600 });
  });

  it('keeps the cache for an answer inside it: one call, no second', async () => {
    const calls = stub(answer(chart(OPEN.friday), 'Sun, 20 Dec 2026 12:01:00 GMT'), answer(chart(OPEN.thursday), 'Thu, 17 Dec 2026 22:30:00 GMT'));
    expect(await sessionDay()).toBe('2026-12-18');
    expect(calls).toHaveLength(1);
  });

  it('does not second-guess an answer that carries no date', async () => {
    const calls = stub(answer(chart(OPEN.friday), null), answer(chart(OPEN.thursday), null));
    expect(await sessionDay()).toBe('2026-12-18');
    expect(calls).toHaveLength(1);
  });

  it('stands on the old answer when the second ask fails, rather than losing the name', async () => {
    const calls = stub(answer(chart(OPEN.thursday), 'Thu, 17 Dec 2026 22:30:00 GMT'), answer(null, null, false));
    expect(await sessionDay()).toBe('2026-12-17');
    expect(calls).toHaveLength(2);
  });
});
