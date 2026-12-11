import { afterEach, describe, expect, it, vi } from 'vitest';

const { cacheGet, cacheSet } = vi.hoisted(() => ({ cacheGet: vi.fn(), cacheSet: vi.fn() }));
vi.mock('@/lib/cache', () => ({ cacheGet, cacheSet }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));

import { lookupMarketQuote, lookupMarketQuoteUncached } from '@/lib/market/quote';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const chart = (symbol: string, price: number | null) => ({
  chart: {
    result: [{
      meta: { symbol, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', longName: 'Example Company', exchangeTimezoneName: symbol.endsWith('.AX') ? 'Australia/Sydney' : 'America/New_York' },
      timestamp: [Date.parse('2026-12-09T23:00:00Z') / 1000],
      indicators: { quote: [{ close: [price] }] },
    }],
  },
});

describe('price-only ticker lookup', () => {
  it('uses and caches a dated ASX close when the live price field is unavailable', async () => {
    cacheGet.mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(chart('BHP.AX', 45.2))));
    const quote = await lookupMarketQuote('BHP.AX');
    expect(quote).toMatchObject({
      valid: true, symbol: 'BHP.AX', price: 45.2, currency: 'AUD',
      source: 'Yahoo Finance', sessionDate: '2026-12-10',
    });
    expect(quote.asOf).toBeNull();
    expect(cacheSet).toHaveBeenCalledWith('quote:BHP.AX', quote, 60);
  });

  it('reads the last dated close from the same provider when its one-day read fails', async () => {
    cacheGet.mockResolvedValue(null);
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 429 }))
      .mockResolvedValueOnce(Response.json(chart('BHP.AX', 44.8)));
    vi.stubGlobal('fetch', fetcher);
    expect(await lookupMarketQuote('BHP.AX')).toMatchObject({
      valid: true, price: 44.8, currency: 'AUD', sessionDate: '2026-12-10',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('reports missing source data without inventing a period or caching a failure', async () => {
    cacheGet.mockResolvedValue(null);
    const fetcher = vi.fn(async () => new Response('unavailable', { status: 429 }));
    vi.stubGlobal('fetch', fetcher);
    const quote = await lookupMarketQuote('BHP.AX');
    expect(quote).toMatchObject({ valid: false, price: null });
    expect(quote).not.toHaveProperty('sessionDate');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(cacheSet).not.toHaveBeenCalled();
  });

  it('rejects unsupported symbols before contacting a price source', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const quote = await lookupMarketQuoteUncached('BHP.AX/../../');
    expect(quote).toMatchObject({ valid: false, price: null });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
