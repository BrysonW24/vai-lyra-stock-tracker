// @vitest-environment jsdom
/**
 * Portfolio's cards for a visitor on Look around who keeps holdings on the device. They have no account, so nothing is
 * asked of one: a refused read was told to them as "could not be read", and they could not set a limit at all.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { figureTiles } from '@/lib/portfolio-figures';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const LAST = Date.parse(new Date().toISOString().slice(0, 10));
const DATES = Array.from({ length: 300 }, (_, at) => new Date(LAST - (299 - at) * 86_400_000).toISOString().slice(0, 10));
const line = { dates: DATES, closes: DATES.map((_, at) => (at === 150 ? 92 : 100)), lastDayFinished: true };

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => null }));
vi.mock('@/components/portfolio/ImportHoldings', () => ({ ImportHoldings: () => null }));
vi.mock('@/lib/request-quote', () => ({
  NOT_COVERED: 'Lyra no longer covers this name.',
  requestTickerLookup: async () => new Response(JSON.stringify({ valid: true, price: 100, currency: 'AUD' })),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ 'QVA.AX': { dividends: [], splits: [], currency: 'AUD' } }),
}));
vi.mock('@/lib/request-portfolio-frame', () => ({
  requestPortfolioFrame: async () => ({ audPerUsd: 1.5, rateSession: null, indices: { USD: null, AUD: null } }),
}));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: async () => ({ 'QVA.AX': line }) }));

const asked: string[] = [];
beforeEach(() => {
  installMemoryStorage();
  asked.length = 0;
  // As Production answers someone with no account.
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(String(url));
    return /fall-limit|portfolio\/sales/.test(String(url))
      ? new Response(JSON.stringify({ ok: false }), { status: 401 })
      : new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [], signals: [], latestRun: { timeframe: '1h' } };
const visitor = { ...page, lookAround: true } as unknown as DashboardData;
const fromAccount = (address: string) => asked.filter((url) => url.includes(address));

describe('a visitor\'s own holdings on Portfolio', () => {
  it('offers to keep a limit on this device, and asks no account for one or for saved sales', async () => {
    saveLocalHoldings([{ symbol: 'QVA.AX', quantity: 10, averageBuyPrice: 100, purchaseDate: DATES[0]! }]);
    render(<PortfolioView data={visitor} sample={[]} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Set it' }, { timeout: 5_000 }));
    expect(screen.getByRole('dialog').textContent).toContain('Kept on this device.');
    fireEvent.change(screen.getByRole('textbox', { name: 'Percent below your peak' }), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await within(screen.getByRole('region', { name: 'How far below your peak' })).findByText('Your limit is -20%')).toBeTruthy();

    expect(fromAccount('/api/account/fall-limit')).toEqual([]);
    expect(fromAccount('/api/portfolio/sales')).toEqual([]);
    expect(document.body.textContent).not.toContain('Your limit could not be read');
    expect(document.body.textContent).not.toContain('Your saved sales could not be read');
  });

  it('still asks the account for both when there is one', async () => {
    const holding = {
      id: 'one', symbol: 'QVA.AX', quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: 1000, unrealisedPnl: 0,
      unrealisedPnlPercent: 0, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal', actionState: 'hold',
      suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'AUD', purchaseDate: DATES[0],
      explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
    } as unknown as PortfolioHolding;
    render(<PortfolioView data={{ ...page, portfolio: [holding] } as unknown as DashboardData} />);
    await waitFor(() => expect(fromAccount('/api/account/fall-limit')).not.toEqual([]));
    await waitFor(() => expect(fromAccount('/api/portfolio/sales')).not.toEqual([]));
  });
});

describe('the sample\'s figures', () => {
  const dividends = [{ currency: 'AUD', money: 1_240, read: 4, of: 4, leftOut: [] }];
  const second = (sample: boolean) => figureTiles({ worth: [{ currency: 'AUD', value: 68_201 }], days: [], dividends, sample }).tiles.at(-1)!.second;
  it('never tells a visitor they hold it', () => {
    expect(second(true)).toBeUndefined();
    expect(second(false)).toBe('on shares you hold now');
  });
});
