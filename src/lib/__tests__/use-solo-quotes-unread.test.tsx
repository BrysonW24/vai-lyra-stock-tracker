// @vitest-environment jsdom
/**
 * Prices read on this device, when a read gives no answer: a holding keeps the currency the splits read gave,
 * and a watched name keeps the price already on screen. Each test keeps its own made-up names, since a price
 * that was read is remembered for a minute.
 */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist } from '@/lib/local-watchlist';
import { readPricesAgain, useSoloQuotes } from '@/lib/use-solo-quotes';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

/** What the price lookup answers, set by each test. */
let lookup: (symbol: string) => Promise<Response>;
const priced = (price: number, currency: string) => new Response(JSON.stringify({ valid: true, price, currency }));
const toldToWait = () => new Response(JSON.stringify({ valid: false, error: 'Too many lookups - wait a moment.' }), { status: 429 });

vi.mock('@/lib/request-quote', () => ({
  NOT_COVERED: 'Lyra no longer covers this name.',
  requestTickerLookup: (symbol: string) => lookup(symbol),
}));
// The splits read answers with each holding's currency, as the route does.
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ 'QHA.TO': { currency: 'CAD', splits: [], dividends: [] } }),
}));

const NO_SIGNALS: never[] = [];

beforeEach(() => installMemoryStorage());
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('a price that could not be read', () => {
  it('a holding keeps the currency the splits read gave, and is marked as not read', async () => {
    lookup = async () => toldToWait();
    saveLocalHoldings([{ symbol: 'QHA.TO', quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' }]);
    const { result } = renderHook(() => useSoloQuotes(NO_SIGNALS));
    await waitFor(() => expect(result.current['QHA.TO']).toBeDefined());
    expect(result.current['QHA.TO']).toMatchObject({ currency: 'CAD', unread: true });
    expect(result.current['QHA.TO']?.price).toBeUndefined();
  });

  it('a watched name keeps the price already on screen when a later read gives no answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T01:00:00Z') });
    lookup = async () => priced(12.5, 'AUD');
    saveLocalWatchlist([{ symbol: 'QHB.AX' }]);
    const { result } = renderHook(() => useSoloQuotes(NO_SIGNALS));
    await waitFor(() => expect(result.current['QHB.AX']?.price).toBe(12.5));

    // Two minutes on the remembered price has gone, and every lookup is told to wait.
    vi.setSystemTime(new Date('2026-12-24T01:02:00Z'));
    let asked = 0;
    lookup = async () => {
      asked += 1;
      return toldToWait();
    };
    await act(async () => {
      readPricesAgain();
    });
    await waitFor(() => expect(asked).toBe(1));
    await act(async () => {});
    expect(result.current['QHB.AX']?.price).toBe(12.5);
    expect(result.current['QHB.AX']?.unread).toBeUndefined();
  });
});
