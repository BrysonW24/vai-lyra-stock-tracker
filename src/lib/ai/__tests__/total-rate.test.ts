/** Ask converts with the rate behind the total on Home and Portfolio, says its day and source, and reads no other. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fxRate } from '@/lib/fx';
import { bookTotals, type FxRates } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';
import { loadReaderCard, renderContextCard } from '../card-grounding';
import { rateForAsk } from '../total-rate';

type Row = Record<string, unknown>;
interface Query {
  select: () => Query;
  eq: (column: string, value: unknown) => Query;
  order: () => Query;
  limit: () => Query;
  then: (done: (reply: { data: Row[]; error: null }) => unknown) => Promise<unknown>;
}
const db = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }));

vi.mock('@/lib/fx', async (original) => ({ ...(await original<object>()), fxRate: vi.fn() }));
vi.mock('@/lib/retired-symbols', async (original) => ({ ...(await original<object>()), isRetired: async () => false }));
vi.mock('@/lib/market/corporate-actions', async (original) => ({
  ...(await original<object>()),
  readHoldingActions: async (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, { splits: [], closes: {}, dividends: [] }])),
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from(table: string) {
      let found = [...(db.tables[table] ?? [])];
      const query: Query = {
        select: () => query,
        eq(column, value) {
          found = found.filter((row) => row[column] === value);
          return query;
        },
        order: () => query,
        limit: () => query,
        then: (done) => Promise.resolve({ data: found, error: null }).then(done),
      };
      return query;
    },
  }),
}));

/** A rate that does not come out even, so a rounded or a second rate would show in the sum. */
const FX: FxRates = { asOf: '24 Dec', usdPer: { AUD: 1 / 1.5012 }, source: 'European Central Bank' };
const YAHOO = { rate: 1.6, from: 'USD', to: 'AUD', session: '2026-12-24' };

const lot = (symbol: string, quantity: number) => ({ user_id: 'me', is_active: true, symbol, quantity });
const close = (symbol: string, price: number) => ({ symbol, close: price, candle_time: new Date(Date.now() - 3_600_000).toISOString() });

function account(currency: string) {
  db.tables = {
    profiles: [{ id: 'me', base_currency: currency }],
    portfolio_positions: [lot('NVDA', 1234), lot('CBA.AX', 1000)],
    stock_indicators: [close('NVDA', 178.53), close('CBA.AX', 100)],
  };
}
/** The same shares as the pages hold them. */
const held = [
  { symbol: 'NVDA', quantity: 1234, averagePrice: 100, currentPrice: 178.53, marketValue: 1234 * 178.53, unrealisedPnl: 0 },
  { symbol: 'CBA.AX', quantity: 1000, averagePrice: 100, currentPrice: 100, marketValue: 100_000, unrealisedPnl: 0 },
] as PortfolioHolding[];

beforeEach(() => {
  account('AUD');
  vi.mocked(fxRate).mockReset().mockResolvedValue(YAHOO);
});

describe("the reader's card in Ask", () => {
  it.each(['AUD', 'USD'])('adds up to the total on their pages, in %s', async (currency) => {
    account(currency);
    const card = await loadReaderCard(FX);
    const sum = card!.holdings!.reduce((total, holding) => total + holding.value!, 0);
    expect(sum).toBeCloseTo(bookTotals(held, currency, 0, FX).value, 1);
    expect(fxRate).not.toHaveBeenCalled();
  });

  it("says the rate, its day and its source", async () => {
    expect(renderContextCard((await loadReaderCard(FX))!)).toContain('Converted at 1 USD = 1.5012 AUD (24 Dec, European Central Bank)');
  });

  it('gives no converted value when the total has no rate', async () => {
    const card = await loadReaderCard(null);
    expect(card!.holdings!.map((holding) => holding.value)).toEqual([null, 100_000]);
    expect(renderContextCard(card!)).not.toContain('Converted at');
    expect(fxRate).not.toHaveBeenCalled();
  });

  it('names no rate when every share is in their own currency', async () => {
    db.tables.portfolio_positions = [lot('CBA.AX', 10)];
    const words = renderContextCard((await loadReaderCard(FX))!);
    expect(words).toContain('worth');
    expect(words).not.toContain('Converted at');
  });
});

it('still reads a currency no total converts, and names where from', async () => {
  vi.mocked(fxRate).mockResolvedValue({ rate: 0.79, from: 'USD', to: 'GBP', session: '2026-12-24' });
  expect(await rateForAsk('USD', 'GBP', FX)).toMatchObject({ rate: 0.79, day: expect.stringContaining('24 Dec'), source: 'Yahoo Finance' });
});
