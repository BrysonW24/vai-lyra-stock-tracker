/**
 * A day's move is one day's. On Wed 23 Dec 2026 the figures the Updates page pins were worked out 37 minutes
 * after the close from price series with no bar for Tuesday: every name's Wednesday move was measured from
 * Monday's close, and the read written from them said the market slipped on a day it rose.
 * These read the figures a name gets, and the figures a whole session gets, from what the price source sent.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyLiveSignals, buildLiveSession, newYorkDay } from '@/lib/live-signals';
import { demoDashboardData } from '@/lib/demo-data';
import { isTradingDayOn, tradingDaysSkipped } from '@/lib/market-calendar';
import { computeSessionFacts } from '@/lib/updates/facts';

/** 09:30 New York in winter, as seconds into the UTC day. */
const OPEN = (14 * 60 + 30) * 60;
const openOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000 + OPEN;

/** The last 260 days New York traded, ending on `lastDay`, oldest first. */
function sessions(lastDay: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${lastDay}T00:00:00Z`);
  while (days.length < 260) {
    const day = cursor.toISOString().slice(0, 10);
    if (isTradingDayOn(day, 'US')) days.unshift(day);
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return days;
}

/**
 * The source's daily chart for those days, each bar stamped at its open. A `blank` day comes the way the source
 * sends a bar it has not closed yet: its high, low and volume, and no close. A `leftOut` day has no bar at all.
 */
function chart(lastDay: string, options: { blank?: string[]; leftOut?: string[] } = {}) {
  const days = sessions(lastDay).filter((day) => !options.leftOut?.includes(day));
  const closes = days.map((_, i) => 100 + 10 * Math.sin(i / 9) + i * 0.05);
  return {
    chart: {
      result: [
        {
          timestamp: days.map(openOf),
          meta: { currentTradingPeriod: { regular: { start: openOf(lastDay), end: openOf(lastDay) + 6.5 * 3600 } } },
          indicators: {
            quote: [
              {
                close: days.map((day, i) => (options.blank?.includes(day) ? null : closes[i])),
                high: closes.map((c) => c + 1),
                low: closes.map((c) => c - 1),
                volume: closes.map(() => 1_000_000),
              },
            ],
          },
        },
      ],
    },
  };
}

function sourceSends(payload: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => payload })));
}

const dayOf = (iso: string) => newYorkDay(Date.parse(iso) / 1000);
/** 37 minutes after Wednesday's close: when the figures were pinned. */
const WEDNESDAY_EVENING = Date.parse('2026-12-23T21:37:00Z');

describe("a name's session, when the source has no bar for the day before", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads Wednesday against Tuesday when the source has both', async () => {
    sourceSends(chart('2026-12-23'));
    const live = await buildLiveSession('COHR', WEDNESDAY_EVENING);
    expect(dayOf(live!.session.time)).toBe('2026-12-23');
    expect(dayOf(live!.prior.time)).toBe('2026-12-22');
  });

  it("gives no figures while Tuesday's close is still blank, never Wednesday against Monday", async () => {
    sourceSends(chart('2026-12-23', { blank: ['2026-12-22'] }));
    expect(await buildLiveSession('COHR', WEDNESDAY_EVENING)).toBeNull();
  });

  it("gives no figures when Tuesday's bar is not there at all", async () => {
    sourceSends(chart('2026-12-23', { leftOut: ['2026-12-22'] }));
    expect(await buildLiveSession('COHR', WEDNESDAY_EVENING)).toBeNull();
  });

  it('reads the name again once the source has filled the day in', async () => {
    sourceSends(chart('2026-12-23', { blank: ['2026-12-22'] }));
    expect(await buildLiveSession('COHR', WEDNESDAY_EVENING)).toBeNull();
    sourceSends(chart('2026-12-23'));
    expect(dayOf((await buildLiveSession('COHR', Date.parse('2026-12-24T03:50:00Z')))!.prior.time)).toBe('2026-12-22');
  });

  it('does not take a weekend for a missing day', async () => {
    sourceSends(chart('2026-12-21'));
    const live = await buildLiveSession('COHR', Date.parse('2026-12-21T21:37:00Z'));
    expect(dayOf(live!.session.time)).toBe('2026-12-21');
    expect(dayOf(live!.prior.time)).toBe('2026-12-18');
  });

  it('does not take a market holiday for a missing day', async () => {
    // Thanksgiving, Thu 26 Nov 2026: Friday's move is from Wednesday's close.
    sourceSends(chart('2026-11-27'));
    const live = await buildLiveSession('COHR', Date.parse('2026-11-27T21:37:00Z'));
    expect(dayOf(live!.session.time)).toBe('2026-11-27');
    expect(dayOf(live!.prior.time)).toBe('2026-11-25');
  });

  it('is not stopped by an older missing day, which is not part of this move', async () => {
    sourceSends(chart('2026-12-23', { leftOut: ['2026-12-09'] }));
    const live = await buildLiveSession('COHR', WEDNESDAY_EVENING);
    expect(dayOf(live!.prior.time)).toBe('2026-12-22');
  });
});

describe("the move every screen shows for a name", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const row = async (at: string, payload: unknown) => {
    vi.useFakeTimers({ now: Date.parse(at), toFake: ['Date'] });
    sourceSends(payload);
    return (await applyLiveSignals([{ ...demoDashboardData.signals[0]!, symbol: 'COHR' }], 'db'))[0]!;
  };

  it('is measured from the session before', async () => {
    const live = await row('2026-12-23T21:37:00Z', chart('2026-12-23'));
    expect(live.priceDay).toBe('2026-12-23');
    expect(Number.isFinite(live.priceChange1d)).toBe(true);
  });

  it.each([
    ['blank', { blank: ['2026-12-22'] }],
    ['left out', { leftOut: ['2026-12-22'] }],
  ])("is not known while the day before is %s, never two days' move or 0", async (_, holes) => {
    const live = await row('2026-12-23T21:37:00Z', chart('2026-12-23', holes));
    expect(live.priceDay).toBe('2026-12-23');
    expect(live.priceChange1d).toBeNaN();
    // Only the move is withheld: the price is that day's own.
    expect(live.close).toBeGreaterThan(0);
  });

  it('is known the day after a market holiday', async () => {
    const live = await row('2026-11-27T21:37:00Z', chart('2026-11-27'));
    expect(Number.isFinite(live.priceChange1d)).toBe(true);
  });
});

describe("a session's figures, when the source has no bar for the day before", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('measures every name from the day before', async () => {
    sourceSends(chart('2026-12-23'));
    const result = await computeSessionFacts(WEDNESDAY_EVENING);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.facts.session).toBe('2026-12-23');
    expect(result.facts.rows.length).toBe(result.facts.listed);
    expect(new Set(result.facts.rows.map((row) => dayOf(row.stock_candles[1]!.candle_time)))).toEqual(new Set(['2026-12-22']));
  });

  it('has none to pin while the day before is blank for every name', async () => {
    sourceSends(chart('2026-12-23', { blank: ['2026-12-22'] }));
    const result = await computeSessionFacts(WEDNESDAY_EVENING);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('no_prices');
    expect(result.covered).toBe(0);
  });

  it('leaves out only the names missing it, and still reads the rest', async () => {
    const whole = chart('2026-12-23');
    const holed = chart('2026-12-23', { blank: ['2026-12-22'] });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({ ok: true, json: async () => (/\/(COHR|SMCI|NVDA)\?/.test(String(url)) ? holed : whole) })),
    );
    const result = await computeSessionFacts(WEDNESDAY_EVENING);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const symbols = result.facts.rows.map((row) => row.symbol);
    expect(symbols).not.toContain('COHR');
    expect(symbols).not.toContain('NVDA');
    expect(symbols).toContain('AAPL');
    expect(result.facts.rows.length).toBe(result.facts.listed - 3);
  });
});

describe('tradingDaysSkipped', () => {
  it('counts the sessions held between two days', () => {
    expect(tradingDaysSkipped('2026-12-22', '2026-12-23', 'US')).toBe(0);
    expect(tradingDaysSkipped('2026-12-21', '2026-12-23', 'US')).toBe(1);
    expect(tradingDaysSkipped('2026-12-16', '2026-12-23', 'US')).toBe(4);
  });

  it('counts none across a weekend or a day the exchange was shut', () => {
    expect(tradingDaysSkipped('2026-12-18', '2026-12-21', 'US')).toBe(0);
    expect(tradingDaysSkipped('2026-11-25', '2026-11-27', 'US')).toBe(0);
    // Christmas Day and the Boxing Day holiday on the ASX: Thursday to the next Tuesday is one step.
    expect(tradingDaysSkipped('2026-12-24', '2026-12-29', 'ASX')).toBe(0);
    // New York trades on Mon 28 Dec.
    expect(tradingDaysSkipped('2026-12-24', '2026-12-29', 'US')).toBe(1);
  });

  it('cannot say past the end of the calendar it knows', () => {
    expect(tradingDaysSkipped('2028-12-29', '2029-01-02', 'US')).toBeNull();
    expect(tradingDaysSkipped('2027-12-31', '2028-01-04', 'ASX')).toBeNull();
  });
});
