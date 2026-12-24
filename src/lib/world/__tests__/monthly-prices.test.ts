/** Lithium, uranium, nickel and rare earths: the month's average the IMF publishes, with its unit and its month. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { COMMODITIES, MONTHLY_SERIES } from '@/lib/commodities';
import { COMMODITY_FUTURES } from '@/lib/world/commodity-prices';
import { readMonthlyPrices, resetMonthlyPricesForTests } from '@/lib/world/monthly-prices';

const NOW = Date.parse('2026-12-24T15:00:00Z');
const HOUR = 3_600_000;
const URL_ = 'https://db.example';
const KEY = 'anon';

/** The reply as the IMF sends it: a long quoted description, commas and all, after the figures. */
const HEADER = 'DATAFLOW,COUNTRY,INDICATOR,DATA_TRANSFORMATION,FREQUENCY,TIME_PERIOD,OBS_VALUE,SCALE,PRECISION,FULL_DESCRIPTION';
const row = (code: string, period: string, value: string, over: { currency?: string; scale?: string } = {}) =>
  `IMF.RES:PCPS(9.0.0),G001,${code},${over.currency ?? 'USD'},M,${period},${value},${over.scale ?? '0'},,"PCPS database includes 70+ commodities prices, covering energy, metals"`;
const REPLY = [
  HEADER,
  row('PLITH', '2026-M10', '132770.5962318182'), row('PLITH', '2026-M11', '117142.5855761905'),
  row('PNICK', '2026-M10', '15436.31909090909'), row('PNICK', '2026-M11', '15645.92285714286'),
  row('PREODOM', '2026-M10', '8894.864686272727'), row('PREODOM', '2026-M11', '8739.431121761905'),
  row('PURAN', '2026-M10', '72.887620785'), row('PURAN', '2026-M11', '73.20138673619048'),
].join('\n');
const answering = (body: string, status = 200) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;
const pricesOf = async (body: string, now = NOW) => {
  const read = await readMonthlyPrices(now, answering(body), URL_, KEY);
  return read.status === 'ok' ? read.prices : read.status;
};

beforeEach(() => {
  resetCacheForTests();
  resetMonthlyPricesForTests();
});

describe('readMonthlyPrices', () => {
  it('covers exactly the materials with no future, so every material has one source', () => {
    const sourced = [...Object.keys(COMMODITY_FUTURES), ...Object.keys(MONTHLY_SERIES)].sort();
    expect(sourced).toEqual(COMMODITIES.map((material) => material.name).sort());
  });

  it('gives each its average, its unit, its month and the change from the month before', async () => {
    const prices = await pricesOf(REPLY);
    expect(prices).toEqual({
      Lithium: { price: 117142.5855761905, monthPct: expect.closeTo(-11.77, 2), month: '2026-11', per: 'tonne', product: 'lithium metal' },
      Uranium: { price: 73.20138673619048, monthPct: expect.closeTo(0.43, 2), month: '2026-11', per: 'pound' },
      Nickel: { price: 15645.92285714286, monthPct: expect.closeTo(1.36, 2), month: '2026-11', per: 'tonne' },
      'Rare earths': { price: 8739.431121761905, monthPct: expect.closeTo(-1.75, 2), month: '2026-11', per: 'tonne', product: 'rare earth carbonate' },
    });
  });

  it('gives no change across a missing month', async () => {
    expect(await pricesOf([HEADER, row('PNICK', '2026-M09', '16297'), row('PNICK', '2026-M11', '15645')].join('\n'))).toMatchObject({ Nickel: { price: 15645, monthPct: null } });
  });

  it('does not read a row in another currency or scale, or a series that has stopped', async () => {
    const odd = [row('PNICK', '2026-M11', '14000', { currency: 'EUR' }), row('PURAN', '2026-M11', '73', { scale: '3' }), row('PLITH', '2026-M06', '150000'), row('PREODOM', '2026-M11', '8739')];
    expect(Object.keys((await pricesOf([HEADER, ...odd].join('\n'))) as object)).toEqual(['Rare earths']);
  });

  it('asks once and then reads its own copy for six hours', async () => {
    const fetchImpl = answering(REPLY);
    await readMonthlyPrices(NOW, fetchImpl, URL_, KEY);
    await readMonthlyPrices(NOW + 5 * HOUR, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await readMonthlyPrices(NOW + 7 * HOUR, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['refuses', '', 503],
    ['sends a page in place of the data', '<html>busy</html>', 200],
  ])('says failed when the IMF %s and there is no earlier read', async (_what, body, status) => {
    expect(await readMonthlyPrices(NOW, answering(body, status), URL_, KEY)).toEqual({ status: 'failed' });
  });

  it('asks once in an outage however many pages are opened, then asks again', async () => {
    const down = answering('', 503);
    await readMonthlyPrices(NOW, down, URL_, KEY);
    expect(await readMonthlyPrices(NOW + 60_000, down, URL_, KEY)).toEqual({ status: 'failed' });
    expect(down).toHaveBeenCalledTimes(1);
    expect(await pricesOf(REPLY, NOW + 6 * 60_000)).toHaveProperty('Nickel');
  });

  it('gives the last read in an outage, and asks once then too', async () => {
    await pricesOf(REPLY);
    const down = answering('', 503);
    for (const minutes of [0, 1, 2]) {
      expect(await readMonthlyPrices(NOW + 7 * HOUR + minutes * 60_000, down, URL_, KEY)).toMatchObject({ status: 'ok', prices: { Nickel: { month: '2026-11' } } });
    }
    expect(down).toHaveBeenCalledTimes(1);
  });

  it('keeps the earlier figure of a material a later reply leaves out, and takes the new one for the rest', async () => {
    await pricesOf(REPLY);
    const partial = [HEADER, row('PNICK', '2026-M11', '15700'), row('PNICK', '2026-M12', '16014')].join('\n');
    expect(await pricesOf(partial, NOW + 7 * HOUR)).toMatchObject({
      Uranium: { price: 73.20138673619048, month: '2026-11' },
      Nickel: { price: 16014, month: '2026-12', monthPct: expect.closeTo(2, 6) },
    });
    // The kept copy is the joined one, and an old figure still drops out in time.
    expect(await pricesOf(partial, NOW + 8 * HOUR)).toHaveProperty('Uranium');
    expect(await pricesOf(partial, Date.parse('2027-04-02T00:00:00Z'))).not.toHaveProperty('Uranium');
  });

  it('asks nothing where there is no database', async () => {
    const fetchImpl = answering(REPLY);
    expect(await readMonthlyPrices(NOW, fetchImpl, '', '')).toEqual({ status: 'none' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
