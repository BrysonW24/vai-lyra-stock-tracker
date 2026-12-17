// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { bookTotals } from '@/lib/portfolio-totals';
import { costBasisText } from '@/lib/cost-basis';
import { currencyLabel, currencyWord } from '@/lib/money-named';
import { formatCurrency } from '@/lib/format';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
afterEach(cleanup);

const base = {
  quantity: 10, averagePrice: 100, unrealisedPnlPercent: 20, portfolioWeight: 50, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const nvda = { ...base, symbol: 'NVDA', currentPrice: 120, marketValue: 1200, unrealisedPnl: 200, currency: 'USD' } as unknown as PortfolioHolding;
// London shares come quoted in pence, so the quote's currency is "GBp" and Lyra cannot name it.
const vod = { ...base, symbol: 'VOD.L', currentPrice: 70, marketValue: 700, unrealisedPnl: 100, currency: 'GBp' } as unknown as PortfolioHolding;

describe('a book with a London holding (VOD.L, pence)', () => {
  it('is its own group, never added to the US dollar total', () => {
    const book = bookTotals([nvda, vod], 'USD');
    expect(book.value).toBe(1200);
    expect(book.note).toContain('700');
    expect(book.note).toContain("a currency Lyra can't name");
    expect(JSON.stringify(book)).not.toMatch(/unknown/i);
  });

  it('never prints the word unknown, or a pound or dollar sign, on its own figures', () => {
    expect(formatCurrency(700, 'GBp')).toBe('700');
    expect(costBasisText([{ currency: 'unknown', cost: 1, pnl: Number.NaN }], formatCurrency)).not.toMatch(/unknown/i);
    expect(currencyWord('unknown')).toBe("a currency Lyra can't name");
    expect(currencyWord('GBp')).toBe("a currency Lyra can't name");
    expect(currencyWord('AUD')).toBe('AUD');
    expect(currencyLabel('unknown')).toBe('');
    expect(currencyLabel('AUD')).toBe('AUD');
  });

  it('renders the whole Portfolio page with no "unknown" and no stray sign on the London row', () => {
    const data = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [nvda, vod], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={data} />);
    const text = container.textContent ?? '';
    expect(text).toContain('VOD.L');
    expect(text).not.toMatch(/\bunknown\b/i);
    expect(text).not.toContain('£');
  });
});

describe('London names in the places that build a currency label', () => {
  it('never draws the word unknown or a dollar for a suffixed name', async () => {
    const { tradeCurrency } = await import('@/lib/symbols');
    expect(tradeCurrency('VOD.L')).toBe('unknown');
    expect(tradeCurrency('SHOP.TO')).toBe('unknown');
    expect(currencyLabel(tradeCurrency('VOD.L'))).toBe('');
    expect(currencyWord(tradeCurrency('VOD.L'))).toBe("a currency Lyra can't name");
    expect(currencyLabel(tradeCurrency('BHP.AX'))).toBe('AUD');
    expect(currencyLabel(tradeCurrency('NVDA'))).toBe('USD');
  });
});
