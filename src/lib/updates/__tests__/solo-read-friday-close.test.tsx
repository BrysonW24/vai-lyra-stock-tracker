// @vitest-environment jsdom
/**
 * Walk fault 8 (20 Dec), end to end through Solo's own read: on Sunday 20 Dec Solo's Updates showed Thursday
 * 17 Dec's figures while its ticker page and radar showed Friday 18 Dec's close.
 *
 * The chain: a read of Thursday was pinned on Friday (under its session key and as the last read). After a quiet
 * stretch Next served each name's expired cached Yahoo answer once, still ending on Thursday, so the probe that
 * names the session said Thursday and the pinned Thursday read was shown. A price answer older than its own cache
 * is now asked for again (live-signals.ts), so Sunday's read is Friday's, with Friday's closes in it.
 *
 * When the second ask fails too, the read stays a session behind, and Solo says so in its own words: which day
 * is missing, which day is shown, and why. It has no writer, so it never says a read is waiting to be checked.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { resetCacheForTests } from '@/lib/cache';
import { loadSoloRead, type SoloRead } from '@/lib/updates/solo-read';

vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true }) }));

const DAY = 86_400;
/** Each session's open, 9:30am New York, in epoch seconds. */
const OPEN = { thursday: Date.parse('2026-12-17T14:30:00Z') / 1000, friday: Date.parse('2026-12-18T14:30:00Z') / 1000 };
/** The name whose Friday close is pinned: Tenable rose 7.8% on Friday 18 Dec. */
const PINNED = 'TENB';
const FRIDAY_RISE = 1.078;

const closeOn = (stamp: number) => {
  const day = (stamp - OPEN.friday) / DAY;
  return 100 + 10 * Math.sin(day / 9) + day * 0.05;
};

/** A year of daily bars for `symbol` ending on the session opening at `lastOpen`, the way Yahoo's chart answers. */
function chart(symbol: string, lastOpen: number) {
  const timestamp: number[] = [];
  for (let i = 259; i >= 0; i--) timestamp.push(lastOpen - i * DAY);
  const close = timestamp.map((stamp) =>
    symbol === PINNED && stamp === OPEN.friday ? closeOn(OPEN.thursday) * FRIDAY_RISE : closeOn(stamp),
  );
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

type Answer = { lastOpen: number; date: string; ok?: boolean };

/** The cached answer for a read the cache may serve; the network's answer for one that bypasses it. */
function prices(cached: Answer, network: Answer) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const symbol = decodeURIComponent(/\/chart\/([^?]+)/.exec(String(url))?.[1] ?? '');
      const { lastOpen, date, ok } = init.cache === 'no-store' ? network : cached;
      return { ok: ok ?? true, json: async () => chart(symbol, lastOpen), headers: { get: (name: string) => (name.toLowerCase() === 'date' ? date : null) } };
    }),
  );
}

/** Thursday's read, worked out and pinned on Friday morning Sydney once Thursday's closes were all in. */
async function pinThursday() {
  vi.setSystemTime(new Date('2026-12-18T02:00:00Z'));
  const fresh = { lastOpen: OPEN.thursday, date: 'Fri, 18 Dec 2026 01:55:00 GMT' };
  prices(fresh, fresh);
  const read = await loadSoloRead();
  expect(read?.session).toBe('2026-12-17');
}

const SUNDAY = new Date('2026-12-20T12:06:00Z');
/** The cache's copy, read on Friday morning Sydney: it still ends on Thursday. */
const CACHED_THURSDAY = { lastOpen: OPEN.thursday, date: 'Fri, 18 Dec 2026 01:55:00 GMT' };

const lines = (read: SoloRead | null, title: string) => read?.figures.find((block) => block.title === title)?.lines ?? [];

beforeEach(() => {
  resetCacheForTests();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Solo's Sunday read is Friday's (walk fault 8)", () => {
  it("reads Friday 18 Dec's closes when the cache still serves Thursday's, over the Thursday read pinned before", async () => {
    await pinThursday();
    vi.setSystemTime(SUNDAY);
    prices(CACHED_THURSDAY, { lastOpen: OPEN.friday, date: 'Sun, 20 Dec 2026 12:06:00 GMT' });

    const read = await loadSoloRead();
    expect(read?.session).toBe('2026-12-18');
    // Friday's close, not Thursday's: the name that rose 7.8% on Friday leads the rises.
    expect(lines(read, 'Biggest rises')[0]).toBe(`${PINNED} +7.8%`);
    expect(read?.closeSetups?.session).toBe('2026-12-18');
  });

  it('says it is a day behind, and why, when Yahoo cannot be asked again', async () => {
    await pinThursday();
    vi.setSystemTime(SUNDAY);
    prices(CACHED_THURSDAY, { lastOpen: OPEN.friday, date: 'Sun, 20 Dec 2026 12:06:00 GMT', ok: false });

    const read = await loadSoloRead();
    expect(read?.session).toBe('2026-12-17');

    const { container } = render(<SoloMarketReadView read={read} now={SUNDAY} />);
    // The kit's notice keeps its last words together with non-breaking spaces.
    const words = (container.textContent ?? '').replace(/\u00a0/g, ' ');
    expect(words).toContain('No figures for Fri 18 Dec yet.');
    expect(words).toContain('The figures below are from Thu 17 Dec.');
    expect(words).toContain("Yahoo Finance has not sent Fri 18 Dec's closes for enough of the names yet.");
    expect(words).toContain('Lyra asks again in a few minutes.');
    // Solo has no writer: nothing on it is waiting to be checked.
    expect(words).not.toContain('No checked read');
    expect(words).not.toContain('once it has been checked');
  });
});
