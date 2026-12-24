// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

afterEach(cleanup);

const holding = {
  symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const data = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;

describe('portfolio headline', () => {
  it('shows what it is worth, with the change since purchase one tap in', () => {
    const { container } = render(<PortfolioView data={data} />);
    const panel = screen.getByRole('region', { name: 'Portfolio total' });
    // Book money in whole dollars, as the approved render draws it (portfolio-v3.html, 24 Dec).
    expect(panel.textContent).toMatch(/^Worth now\$1,200/);
    expect(container.querySelector('[data-book-stats]')?.textContent).toContain('Since you bought+$200 (+20.0%)');
  });
});

describe('a holding Lyra cannot place (VOD.L, no saved currency)', () => {
  it('renders the whole page with plain numbers and no dollar sign', () => {
    const vod = { ...holding, symbol: 'VOD.L', currency: undefined };
    const { container } = render(<PortfolioView data={{ ...data, portfolio: [vod] } as unknown as DashboardData} />);
    const text = container.textContent ?? '';
    expect(text).toContain('VOD.L');
    expect(text).toContain('1,200');
    expect(text).not.toContain('$');
  });
});

