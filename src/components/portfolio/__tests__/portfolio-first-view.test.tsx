// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { cgtWords, FIRST_VIEW_HOLDING_COLUMNS, PortfolioView } from '@/components/portfolio/PortfolioView';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(() => {
  installMemoryStorage();
});
afterEach(cleanup);

// Bought about 11 and a half months before today, so the capital gains date is under 30 days away.
const bought = new Date(Date.now() - 350 * 86_400_000).toISOString().slice(0, 10);
const holding: PortfolioHolding = {
  symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD', purchaseDate: bought,
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const data = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;

const headers = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-view="table"] thead th')].map((th) => ({
    name: th.textContent?.trim() ?? '',
    // Left out at every width: "hidden" with no box-width rule that brings it back.
    hidden: (th.getAttribute('class') ?? '').split(/\s+/).includes('hidden') && !(th.getAttribute('class') ?? '').includes('@container'),
  }));

/** Row 418: value, gain and each holding in plain terms first; the detail behind More. */
describe('the portfolio first view', () => {
  it('sorts raw gain percentages, leaves unknown cost last and describes each heading', () => {
    const portfolio: PortfolioHolding[] = [
      { ...holding, symbol: 'NVDA', unrealisedPnlPercent: 20 },
      { ...holding, symbol: 'AMD', unrealisedPnlPercent: 9.8 },
      { ...holding, symbol: 'AAPL', averagePrice: Number.NaN, unrealisedPnlPercent: Number.NaN },
    ];
    const { container } = render(<PortfolioView data={{ ...data, portfolio }} firstView />);
    const table = container.querySelector('[data-view="table"] table') as HTMLTableElement;
    const order = () => [...table.querySelectorAll('tbody tr td:first-child a')].map((link) => link.textContent?.trim());
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Unrealised P/L' }));
    expect(order()).toEqual(['AMD', 'NVDA', 'AAPL']);
    const pnlHead = [...table.querySelectorAll('th')].find((th) => th.textContent === 'Unrealised P/L') as HTMLTableCellElement;
    expect(pnlHead.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(screen.getByRole('button', { name: /Sort by Unrealised P\/L, currently ascending/ }));
    expect(order()).toEqual(['NVDA', 'AMD', 'AAPL']);
    const heads = [...table.querySelectorAll('th')];
    expect(heads.every((th) => th.scope === 'col' && Boolean(th.getAttribute('aria-description')))).toBe(true);
    expect(heads.find((th) => th.textContent === 'Market Value')?.querySelector('button')).toBeNull();
  });

  it('shows value and gain as the two first-view tiles, with detail counts folded', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const value = container.querySelector('[aria-label="Portfolio total"]') as HTMLElement;
    const gain = container.querySelector('[aria-label="Gain since you bought"]') as HTMLElement;
    expect(value.textContent).toContain('$1,200.00');
    expect(gain.textContent).toContain('+$200.00');
    expect(value.textContent).not.toContain('since you bought');
    expect(gain.parentElement?.className).toContain('sm:grid-cols-2');
    expect(container.querySelector('details[data-more="book"]')).toBeTruthy();
  });
  it('says what the gain is, against what was paid, under the total', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    expect(container.querySelector('[data-gain-gloss]')?.textContent?.replace(/\s+/g, ' ')).toBe(
      'That is the gain or loss on the $1,000.00 you paid, if you sold today, before tax. Prices only, no dividends.',
    );
  });

  it('puts the counts, cost and scan details behind one disclosure', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const more = container.querySelector('details[data-more="book"]') as HTMLDetailsElement;
    expect(more).toBeTruthy();
    expect(more.open).toBe(false);
    expect(more.querySelector('summary')?.textContent).toBe('More about your book: holdings, cost and setups');
    expect(more.textContent).toContain('Cost basis');
  });

  it('shows name, plan, share of the book, value, gain and time held, and keeps the rest behind More columns', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const visible = headers(container).filter((h) => !h.hidden).map((h) => h.name);
    expect(visible).toEqual(['Ticker', 'Your plan', 'Weight', 'Avg Price', 'Market Value', 'Unrealised P/L', 'Held', 'Remove']);
    expect(FIRST_VIEW_HOLDING_COLUMNS).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: /show \d+ more columns/i }));
    expect(headers(container).find((h) => h.name === 'RSI')?.hidden).toBe(false);
    expect(window.localStorage.getItem('lyra.table.holdingsMore.allColumns')).toBe('1');
  });

  it('leaves a view that does not ask for it as it was', () => {
    const { container } = render(<PortfolioView data={data} />);
    expect(container.querySelector('details[data-more="book"]')).toBeNull();
    expect(container.querySelector('[data-gain-gloss]')).toBeNull();
    expect(screen.queryByRole('button', { name: /show \d+ more columns/i })).toBeNull();
  });
});

/** Row 419: the capital gains badge says what it means in visible words, also on a phone. */
describe('the capital gains date in words', () => {
  it('spells out the date on the phone list, without a hover', () => {
    const { container } = render(<PortfolioView data={data} />);
    const phone = container.querySelector('[data-view="list"] [data-cgt-words]');
    expect(phone?.textContent).toMatch(/^Held 12 months in \d+ days: the date for the capital gains tax discount\.$/);
  });

  it('covers each state', () => {
    expect(cgtWords({ state: 'eligible', daysToAnniversary: -3 })).toBe('Held over 12 months: past the date for the capital gains tax discount.');
    expect(cgtWords({ state: 'approaching', daysToAnniversary: 1 })).toBe('Held 12 months in 1 day: the date for the capital gains tax discount.');
    expect(cgtWords({ state: 'building', daysToAnniversary: 200 })).toBeNull();
  });
});
