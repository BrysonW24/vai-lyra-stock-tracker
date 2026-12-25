/**
 * Home's first card with US and Australian shares in one total: whose exchange rate was used, and its day, is on the
 * card itself and not only behind a press. A total with nothing converted says nothing of a rate, and a rate with no
 * source named is given no source.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PortfolioAgainstIndex } from '@/components/simple/PortfolioAgainstIndex';
import { bookRateLine } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import { bookOf, type FxRates } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

const held = (symbol: string, currency: string, marketValue: number): PortfolioHolding =>
  ({ ...demoDashboardData.portfolio[0]!, id: symbol, symbol, currency, quantity: 1, currentPrice: marketValue, marketValue, scanned: false, dayChangePct: 1 });
const RATE: FxRates = { asOf: '24 Dec', usdPer: { AUD: 0.5 }, source: 'European Central Bank, worked out by Lyra from euro rates' };
const data = (holdings: PortfolioHolding[], over: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [], cashAvailable: 0, baseCurrency: 'AUD', fx: RATE, portfolio: holdings, ...over });
const line = (book: DashboardData) => bookRateLine(bookOf(book), book.fx);

describe("the rate line of Home's first card", () => {
  const both = [held('BHP.AX', 'AUD', 1000), held('NVDA', 'USD', 500)];

  it('names whose rate a total in two currencies used, and its day', () => {
    expect(line(data(both))).toBe('Rate, 24 Dec: European Central Bank, worked out by Lyra from euro rates.');
  });

  it('gives a rate with no source named its day alone, never a source', () => {
    expect(line(data(both, { fx: { asOf: '24 Dec', usdPer: { AUD: 0.5 } } }))).toBe('Rate, 24 Dec.');
  });

  it('says nothing when no rate was used', () => {
    // One currency: nothing to convert.
    expect(line(data([held('BHP.AX', 'AUD', 1000)]))).toBeNull();
    // No rate read, and a reader who saved no currency: the currencies stay apart.
    expect(line(data(both, { fx: null }))).toBeNull();
    expect(line(data(both, { baseCurrency: null }))).toBeNull();
  });
});

describe("Home's first card", () => {
  const card = (rate?: string | 'room' | null) =>
    render(
      <PortfolioAgainstIndex
        sample
        account={false}
        holdings={[]}
        head={{ label: 'A sample portfolio', value: '+1.0%', line: { figure: '+A$20' } }}
        total={{ value: 'A$2,000', second: 'In 2 holdings' }}
        rate={rate}
      />,
    ).container.querySelector('[data-total-rate]');

  it('shows the rate line on the view, with nothing to press', () => {
    const shown = card('Rate, 24 Dec: European Central Bank, worked out by Lyra from euro rates.');
    expect(shown).toHaveTextContent('Rate, 24 Dec: European Central Bank, worked out by Lyra from euro rates.');
    expect(shown?.closest('details')).toBeNull();
    expect(screen.getByText(/European Central Bank/)).toBeVisible();
  });

  it('keeps the line its room, empty, while a book that will need it is read', () => {
    const room = card('room');
    expect(room).not.toBeNull();
    expect(room?.textContent?.trim()).toBe('');
    expect(room).toHaveAttribute('aria-hidden', 'true');
  });

  it('has no such line for a total with no rate in it', () => {
    expect(card(null)).toBeNull();
  });
});
