import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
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

  it("keeps the whole of Date once the app's server has wrapped it", () => {
    const wrapper = createRequire(import.meta.url).resolve('next/dist/server/node-environment-extensions/date.js');
    const read = `require(${JSON.stringify(wrapper)});
      const made = new Date();
      console.log(JSON.stringify([made instanceof Date, made.toISOString().slice(0, 16), new Date(Date.now()).toISOString().slice(0, 16), Date.parse('2026-01-01'), Date.UTC(2026, 0, 1), new Date(0).getTime(), Date().slice(11, 15)]))`;
    const said = execFileSync(process.execPath, ['--require', join(__dirname, 'fixed-day.cjs'), '-e', read], { env: { ...process.env, LYRA_FIXED_DAY: '1' }, encoding: 'utf8' });
    const jan = 1767225600000;
    expect(JSON.parse(said)).toEqual([true, '2026-12-23T23:00', '2026-12-23T23:00', jan, jan, 0, '2026']);
  });

  it('starts later when it is given an instant, for the evening a result is read', () => {
    const said = execFileSync(process.execPath, ['--require', join(__dirname, 'fixed-day.cjs'), '-e', 'console.log(new Date().toISOString().slice(0, 16))'], { env: { ...process.env, LYRA_FIXED_DAY: '2027-01-06T23:00:00Z' }, encoding: 'utf8' });
    expect(said.trim()).toBe('2027-01-06T23:00');
  });
});
