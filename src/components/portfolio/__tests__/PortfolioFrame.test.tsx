// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PortfolioFrame } from '@/components/portfolio/PortfolioFrame';
import type { PortfolioHolding } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const holding = (symbol: string, currency: 'USD' | 'AUD'): PortfolioHolding =>
  ({ symbol, currency, quantity: 10, averagePrice: 100, marketValue: 1500, purchaseDate: '2026-01-05' }) as PortfolioHolding;

describe('the index line', () => {
  it('names the index for each currency and says it is not a like-for-like return', async () => {
    const series = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 120] };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: series, AUD: series } }))));
    render(<PortfolioFrame holdings={[holding('NVDA', 'USD'), holding('BHP.AX', 'AUD')]} />);
    expect(await screen.findByText(/Your USD holdings: .* S&P 500/)).toBeTruthy();
    expect(screen.getByText(/Your AUD holdings: .* ASX 200/)).toBeTruthy();
    expect(screen.getAllByText(/Yahoo Finance, as at/)).toHaveLength(2);
    expect(screen.getByText(/US dollar holdings are set against the S&P 500 and Australian dollar holdings against the ASX 200\. Both are price only, with no dividends, so this is not a like-for-like return\./)).toBeTruthy();
  });
});

describe('shared allocation views', () => {
  it('shows priced names and currencies as one AUD value each, without adding theme overlaps to a whole', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 2, rateSession: '2026-12-04', indices: { USD: null, AUD: null } }))));
    render(<PortfolioFrame holdings={[holding('NVDA', 'USD'), holding('BHP.AX', 'AUD')]} />);
    const bars = await screen.findAllByRole('img');
    expect(bars).toHaveLength(2);
    expect(bars[0].getAttribute('aria-label')).toContain('NVDA 66.7 percent');
    expect(bars[0].getAttribute('aria-label')).toContain('BHP.AX 33.3 percent');
    expect(bars[1].getAttribute('aria-label')).toContain('USD 66.7 percent');
    expect(screen.getByText('By theme')).toBeTruthy();
  });
});
