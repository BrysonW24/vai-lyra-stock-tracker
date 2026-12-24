import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLiveSignal, type DailyPriceSeries } from '@/lib/live-signals';
import { onesToWatch } from '@/lib/watch-reasons';
import { fxRate } from '@/lib/fx';
import type { SignalRow } from '@/types/scanner';
// @ts-expect-error a plain Node file, loaded as it is before the app's server starts
import day from './fixed-day.cjs';

/** The loop test's made-up day has to give the app a real idea to show, or the browser test proves nothing. */
const NOW = Date.parse(day.STARTS_AT);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('fetch', async (input: string | URL) => day.outsideAnswer(new URL(input), Date.now()));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the fixed day', () => {
  it("makes the made-up company one to watch by the engine's own rules, with a reason", async () => {
    const history: { series?: DailyPriceSeries } = {};
    const read = await buildLiveSignal(day.IDEA, (series) => { history.series = series; });
    expect(read).toMatchObject({ close: day.IDEA_PRICE, priceFinal: true, priceDay: '2026-12-23', scoredDay: '2026-12-23' });
    const { ones } = onesToWatch([{ symbol: day.IDEA, companyName: 'Northwind Robotics', ...read } as SignalRow], []);
    expect(ones, `scored ${read?.score}, ${read?.status}`).toHaveLength(1);
    expect(ones[0].reasons.length).toBeGreaterThan(0);
    // A year of closes, for the biggest fall the sheet names as the risk.
    expect(history.series?.points.length).toBeGreaterThan(240);
  });

  it('gives a rate for the practice account, and nothing for any other source', async () => {
    expect(await fxRate('USD', 'AUD', NOW)).toMatchObject({ rate: 1.5385, session: '2026-12-23' });
    expect(day.outsideAnswer(new URL('https://data.sec.gov/submissions/x.json'), NOW).status).toBe(503);
    expect(day.outsideAnswer(new URL('https://query1.finance.yahoo.com/v8/finance/chart/NVDA?range=1y'), NOW).status).toBe(503);
  });
});
