// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { useBookRate } from '@/lib/use-book-rate';
import { bookTotals } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const holding = (symbol: string, currency: string, marketValue: number, cost: number) =>
  ({ symbol, currency, marketValue, quantity: 1, averageBuyPrice: cost, unrealizedPnl: marketValue - cost, currentPrice: marketValue, scanned: true } as unknown as PortfolioHolding);

describe('Portfolio and Charts totals across currencies (row 297)', () => {
  it('reads the day rate and its day from the frame route', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: '2026-12-10' }))));
    const { result } = renderHook(() => useBookRate(true));
    await waitFor(() => expect(result.current?.asOf).toBe('10 Dec'));
    expect(result.current?.usdPer.AUD).toBeCloseTo(1 / 1.5, 6);
  });

  it('asks for nothing when the book is in one currency, and stays null when the route has no rate', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ audPerUsd: null, rateSession: null })));
    vi.stubGlobal('fetch', fetchMock);
    expect(renderHook(() => useBookRate(false)).result.current).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    const { result } = renderHook(() => useBookRate(true));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });

  it('puts a US and an Australian line into one total, naming the rate and its day', () => {
    const book = bookTotals([holding('NVDA', 'USD', 100, 80), holding('CBA.AX', 'AUD', 150, 120)], 'AUD', 0, { asOf: '10 Dec', usdPer: { AUD: 1 / 1.5 } });
    expect(book.currency).toBe('AUD');
    expect(book.value).toBe(300);
    expect(book.note).toContain('10 Dec');
  });
});
