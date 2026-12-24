// @vitest-environment jsdom
/**
 * Look around shows a sample book. A file a visitor chooses there is theirs, so it is checked against
 * what this device holds, never against the sample: "Replace your NVDA" must not be asked of a name
 * they do not hold.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => null }));
// One object for every render, as the hook's own state is: a new one each time would redraw the page for ever.
const noQuotes = vi.hoisted(() => ({}));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => noQuotes }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

const sample: PortfolioHolding = {
  symbol: 'NVDA', quantity: 8, averagePrice: 100, currentPrice: 120, marketValue: 960, unrealisedPnl: 160,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const tour = { generatedFrom: 'demo', mode: 'demo', portfolio: [sample], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;

const FILE = ['Symbol,Side,Units,Price,Currency', 'NVDA,Buy,5,100,USD'].join('\n');

async function chooseOnPortfolio() {
  render(<PortfolioView data={tour} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add holding' }));
  fireEvent.click(screen.getByRole('button', { name: 'Import from a broker' }));
  fireEvent.change(screen.getByLabelText(/choose a file/i), {
    target: { files: [{ name: 'trades.csv', size: FILE.length, text: async () => FILE }] },
  });
  await screen.findByRole('button', { name: 'Save 1 name' });
}

beforeEach(() => {
  installMemoryStorage();
  document.cookie = 'lyra_demo=1';
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; max-age=0';
});

describe('a file chosen on Look around', () => {
  it('is not checked against the sample book', async () => {
    await chooseOnPortfolio();
    expect(screen.queryByRole('checkbox', { name: /Replace your NVDA/ })).toBeNull();
  });

  it('is checked against what the visitor keeps on this device', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 90 }]);
    await chooseOnPortfolio();
    expect(screen.getByRole('checkbox', { name: /Replace your NVDA/ })).toBeTruthy();
    expect(screen.getByText('You have 3 now and the file shows 5')).toBeTruthy();
  });
});
