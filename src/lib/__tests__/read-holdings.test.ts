// @vitest-environment jsdom
/** Prices for the holdings setup has just read. A broker file can bring more names than the price lookup takes at once. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readHoldings } from '@/lib/use-solo-quotes';

/** Made-up names and prices. */
const lot = (symbol: string) => ({ symbol, quantity: 2, averageBuyPrice: 50, purchaseDate: '2026-01-05' });
let looked: string[];
let closes: Record<string, { dates: string[]; closes: number[] } | null>;
let refuse: string[];

beforeEach(() => {
  looked = [];
  closes = {};
  refuse = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { symbol?: string; symbols?: string[] };
    if (url === '/api/ticker-lookup') {
      looked.push(body.symbol!);
      if (refuse.includes(body.symbol!)) return Response.json({ error: 'wait' }, { status: 429 });
      return Response.json({ valid: true, price: 60, currency: 'USD', changePercent: 1, sessionDate: '2026-12-04' });
    }
    if (url === '/api/holdings/closes') return Response.json({ closes: Object.fromEntries((body.symbols ?? []).map((symbol) => [symbol, closes[symbol] ?? null])) });
    return Response.json({ actions: {} });
  });
});
afterEach(() => vi.unstubAllGlobals());

it('prices the names past the first thirty at their last daily close, so a large book still gets its line', async () => {
  const names = Array.from({ length: 32 }, (_, index) => `BK${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`);
  closes = { [names[30]]: { dates: ['2026-12-03', '2026-12-04'], closes: [80, 88] }, [names[31]]: { dates: ['2026-12-03', '2026-12-04'], closes: [40, 38] } };
  const { rows, quotes } = await readHoldings(names.map(lot));
  expect(new Set(looked).size).toBe(30);
  expect(rows).toHaveLength(32);
  expect(rows.every((row) => Number.isFinite(row.currentPrice))).toBe(true);
  expect(rows[30].currentPrice).toBe(88);
  expect(quotes[names[30]]).toMatchObject({ price: 88, sessionDate: '2026-12-04' });
  expect(quotes[names[30]].changePercent).toBeCloseTo(10);
  expect(quotes[names[31]].changePercent).toBeCloseTo(-5);
});

it('a name the lookup was told to wait for uses its last close, and one with neither has no price', async () => {
  refuse = ['WAITA', 'WAITB'];
  closes = { WAITA: { dates: ['2026-12-03', '2026-12-04'], closes: [20, 21] } };
  const { rows } = await readHoldings(['GOODA', 'WAITA', 'WAITB'].map(lot));
  const price = Object.fromEntries(rows.map((row) => [row.symbol, row.currentPrice]));
  expect([price.GOODA, price.WAITA]).toEqual([60, 21]);
  expect(Number.isFinite(price.WAITB)).toBe(false);
});
