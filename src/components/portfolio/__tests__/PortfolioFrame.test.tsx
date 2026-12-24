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
    // Each sentence has its own line, so the pairing is read from the block that holds both.
    const block = (line: HTMLElement) => line.closest('p')?.textContent ?? '';
    expect(block(await screen.findByText(/^Your USD holdings: .* since you bought\.$/))).toMatch(/The same money in the S&P 500 on the same dates/);
    expect(block(screen.getByText(/^Your AUD holdings: .* since you bought\.$/))).toMatch(/The same money in the ASX 200 on the same dates/);
    expect(screen.getAllByText(/Yahoo Finance, as at/)).toHaveLength(2);
    expect(screen.getByText(/US dollar holdings are set against the S&P 500 and Australian dollar holdings against the ASX 200\. Where no dividends are named, both are price only, so that is not a like-for-like return\. Shares you have sold are not counted\./)).toBeTruthy();
  });
});

describe('a figure that does not cover every holding', () => {
  const series = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 120] };
  const frame = () => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: series, AUD: series } }))));
  const undated = (symbol: string): PortfolioHolding => ({ ...holding(symbol, 'USD'), purchaseDate: undefined, marketValue: 500 });

  it('says it is for part of the holdings, in the lead line too, and names what it left out and why', async () => {
    frame();
    render(<PortfolioFrame holdings={[holding('NVDA', 'USD'), undated('AMD')]} />);
    // 1,500 counted of 2,000 held; the return is the counted holding's alone.
    expect(await screen.findByText('Part of your USD holdings (75% of their value): 50.0% since you bought.')).toBeTruthy();
    expect(screen.getByText('Left out: AMD (no purchase date).')).toBeTruthy();
    expect(screen.getByText(/^30\.0 points ahead of the S&P 500/).textContent).toBe('30.0 points ahead of the S&P 500 - part of your holdings');
  });

  it('leaves the lead line alone when every holding is counted', async () => {
    frame();
    render(<PortfolioFrame holdings={[holding('NVDA', 'USD')]} />);
    expect((await screen.findByText(/^30\.0 points ahead of the S&P 500/)).textContent).toBe('30.0 points ahead of the S&P 500');
    expect(screen.queryByText(/^Left out:/)).toBeNull();
  });

  it('tells a book with no purchase dates why it has no comparison, and names the holdings', async () => {
    frame();
    render(<PortfolioFrame holdings={[undated('NVDA'), undated('AMD')]} />);
    expect(await screen.findByText('No return against the S&P 500 for your USD holdings: none could be counted.')).toBeTruthy();
    expect(screen.getByText('Left out: NVDA and AMD (no purchase date).')).toBeTruthy();
    expect(screen.queryByText(/since you bought/)).toBeNull();
  });

  it('says so when the index figures could not be read at all', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    render(<PortfolioFrame holdings={[holding('NVDA', 'USD'), holding('BHP.AX', 'AUD')]} />);
    expect(await screen.findByText('The S&P 500 could not be read, so your USD holdings are not set against it.')).toBeTruthy();
    expect(screen.getByText('The ASX 200 could not be read, so your AUD holdings are not set against it.')).toBeTruthy();
  });
});

describe('with dividends on both sides', () => {
  const series = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 120] };
  const fund = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 125] };
  const answer = (actions: unknown) =>
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      new Response(JSON.stringify(url === '/api/holdings/actions' ? { actions } : { audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: series, AUD: null }, funds: { USD: fund, AUD: null } }))));

  it('leads with the gap to the fund and says what the dividends came to', async () => {
    answer({ KO: { currency: 'USD', dividends: [{ exDate: '2025-12-01', amount: 9 }, { exDate: '2026-06-12', amount: 5 }], splits: [], readAt: '2026-12-04T00:00:00Z', closes: {} } });
    render(<PortfolioFrame holdings={[holding('KO', 'USD')]} />);
    // Cost 1,000; worth 1,500 plus 50 of dividends is 55%, and the fund made 25%.
    expect(await screen.findByText('30.0 points ahead of the S&P 500 fund (SPY)')).toBeTruthy();
    expect(screen.getByText('Your USD holdings: 55.0% since you bought.')).toBeTruthy();
    expect(screen.getByText(/^The same money in the .*fund \(SPY\) on the same dates: 25\.0%/)).toBeTruthy();
    expect(screen.getByText(/of dividends since 5 Jan 2026\./)).toBeTruthy();
  });

  it('says the fund figures start too late for a purchase before them', async () => {
    const none = { currency: 'USD', dividends: [], splits: [], readAt: '2026-12-04T00:00:00Z', closes: {} };
    answer({ KO: none, MCD: none });
    render(<PortfolioFrame holdings={[holding('KO', 'USD'), { ...holding('MCD', 'USD'), purchaseDate: '2019-01-01' }]} />);
    expect(await screen.findByText('Left out: MCD (bought before the fund figures start, 2 Jan 2026).')).toBeTruthy();
    expect(screen.queryByText(/index figures/)).toBeNull();
  });

  it('counts dividends on neither side when one holding\'s could not be read', async () => {
    answer({ PEP: null });
    render(<PortfolioFrame holdings={[holding('PEP', 'USD')]} />);
    expect(await screen.findByText('30.0 points ahead of the S&P 500')).toBeTruthy();
    expect(screen.getByText(/both are price only/)).toBeTruthy();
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
