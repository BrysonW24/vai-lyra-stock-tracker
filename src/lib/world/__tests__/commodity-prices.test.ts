/**
 * Commodity prices for /commodities come from the closes the world board already records: the last
 * close of each recorded future and its change from the close before. Nothing recorded is nothing
 * shown, and a failed read is told apart from no prices.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import contract from '../../../../contracts/world/instruments.json';
import { COMMODITIES } from '@/lib/commodities';
import { COMMODITY_FUTURES, readCommodityPrices, recordedCommodityFutures } from '@/lib/world/commodity-prices';
import { resetRecordedClosesForTests } from '@/lib/world/stored';

const URL_ = 'https://db.example.supabase.co';
const KEY = 'anon-key';
const NOW = Date.parse('2026-12-24T03:00:00Z'); // 2:00 pm Sydney, 24 Dec

/** world_sessions rows as PostgREST returns them: a numeric column can arrive as text. */
const rows = (symbol: string, closes: [string, number | string][]) => closes.map(([session_date, close]) => ({ symbol, session_date, close }));
const answering = (body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));

beforeEach(() => resetRecordedClosesForTests());

describe('which futures a price can be read for', () => {
  it('names only materials on the Commodities page', () => {
    const tracked = new Set(COMMODITIES.map((commodity) => commodity.name));
    for (const name of Object.keys(COMMODITY_FUTURES)) expect(tracked.has(name)).toBe(true);
  });

  it('reads only the futures the world contract records, each a commodity there', () => {
    const recorded = new Map(contract.instruments.map((instrument) => [instrument.symbol, instrument.kind]));
    const futures = recordedCommodityFutures();
    expect(futures.map((future) => future.name)).toEqual(expect.arrayContaining(['Gold', 'Crude oil']));
    for (const future of futures) expect(recorded.get(future.symbol)).toBe('commodity');
    for (const [name, future] of Object.entries(COMMODITY_FUTURES)) {
      expect(futures.some((kept) => kept.name === name)).toBe(recorded.get(future.symbol) === 'commodity');
    }
  });
});

describe('readCommodityPrices', () => {
  it('gives the last close, the change from the close before and the day, for each recorded future', async () => {
    const fetchImpl = answering([
      ...rows('GC=F', [['2026-12-21', 4400], ['2026-12-22', '4500.0'], ['2026-12-23', '4545.0']]),
      ...rows('CL=F', [['2026-12-22', 60], ['2026-12-23', 58.5]]),
    ]);
    const read = await readCommodityPrices(NOW, fetchImpl, URL_, KEY);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.prices.Gold).toEqual({ price: 4545, dayPct: expect.closeTo(1, 6), session: '2026-12-23', per: 'troy ounce' });
    expect(read.prices['Crude oil']).toEqual({ price: 58.5, dayPct: expect.closeTo(-2.5, 6), session: '2026-12-23', per: 'barrel' });
    // Uranium has no future on record: no key, so the page shows no figure for it.
    expect(Object.keys(read.prices).sort()).toEqual(['Crude oil', 'Gold']);
  });

  it('asks once, for the recorded futures only, no further back than ten days, and never writes', async () => {
    const fetchImpl = answering([]);
    await readCommodityPrices(NOW, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const asked = decodeURIComponent(url);
    for (const future of recordedCommodityFutures()) expect(asked).toContain(`"${future.symbol}"`);
    expect(asked).toContain('session_date=gte.2026-12-14');
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.body).toBeUndefined();
  });

  it('shows no price for a future with a single recorded close: a move needs two', async () => {
    const read = await readCommodityPrices(NOW, answering(rows('GC=F', [['2026-12-23', 4545]])), URL_, KEY);
    expect(read).toEqual({ status: 'ok', prices: {} });
  });

  it('keeps the price and leaves the move not known when the close before is not a price', async () => {
    const read = await readCommodityPrices(NOW, answering(rows('GC=F', [['2026-12-22', 0], ['2026-12-23', 4545]])), URL_, KEY);
    expect(read.status === 'ok' && read.prices.Gold).toEqual({ price: 4545, dayPct: null, session: '2026-12-23', per: 'troy ounce' });
  });

  it('says failed when the read is refused, apart from no prices', async () => {
    const refused = vi.fn().mockResolvedValue(new Response('no', { status: 500 }));
    expect(await readCommodityPrices(NOW, refused, URL_, KEY)).toEqual({ status: 'failed' });
  });

  it('says none without a database (Solo and the sample), and asks nothing', async () => {
    const fetchImpl = vi.fn();
    expect(await readCommodityPrices(NOW, fetchImpl, '', '')).toEqual({ status: 'none' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
