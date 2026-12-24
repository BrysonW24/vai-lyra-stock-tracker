/**
 * The finished closes behind a small 30-day line: every day the exchange traded is there, a day with no close is
 * null and never joined across, and a day still trading is not a close.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { recentCloses } from '@/lib/live-signals';
import { isTradingDayOn, type Exchange } from '@/lib/market-calendar';

const BAR = (day: string, open: string) => Date.parse(`${day}T${open}:00Z`) / 1000;
/** Every day the exchange traded in the 90 days to `last`, oldest first. */
function tradingDays(last: string, exchange: Exchange): string[] {
  const days: string[] = [];
  for (let back = 90; back >= 0; back--) {
    const day = new Date(Date.parse(last) - back * 86_400_000).toISOString().slice(0, 10);
    if (isTradingDayOn(day, exchange)) days.push(day);
  }
  return days;
}

type Bar = { day: string; close: number | null };
/** The source's answer for these bars. US names open at 14:30 UTC in winter, the ASX at 23:00 UTC the day before. */
function answer(bars: Bar[], { asx = false, session = bars.at(-1)!.day }: { asx?: boolean; session?: string } = {}) {
  const at = (day: string) => (asx ? BAR(day, '10:00') - 11 * 3600 : BAR(day, '14:30'));
  const hours = asx ? 6 : 6.5;
  return {
    chart: {
      result: [{
        timestamp: bars.map((bar) => at(bar.day)),
        meta: { exchangeTimezoneName: asx ? 'Australia/Sydney' : 'America/New_York', currency: asx ? 'AUD' : 'USD', currentTradingPeriod: { regular: { start: at(session), end: at(session) + hours * 3600 } } },
        indicators: { quote: [{ close: bars.map((bar) => bar.close), high: bars.map((bar) => (bar.close ?? 100) + 1), low: bars.map((bar) => (bar.close ?? 100) - 1), volume: bars.map(() => 1_000) }] },
      }],
    },
  };
}
const stub = (payload: unknown) => {
  const fetched = vi.fn(async () => ({ ok: true, json: async () => payload, headers: { get: () => null } }));
  vi.stubGlobal('fetch', fetched);
  return fetched;
};
const priced = (days: string[]): Bar[] => days.map((day, index) => ({ day, close: 100 + index }));

// Wed 23 Dec 2026, 21:30 UTC: New York shut at 21:00. Thanksgiving (26 Nov) is inside the 30 days.
const SHUT = Date.parse('2026-12-23T21:30:00Z');
const OPEN = Date.parse('2026-12-23T16:00:00Z');
const US = tradingDays('2026-12-23', 'US');

describe('recentCloses', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives each day the exchange traded in the last 30 days its own close, oldest first', async () => {
    const fetched = stub(answer(priced(US)));
    const closes = (await recentCloses('NVDA', 30, SHUT))!;
    expect(closes.map(({ day }) => day)).toEqual(US.filter((day) => day >= '2026-11-23'));
    expect(closes.at(-1)).toEqual({ day: '2026-12-23', close: 100 + US.length - 1 });
    // A holiday is not a missing day.
    expect(closes.some(({ day }) => day === '2026-11-26')).toBe(false);
    expect(closes.every(({ close }) => close !== null)).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('stops at the last finished day while the market is open', async () => {
    stub(answer(priced(US)));
    expect((await recentCloses('NVDA', 30, OPEN))!.at(-1)?.day).toBe('2026-12-22');
  });

  it('keeps a day the source sent no close for, as null and in its place', async () => {
    stub(answer(priced(US).map((bar) => (bar.day === '2026-12-10' ? { ...bar, close: null } : bar))));
    const closes = (await recentCloses('NVDA', 30, SHUT))!;
    const at = closes.findIndex(({ day }) => day === '2026-12-10');
    expect(closes[at]).toEqual({ day: '2026-12-10', close: null });
    expect(closes[at - 1]?.day).toBe('2026-12-09');
    expect(closes[at + 1]?.day).toBe('2026-12-11');
  });

  it('keeps a day the source sent no bar for at all, the same way', async () => {
    stub(answer(priced(US).filter(({ day }) => day !== '2026-12-10')));
    expect((await recentCloses('NVDA', 30, SHUT))!.find(({ day }) => day === '2026-12-10')).toEqual({ day: '2026-12-10', close: null });
  });

  it('ends on the finished day whose close has not been sent, as null, and never on the day before', async () => {
    stub(answer(priced(US).map((bar) => (bar.day === '2026-12-23' ? { ...bar, close: null } : bar))));
    const closes = (await recentCloses('NVDA', 30, SHUT))!;
    expect(closes.at(-1)).toEqual({ day: '2026-12-23', close: null });
    expect(closes.at(-2)?.close).not.toBeNull();
  });

  it('says a new listing has no close before its first day', async () => {
    // 35 bars is the least the engine reads, so the newest name it can draw still fills the span; ask for more days.
    const listed = US.slice(-36);
    stub(answer(priced(listed)));
    const closes = (await recentCloses('NEWCO', 80, SHUT))!;
    expect(closes[0]?.close).toBeNull();
    expect(closes.find(({ close }) => close !== null)?.day).toBe(listed[0]);
  });

  it('dates an ASX name on Sydney days, by the ASX calendar', async () => {
    const ASX = tradingDays('2026-12-24', 'ASX');
    stub(answer(priced(ASX), { asx: true }));
    // 06:00 UTC on Thu 24 Dec: 5pm in Sydney, an hour after the ASX shuts. Thanksgiving is an ordinary day there.
    const closes = (await recentCloses('BHP.AX', 30, Date.parse('2026-12-24T06:00:00Z')))!;
    expect(closes.at(-1)?.day).toBe('2026-12-24');
    expect(closes.find(({ day }) => day === '2026-11-26')?.close).toBeGreaterThan(0);
    expect(closes.every(({ close }) => close !== null)).toBe(true);
  });

  it('is null when the prices cannot be read, so no line is guessed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 })));
    expect(await recentCloses('NVDA', 30, SHUT)).toBeNull();
    stub({ chart: { result: [{ ...answer(priced(US)).chart.result[0], timestamp: [] }] } });
    expect(await recentCloses('NVDA', 30, SHUT)).toBeNull();
  });
});
