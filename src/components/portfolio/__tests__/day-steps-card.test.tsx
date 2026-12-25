// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(() => {
  installMemoryStorage();
});
afterEach(cleanup);

const holding = (symbol: string, over: Partial<PortfolioHolding> = {}): PortfolioHolding => ({
  symbol, quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD', purchaseDate: '2026-01-05',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] }, ...over,
});
const show = (portfolio: PortfolioHolding[], moves: Record<string, number>) => {
  const signals = Object.entries(moves).map(([symbol, priceChange1d]) => ({ symbol, priceChange1d }));
  render(<PortfolioView data={{ generatedFrom: 'supabase', mode: 'supabase', portfolio, signals, latestRun: { timeframe: '1h' } } as unknown as DashboardData} firstView />);
};

describe("what moved your day, on Portfolio", () => {
  it('never says a holding has no price when its price is on its row and its split is being checked', () => {
    show([holding('NVDA'), holding('MSFT'), holding('AAPL', { splitUnclear: true })], { NVDA: 20, MSFT: 20, AAPL: 20 });
    expect(screen.getByText('No move to count for AAPL, so it is left out')).toBeTruthy();
    expect(screen.queryByText(/No price yet/)).toBeNull();
  });

  it('ends with a question about the holding that moved the day most', () => {
    show([holding('NVDA'), holding('MSFT')], { NVDA: 5, MSFT: -20 });
    expect(screen.getByRole('button', { name: /Ask about this.*Why did MSFT move/ })).toBeTruthy();
  });

  it("counts each currency's own holdings, by name, when there is no rate to put them together", () => {
    show([holding('BHP.AX', { currency: 'AUD' }), holding('NVDA'), holding('MSFT'), holding('KO')], { 'BHP.AX': 20, NVDA: 20, MSFT: -10, KO: -20 });
    expect(screen.getByText('You hold 1 name in Australian dollars, so it is the whole day')).toBeTruthy();
    expect(screen.getByText('2 of your 3 holdings in US dollars fell')).toBeTruthy();
    expect(screen.queryByText('You hold 1 name, so it is the whole day')).toBeNull();
  });
});
