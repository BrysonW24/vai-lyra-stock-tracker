// @vitest-environment jsdom
/** "Your holdings in depth": the one card that replaced the three holdings boards on Home. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/TradingViewChart', () => ({
  TradingViewChart: ({ symbol }: { symbol: string }) => <div data-chart={symbol} />,
  DEFAULT_CHART_INDICATORS: { bb: true, rsi: false, macd: false },
}));
vi.mock('@/components/HoldingSetupSlide', () => ({ HoldingSetupSlide: () => null }));
vi.mock('@/components/HoldingIntelSlide', () => ({ HoldingIntelSlide: () => null }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import { HOLDINGS_ON_HOME, SimpleHoldings } from '@/components/simple/SimpleHoldings';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-06-03T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

afterEach(() => cleanup());

const base = demoDashboardData.portfolio[0];
const signalBase = demoDashboardData.signals.find((s) => s.symbol === base.symbol) as SignalRow;
const holding = (symbol: string, over: Partial<PortfolioHolding>): PortfolioHolding => ({ ...base, symbol, ...over });
const signal = (symbol: string, over: Partial<SignalRow> = {}): SignalRow => ({ ...signalBase, symbol, ...over });

describe('Your holdings in depth', () => {
  it('lists the book largest share first, with the share and the move today', () => {
    const holdings = [
      holding('MSFT', { portfolioWeight: 19 }),
      holding('NVDA', { portfolioWeight: 26 }),
      holding('AVGO', { portfolioWeight: 16 }),
    ];
    const signals = [signal('NVDA', { priceChange1d: 1.9 }), signal('MSFT', { priceChange1d: -0.4 }), signal('AVGO', { priceChange1d: 8.7 })];
    const { container } = render(<SimpleHoldings holdings={holdings} signals={signals} tickers={demoDashboardData.tickers} />);
    expect(screen.getByRole('heading', { name: 'Your holdings in depth' })).toBeTruthy();
    const rows = [...container.querySelectorAll('ul > li')].map((row) => row.textContent ?? '');
    expect(screen.getAllByRole('button', { name: / details$/ }).map((button) => button.textContent)).toEqual(['NVDA details', 'MSFT details', 'AVGO details']);
    expect(rows[0]).toContain('26% of book');
    expect(rows[0]).toContain('+1.9% on Tuesday');
    expect(rows[1]).toContain('-0.4% on Tuesday');
  });

  it('ranks a share only against its own currency, the book total\'s currency first, and says when a move was not read', () => {
    const holdings = [
      holding('BHP.AX', { currency: undefined, portfolioWeight: Number.NaN, currencyWeight: 100 }),
      holding('MSFT', { currency: 'USD', portfolioWeight: Number.NaN, currencyWeight: 58 }),
      holding('NVDA', { currency: 'USD', portfolioWeight: Number.NaN, currencyWeight: 42 }),
    ];
    const { container } = render(<SimpleHoldings holdings={holdings} signals={[signal('NVDA', { priceChange1d: 3.4 })]} tickers={[]} bookCurrency="USD" />);
    expect(screen.getAllByRole('button', { name: / details$/ }).map((button) => button.textContent)).toEqual(['MSFT details', 'NVDA details', 'BHP.AX details']);
    const rows = [...container.querySelectorAll('ul > li')].map((row) => row.textContent ?? '');
    expect(rows[0]).toContain('58% of USD');
    expect(rows[2]).toContain('100% of AUD');
    expect(rows[2]).toContain('Move not read');
    expect(rows[2]).not.toMatch(/today|on Tuesday|last session/);
  });

  it('prints no move for a holding whose move came with no day', () => {
    const holdings = [holding('NVDA', { portfolioWeight: 60 }), holding('MSFT', { portfolioWeight: 40 })];
    // NVDA's row carries a move and no day or time at all.
    const signals = [signal('NVDA', { priceChange1d: 1.9, priceDay: undefined, lastUpdated: '' }), signal('MSFT', { priceChange1d: -0.4 })];
    const { container } = render(<SimpleHoldings holdings={holdings} signals={signals} tickers={demoDashboardData.tickers} />);
    const rows = [...container.querySelectorAll('ul > li')].map((row) => row.textContent ?? '');
    expect(rows[0]).toContain('Day not known');
    expect(rows[0]).not.toMatch(/1\.9%|last session/);
    expect(rows[1]).toContain('-0.4% on Tuesday');
  });

  it('opens a row in place to its money, score and risk, in the holding\'s own currency, and loads the chart only then', async () => {
    const holdings = [holding('BHP.AX', { currency: undefined, quantity: 100, averagePrice: 40, marketValue: 4_410, unrealisedPnlPercent: 10.25, portfolioWeight: 100 })];
    const { container } = render(<SimpleHoldings holdings={holdings} signals={[signal('BHP.AX')]} tickers={demoDashboardData.tickers} />);
    // Closed, no chart embed has been asked for.
    expect(container.querySelector('[data-chart]')).toBeNull();
    const opener = screen.getByRole('button', { name: 'BHP.AX details' });
    fireEvent.click(opener);
    expect(opener.getAttribute('aria-expanded')).toBe('true');
    const box = document.getElementById(opener.getAttribute('aria-controls') ?? '') as HTMLElement;
    expect(box.textContent).toContain('ValueA$4,410.00');
    expect(box.textContent).toContain('SpentA$4,000.00');
    expect(box.textContent).toContain('Gain or loss+10.3%');
    expect(box.textContent).toContain('Risk');
    expect(await within(box).findByRole('group', { name: 'Chart studies' })).toBeTruthy();
    expect(container.querySelector('[data-chart="BHP.AX"]')).not.toBeNull();
  });

  it('shows a US holding in US$ and an ASX holding in A$, never converted', () => {
    const holdings = [
      holding('NVDA', { currency: 'USD', quantity: 10, averagePrice: 150, marketValue: 1_725, portfolioWeight: 60 }),
      holding('BHP.AX', { currency: undefined, quantity: 100, averagePrice: 40, marketValue: 4_410, portfolioWeight: 40 }),
    ];
    render(<SimpleHoldings holdings={holdings} signals={[]} tickers={[]} />);
    const opened = (symbol: string) => {
      const opener = screen.getByRole('button', { name: `${symbol} details` });
      fireEvent.click(opener);
      return document.getElementById(opener.getAttribute('aria-controls') ?? '')?.textContent ?? '';
    };
    const us = opened('NVDA');
    expect(us).toContain('ValueUS$1,725.00');
    expect(us).toContain('SpentUS$1,500.00');
    const asx = opened('BHP.AX');
    expect(asx).toContain('ValueA$4,410.00');
    expect(asx).toContain('SpentA$4,000.00');
  });

  it('gives the chart study buttons a 44px tap area on a phone and 12px text', async () => {
    render(<SimpleHoldings holdings={[holding('NVDA', {})]} signals={[signal('NVDA')]} tickers={demoDashboardData.tickers} />);
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    for (const name of ['BB', 'RSI', 'MACD']) {
      const classes = (await screen.findByRole('button', { name })).className.split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11', 'text-xs']));
    }
  });

  it('says a name Lyra does not score has no chart here, and still shows its money', () => {
    render(<SimpleHoldings holdings={[holding('ZZZZ', { marketValue: 500 })]} signals={[]} tickers={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'ZZZZ details' }));
    expect(screen.getByText(/Lyra does not score ZZZZ/)).toBeTruthy();
    expect(screen.getByText('US$500.00')).toBeTruthy();
  });

  it('keeps Home short and names how many more are on Portfolio', () => {
    const many = Array.from({ length: HOLDINGS_ON_HOME + 2 }, (_, i) => holding(`N${String.fromCharCode(65 + i)}`, { portfolioWeight: 50 - i }));
    render(<SimpleHoldings holdings={many} signals={[]} tickers={[]} />);
    expect(screen.getAllByRole('button', { name: / details$/ })).toHaveLength(HOLDINGS_ON_HOME);
    expect(screen.getByRole('link', { name: '2 more holdings on Portfolio' }).getAttribute('href')).toBe('/portfolio');
  });

  it('with one holding, even one left out of the totals for a split, still draws the card and its row', () => {
    const one = [holding('NVDA', { splitUnclear: true, marketValue: Number.NaN, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN, portfolioWeight: Number.NaN })];
    render(<SimpleHoldings holdings={one} signals={[signal('NVDA', { priceChange1d: 1.9 })]} tickers={demoDashboardData.tickers} />);
    expect(screen.getByRole('heading', { name: 'Your holdings in depth' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'NVDA details' }).length).toBe(1);
  });

  it('with nothing held, is one line that opens Portfolio', () => {
    render(<SimpleHoldings holdings={[]} signals={[]} tickers={[]} />);
    expect(screen.getByText('Add what you own')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open portfolio' }).getAttribute('href')).toBe('/portfolio');
  });

  it('never tells the reader what to do', () => {
    const { container } = render(<SimpleHoldings holdings={[holding('NVDA', {})]} signals={[signal('NVDA')]} tickers={demoDashboardData.tickers} />);
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    expect(container.textContent).not.toMatch(/\b(buy|sell|trim|add more|exit)\b/i);
  });
});
