// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { cgtWords, FIRST_VIEW_HOLDING_COLUMNS, PortfolioView } from '@/components/portfolio/PortfolioView';
import { HowLyraWorks } from '@/components/HowLyraWorks';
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
  it('shows the same daily move on the book and each holding, separately from the gain on cost', () => {
    const signals = [{ symbol: 'NVDA', priceChange1d: 20 }] as DashboardData['signals'];
    const { container, rerender } = render(<PortfolioView data={{ ...data, signals }} firstView />);
    const total = screen.getByRole('region', { name: 'Portfolio total' });
    expect(total.textContent).toContain('Last session+US$200+20.0%');
    expect(container.querySelector('[data-book-stats]')?.textContent).toContain('Since you bought+US$200 (+20.0%)');
    // This row's move came with no day, so the row prints no move: the price, then that the day is not known.
    const list = container.querySelector('[data-view="list"]')?.textContent ?? '';
    expect(list).toContain('NVDAUS$1,200Day not known');
    expect(list).not.toMatch(/\+20\.0% (last session|today|on )/);
    rerender(<PortfolioView data={{ ...data, signals, portfolio: [holding, { ...holding, symbol: 'AAPL' }] }} firstView />);
    // AAPL's move was not read: the figure is said to be one holding's of two, with no percent for the book.
    expect(total.textContent).toContain('Last session+US$2001 of 2 holdings');
    expect(total.textContent).toContain("The day's move leaves out AAPL.");
    expect(total.textContent).not.toContain('+20.0%');
    rerender(<PortfolioView data={{ ...data, signals: signals.map((row) => ({ ...row, sample: true })) }} firstView />);
    expect(total.textContent).not.toMatch(/today|last session/i);
    expect(total.textContent).toContain('Latest move not known.');
    expect(container.querySelector('[data-view="list"]')?.textContent).not.toMatch(/today|last session/);
  });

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

  it('leads with the value, with the gain and the detail counts folded', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const total = container.querySelector('[aria-label="Portfolio total"]') as HTMLElement;
    // Whole dollars, as the render draws book money.
    expect(total.textContent).toContain('WorthUS$1,200');
    const stats = container.querySelector('[data-book-stats]')!;
    expect(stats.textContent).toContain('Since you bought+US$200');
    expect(stats.closest('details')?.open).toBe(false);
  });

  it('counts a move the scan did not read from the quote that priced the holding, and never as a flat day', () => {
    const unread = [{ symbol: 'NVDA', priceChange1d: Number.NaN }] as unknown as DashboardData['signals'];
    const { container, rerender } = render(<PortfolioView data={{ ...data, signals: unread }} firstView />);
    const total = screen.getByRole('region', { name: 'Portfolio total' });
    expect(total.textContent).toContain('Latest move not known.');
    expect(container.querySelector('[data-view="list"]')?.textContent).not.toMatch(/last session/i);
    rerender(<PortfolioView data={{ ...data, signals: unread, portfolio: [{ ...holding, dayChangePct: 20 }] }} firstView />);
    expect(total.textContent).toContain('+US$200+20.0%');
  });
  it('says what the gain is on through How it works, and keeps what was paid one tap deeper', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const source = container.querySelector('[data-portfolio-source]')!;
    expect(source.textContent).toContain('Gain is before tax');
    expect(source.querySelector('a')?.getAttribute('href')).toBe('/account/how-it-works#watchlist-portfolio');
    const section = render(<HowLyraWorks />).container.querySelector('#watchlist-portfolio')!;
    expect(section.textContent).toContain('Gain is on what you paid, as if sold today, before tax.');
    expect(section.textContent).toContain('Prices only, no dividends.');
    // The figure paid stays on this page, behind a closed row.
    const stats = container.querySelector('[data-book-stats]')!;
    expect(stats.textContent).toContain('US$1,000.00');
    expect(stats.closest('details')?.open).toBe(false);
  });

  it('leads with what it is worth and the last move, with the chart against the index second', () => {
    const signals = [{ symbol: 'NVDA', priceChange1d: 20 }] as DashboardData['signals'];
    const { container } = render(<PortfolioView data={{ ...data, signals }} firstView />);
    const total = screen.getByRole('region', { name: 'Portfolio total' });
    const chart = container.querySelector('[data-against-index]')!;
    expect(chart).toBeTruthy();
    expect(total.textContent).toMatch(/^WorthUS\$1,200/);
    expect(total.textContent).toContain('Last session+US$200+20.0%');
    // Worth first, the gap to the index after it: the order changed and nothing was added or taken away.
    expect(total.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll('[aria-label="Portfolio total"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-against-index]')).toHaveLength(1);
  });

  it('ends on Company health, then Look closer, whose first row goes to the list of holdings', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const health = screen.getByRole('region', { name: 'Company health' });
    const closer = screen.getByRole('region', { name: 'Look closer' });
    expect(health.compareDocumentPosition(closer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Every holding as a list/ }));
    expect(document.activeElement).toBe(container.querySelector('[data-holdings-list]'));
  });

  it('opens Index fund or stocks from Look closer', () => {
    render(<PortfolioView data={data} firstView />);
    expect(screen.getByRole('link', { name: /Index fund or stocks/ }).getAttribute('href')).toBe('/portfolio/index-or-stocks');
  });

  it('puts the counts, cost and scan details behind one closed row, with how the book is split', () => {
    const { container } = render(<PortfolioView data={data} firstView />);
    const more = container.querySelector('[data-book-stats]')!.closest('details') as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(more.querySelector('summary')?.textContent).toBe('How your book is split');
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

  it('makes the table\'s own controls 44px taps: more columns, remove and every sort heading', () => {
    // At 1280 these were 30px (Lyra-walk, 17 Dec): the columns button, the bin and the sort buttons.
    const { container } = render(<PortfolioView data={data} firstView />);
    const columns = screen.getByRole('button', { name: /show \d+ more columns/i });
    expect(columns.className).toContain('min-h-11');
    expect(columns.className).not.toMatch(/\bh-8\b|text-\[11px\]/);
    const remove = screen.getByRole('button', { name: `Remove ${holding.symbol}` });
    expect(remove.className).toMatch(/\bh-11\b/);
    expect(remove.className).toMatch(/\bw-11\b/);
    const sorting = [...container.querySelectorAll('thead th')].filter((th) => th.querySelector('button'));
    expect(sorting.length).toBeGreaterThan(0);
    for (const th of sorting) expect(th.className).toContain('[&_button]:!min-h-11');
  });

  it('offers the extra columns only to a view that asks for the short first one', () => {
    render(<PortfolioView data={data} />);
    expect(screen.queryByRole('button', { name: /show \d+ more columns/i })).toBeNull();
  });
});

/** Row 419: the capital gains badge says what it means in visible words, also on a phone. */
describe('the capital gains date in words', () => {
  it('spells out the date on the phone list, without a hover', () => {
    const { container } = render(<PortfolioView data={data} />);
    const phone = container.querySelector('[data-view="list"] [data-cgt-words]');
    expect(phone?.textContent).toMatch(/^Held 12 months in \d+ days\.$/);
  });

  it('covers each state', () => {
    expect(cgtWords({ state: 'eligible', daysToAnniversary: -3 })).toBe('Held over 12 months.');
    expect(cgtWords({ state: 'approaching', daysToAnniversary: 1 })).toBe('Held 12 months in 1 day.');
    expect(cgtWords({ state: 'building', daysToAnniversary: 200 })).toBeNull();
    // No tax rule in these words: a rule is said only where its source is shown with it.
    expect(`${cgtWords({ state: 'eligible', daysToAnniversary: -3 })} ${cgtWords({ state: 'approaching', daysToAnniversary: 9 })}`).not.toMatch(/discount|tax|2027/);
  });
});
